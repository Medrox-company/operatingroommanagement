'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { logger } from '../lib/logger';
import { getHospitalRealtimeClient, isSupabaseConfigured } from '../lib/supabase';
import { useHospital } from './HospitalContext';
import { normalizeRoomLiveRecord, resolveRoomLiveTable } from '../lib/room-live-transport';

export const REALTIME_TABLES = [
  'operating_rooms',
  'room_status_history',
  'staff',
  'devices',
  'notifications_log',
  'workflow_statuses',
  'app_settings',
  'departments',
  'room_specialty_allocations',
] as const;

// Critical clinical state stays subscribed continuously. Auxiliary tables are
// joined only while an actual mounted consumer needs them.
const CORE_REALTIME_TABLES: readonly RealtimeTable[] = [
  'operating_rooms', 'room_status_history', 'staff', 'workflow_statuses', 'app_settings',
];

export type RealtimeTable = typeof REALTIME_TABLES[number];
export type RealtimeEventType = 'INSERT' | 'UPDATE' | 'DELETE';

export interface HospitalRealtimePayload {
  eventType: RealtimeEventType;
  table: RealtimeTable;
  new: Record<string, unknown> | null;
  old: Record<string, unknown> | null;
}

type RealtimeListener = (payload: HospitalRealtimePayload) => void;
type Subscription = { listener: RealtimeListener; onSubscribed?: () => void };

interface RealtimeContextValue {
  connected: boolean;
  subscribe: (table: RealtimeTable, listener: RealtimeListener, onSubscribed?: () => void) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);
// Supabase reuses channels with the same topic until removeChannel resolves.
// A rapid close/reopen must never attach to that retiring subscribed object.
let channelSequence = 0;

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { activeHospitalId, tokenRevision } = useHospital();
  const scope = `${activeHospitalId ?? ''}:${tokenRevision}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const listenersRef = useRef(new Map<RealtimeTable, Set<Subscription>>());
  const syncAuxiliaryRef = useRef<((table: RealtimeTable, added?: Subscription) => void) | null>(null);
  const [connected, setConnected] = useState(false);

  const subscribe = useCallback((table: RealtimeTable, listener: RealtimeListener, onSubscribed?: () => void) => {
    let listeners = listenersRef.current.get(table);
    if (!listeners) {
      listeners = new Set<Subscription>();
      listenersRef.current.set(table, listeners);
    }
    const subscription = { listener, onSubscribed };
    listeners.add(subscription);
    syncAuxiliaryRef.current?.(table, subscription);
    return () => {
      listeners?.delete(subscription);
      if (!listeners?.size) listenersRef.current.delete(table);
      syncAuxiliaryRef.current?.(table);
    };
  }, []);

  useEffect(() => {
    if (!activeHospitalId || !isSupabaseConfigured) {
      setConnected(false);
      return;
    }
    setConnected(false);
    let disposed = false;
    let realtimeClient: Awaited<ReturnType<typeof getHospitalRealtimeClient>> = null;
    type Channel = ReturnType<NonNullable<typeof realtimeClient>['channel']>;
    type Connection = { channel: Channel; disposed: boolean; ready: boolean };
    const connections = new Map<string, Connection>();
    let roomLiveTable = 'operating_rooms';
    const notifyReady = (table: RealtimeTable, subscription?: Subscription) => {
      const listeners = listenersRef.current.get(table);
      (subscription ? [subscription] : [...(listeners ?? [])]).forEach(item => {
        if (!listeners?.has(item)) return;
        try { item.onSubscribed?.(); } catch (error) {
          logger.warn('[Realtime] Subscriber catch-up failed:', error);
        }
      });
    };
    const open = (key: string, tables: readonly RealtimeTable[]) => {
      if (disposed || scopeRef.current !== scope || !realtimeClient) return;
      const connection: Connection = {
        channel: realtimeClient.channel(`hospital-realtime:${activeHospitalId}:${tokenRevision}:${key}:${++channelSequence}`),
        disposed: false, ready: false,
      };
      connections.set(key, connection);
      let recoveryRequested = false;
      tables.forEach(table => {
        const physicalTable = table === 'operating_rooms' ? roomLiveTable : table;
        connection.channel.on('postgres_changes', {
          event: '*', schema: 'public', table: physicalTable, filter: `hospital_id=eq.${activeHospitalId}`,
        }, rawPayload => {
          if (disposed || connection.disposed || scopeRef.current !== scope) return;
          const nextRaw = Object.keys(rawPayload.new ?? {}).length > 0 ? rawPayload.new as Record<string, unknown> : null;
          const oldRaw = Object.keys(rawPayload.old ?? {}).length > 0 ? rawPayload.old as Record<string, unknown> : null;
          if (physicalTable === 'operating_room_live_state' && rawPayload.eventType !== 'DELETE'
            && (!nextRaw?.live_state || typeof nextRaw.live_state !== 'object' || Array.isArray(nextRaw.live_state))) return;
          const nextRecord = table === 'operating_rooms' ? normalizeRoomLiveRecord(nextRaw, physicalTable) : nextRaw;
          const oldRecord = table === 'operating_rooms' ? normalizeRoomLiveRecord(oldRaw, physicalTable) : oldRaw;
          if (table === 'operating_rooms' && rawPayload.eventType !== 'DELETE' && !nextRecord) return;
          const recordHospitalId = nextRecord?.hospital_id ?? oldRecord?.hospital_id;
          if (recordHospitalId && recordHospitalId !== activeHospitalId) return;
          const payload: HospitalRealtimePayload = {
            eventType: rawPayload.eventType as RealtimeEventType, table, new: nextRecord, old: oldRecord,
          };
          logger.debug('[Realtime] Hospital event:', table, payload.eventType);
          listenersRef.current.get(table)?.forEach(item => item.listener(payload));
        });
      });
      connection.channel.subscribe((status, error) => {
        if (disposed || connection.disposed || scopeRef.current !== scope) return;
        connection.ready = status === 'SUBSCRIBED';
        if (key === 'core') setConnected(connection.ready);
        if (connection.ready) {
          recoveryRequested = false;
          // Fetch after the subscription is live: this closes the gap between
          // a component's first HTTP read and joining its auxiliary channel.
          tables.forEach(table => notifyReady(table));
        }
        if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') && !recoveryRequested) {
          recoveryRequested = true;
          window.dispatchEvent(new Event('hospitalAccessRefreshRequested'));
        }
        if (error) logger.warn('[Realtime] Hospital channel interrupted:', error);
      });
    };
    const syncAuxiliary = (table: RealtimeTable, added?: Subscription) => {
      if (CORE_REALTIME_TABLES.includes(table) || disposed || !realtimeClient) return;
      const current = connections.get(table);
      if (!listenersRef.current.get(table)?.size) {
        if (current) {
          current.disposed = true;
          connections.delete(table);
          void realtimeClient.removeChannel(current.channel);
        }
      } else if (!current) open(table, [table]);
      else if (current.ready && added) notifyReady(table, added);
    };
    syncAuxiliaryRef.current = syncAuxiliary;
    const connect = async () => {
      try {
        realtimeClient = await getHospitalRealtimeClient();
        if (disposed || scopeRef.current !== scope || !realtimeClient) return;
        roomLiveTable = await resolveRoomLiveTable(realtimeClient, activeHospitalId);
        if (disposed || scopeRef.current !== scope) return;
        open('core', CORE_REALTIME_TABLES);
        listenersRef.current.forEach((_listeners, table) => syncAuxiliary(table));
      } catch (error) {
        if (disposed) return;
        setConnected(false);
        logger.warn('[Realtime] Failed to authorize hospital channel; requesting a fresh token.', error);
        window.dispatchEvent(new Event('hospitalAccessRefreshRequested'));
      }
    };
    void connect();
    return () => {
      disposed = true;
      if (syncAuxiliaryRef.current === syncAuxiliary) syncAuxiliaryRef.current = null;
      setConnected(false);
      connections.forEach(connection => {
        connection.disposed = true;
        if (realtimeClient) void realtimeClient.removeChannel(connection.channel);
      });
      connections.clear();
    };
  }, [activeHospitalId, tokenRevision]);

  const value = useMemo<RealtimeContextValue>(() => ({ connected, subscribe }), [connected, subscribe]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtimeContext() {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error('useRealtimeContext must be used within RealtimeProvider');
  return context;
}

export function useHospitalRealtime(table: RealtimeTable, listener: RealtimeListener, onSubscribed?: () => void) {
  const { subscribe } = useRealtimeContext();
  const listenerRef = useRef(listener);
  const readyRef = useRef(onSubscribed);
  readyRef.current = onSubscribed;

  useEffect(() => {
    listenerRef.current = listener;
  }, [listener]);

  useEffect(
    () => subscribe(table, (payload) => listenerRef.current(payload), () => readyRef.current?.()),
    [subscribe, table],
  );
}
