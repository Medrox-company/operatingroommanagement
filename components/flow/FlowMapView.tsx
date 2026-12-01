'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import type { OperatingRoom } from '../../types';
import styles from './flow-map.module.css';

/* ────────────────────────────────────────────────────────────────────────────
   TOK PACIENTA — sbíhající se tok. Fáze workflow jsou zdroje vlevo, jejich
   linky se sbíhají do uzlu provozu a velké koule se sály v provozu; nad ní
   skleněná karta vybraného sálu. Vlevo souhrn dne, dole pruh sálů.
   Vše se počítá z živých dat sálů a z nastavení workflow (barvy, plánované
   délky fází). Nic se nedopočítává ani nevymýšlí — chybějící údaj je „—“.
   ──────────────────────────────────────────────────────────────────────────── */

export interface FlowMapStatus { name?: string; title?: string; color?: string; accent_color?: string; default_duration_minutes?: number }

const clampIndex = (index: number, count: number) => Math.min(Math.max(0, index || 0), Math.max(0, count - 1));
const statusColor = (status?: FlowMapStatus) => status?.accent_color || status?.color || '#6B7280';
const statusName = (status: FlowMapStatus | undefined, index: number) => status?.title || status?.name || t('Fáze {0}', index + 1);
/** Začátek aktuální fáze: poslední záznam historie, jinak čas změny fáze. */
const phaseStart = (room: OperatingRoom): number | null => {
  const history = room.statusHistory || [];
  if (history.length > 0) return new Date(history[history.length - 1].startedAt).getTime();
  return room.phaseStartedAt ? new Date(room.phaseStartedAt).getTime() : null;
};
const minutes = (ms: number) => Math.max(0, Math.floor(ms / 60000));
const duration = (totalMinutes: number) => totalMinutes >= 60 ? `${Math.floor(totalMinutes / 60)} h ${String(totalMinutes % 60).padStart(2, '0')} min` : `${totalMinutes} min`;
/** Zvláštní stav sálu přebíjí běžnou fázi. */
const special = (room: OperatingRoom) => room.isEmergency ? 'emergency' : room.isLocked ? 'locked' : room.isPaused ? 'paused' : null;

interface RoomRow {
  room: OperatingRoom;
  index: number;
  running: boolean;
  elapsed: number | null;
  planned: number | null;
  overrun: number | null;
  state: ReturnType<typeof special>;
}

export default function FlowMapView({ rooms, statuses, now, loading }: { rooms: OperatingRoom[]; statuses: FlowMapStatus[]; now: number; loading: boolean }) {
  useAppLanguage();
  const [scope, setScope] = useState<'all' | 'running' | 'overrun'>('all');
  const [hoverPhase, setHoverPhase] = useState<number | null>(null);
  /* Plochu měří ref, který se připojí pokaždé, když se plocha vykreslí. Nulové rozměry
     (skrytý modul) se ignorují, jinak by se všechny kruhy nakupily do levého horního rohu. */
  const observerRef = useRef<ResizeObserver | null>(null);
  const [size, setSize] = useState({ w: 900, h: 520 });
  const stageRef = useCallback((element: HTMLElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!element) return;
    const update = () => {
      const w = element.clientWidth, h = element.clientHeight;
      if (w > 0 && h > 0) setSize(previous => previous.w === w && previous.h === h ? previous : { w, h });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observerRef.current = observer;
  }, []);
  useEffect(() => () => observerRef.current?.disconnect(), []);

  const count = statuses.length;
  const rows = useMemo<RoomRow[]>(() => [...rooms]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(room => {
      const index = clampIndex(room.currentStepIndex, count);
      const start = phaseStart(room);
      const elapsed = start === null ? null : minutes(now - start);
      const plannedRaw = statuses[index]?.default_duration_minutes;
      const planned = typeof plannedRaw === 'number' && plannedRaw > 0 ? plannedRaw : null;
      const running = !room.isLocked && (room.currentStepIndex ?? 0) !== 0;
      return { room, index, running, elapsed, planned, overrun: running && elapsed !== null && planned !== null && elapsed > planned ? elapsed - planned : null, state: special(room) };
    }), [rooms, statuses, count, now]);

  /** Jen výkony ukončené dnes (místní datum); starší záznamy se do dneška nepočítají. */
  const today = new Date(now).toDateString();
  const completed = rows.flatMap(row => row.room.completedOperations || []).filter(operation => new Date(operation.endedAt).toDateString() === today);
  const completedMinutes = completed.map(operation => minutes(new Date(operation.endedAt).getTime() - new Date(operation.startedAt).getTime())).filter(value => value > 0);
  const averageOperation = completedMinutes.length > 0 ? Math.round(completedMinutes.reduce((sum, value) => sum + value, 0) / completedMinutes.length) : null;
  const running = rows.filter(row => row.running);
  const overruns = rows.filter(row => row.overrun !== null).sort((a, b) => (b.overrun ?? 0) - (a.overrun ?? 0));
  const ready = !loading && count > 0;

  const scoped = scope === 'running' ? running : scope === 'overrun' ? overruns : rows;
  /** Fáze a jejich pohyb: stav (přesah, nouze, výkon, pauza, připraveno) a poměr doby ve fázi k plánu. */
  const phases = statuses.map((status, index) => {
    const inPhase = scoped.filter(row => row.index === index);
    const active = inPhase.filter(row => row.running && !row.room.isPaused && row.elapsed !== null);
    const ratios = active.filter(row => row.planned !== null).map(row => (row.elapsed ?? 0) / (row.planned ?? 1));
    const ratio = ratios.length > 0 ? Math.max(...ratios) : null;
    const motion = inPhase.length === 0 ? 'empty'
      : inPhase.some(row => row.room.isEmergency) ? 'emergency'
      : inPhase.some(row => row.overrun !== null) ? 'overrun'
      : active.length > 0 ? 'running'
      : inPhase.some(row => row.room.isPaused) ? 'paused'
      : 'ready';
    return { index, name: statusName(status, index), color: statusColor(status), rooms: inPhase.length, live: inPhase.some(row => row.running), motion, ratio };
  });
  /** Rychlost otáčení: čím blíž plánu, tím rychleji; přesah a nouze nejrychleji. Připravený sál jen pomalu dýchá. */
  const spinFor = (motion: string, ratio: number | null) => motion === 'emergency' ? 1.6 : motion === 'overrun' ? 2.4
    : motion === 'running' ? Math.max(3, 14 - Math.min(1, ratio ?? 0) * 11) : 0;
  const ring = 2 * Math.PI * 22;

  /* Geometrie: zdroje (fáze) vlevo v různé hloubce, sbíhají se do uzlu provozu a velké koule vpravo. */
  const { w: W, h: H } = size;
  const bigR = Math.max(44, Math.min(62, H * 0.11));
  const bigX = W - bigR - 40, bigY = H * 0.6;
  const hubX = bigX - bigR - 70, hubY = bigY;
  const spanTop = H * 0.2, spanBottom = H * 0.9;
  const source = (index: number) => {
    const y = count > 1 ? spanTop + (index / (count - 1)) * (spanBottom - spanTop) : bigY;
    const x = hubX - 150 - ((index * 2 + 1) % 3) * Math.min(90, W * 0.08);
    return { x, y };
  };
  /* Čáry končí na okraji kruhů, nikdy ve středu: poloměr koule fáze (24 px + oběžná dráha),
     tečky prázdné fáze, malého uzlu (20 px) a velké koule s oběžnou dráhou (+10 px). */
  const HUB_R = 20;
  const edgeOf = (index: number) => (phases[index]?.rooms ?? 0) > 0 ? 28 : 6;
  const link = (index: number) => {
    const p = source(index);
    const x1 = p.x + edgeOf(index), x2 = hubX - HUB_R;
    const bend = (x2 - x1) * 0.55;
    return `M ${x1} ${p.y} C ${x1 + bend} ${p.y}, ${x2 - bend * 0.7} ${hubY}, ${x2} ${hubY}`;
  };

  /** Pořadí sálů v okně fáze: nejdřív přesah a nouze, pak probíhající výkony, pauza, připravené a uzamčené sály. */
  const rank = (row: RoomRow) => row.room.isEmergency ? 0 : row.overrun !== null ? 1 : row.running && !row.room.isPaused ? 2 : row.room.isPaused ? 3 : row.room.isLocked ? 5 : 4;

  return <div className={styles.view}>

    <div className={styles.main}>
      {/* ── Vlevo: souhrn dne a volba rozsahu ── */}
      <section className={styles.intro} aria-label={tr('Souhrn toku pacienta')}>
        <h2>{ready ? t('{0} z {1} sálů v provozu', running.length, rows.length) : '—'}</h2>
        <p>{t('Dnes dokončeno {0} výkonů, průměrný výkon {1}, přesah fáze u {2} sálů.', ready ? completed.length : '—', averageOperation !== null ? duration(averageOperation) : '—', ready ? overruns.length : '—')}</p>
        <div className={styles.links} role="group" aria-label={tr('Výběr sálů v přehledu')}>
          {([['all', 'Všechny sály'], ['running', 'V průběhu'], ['overrun', 'Přesah plánu']] as const).map(([value, label]) =>
            <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}>{tr(label)}<ArrowUpRight size={16} strokeWidth={1.6} aria-hidden="true" /></button>)}
        </div>
      </section>

      {/* ── Vpravo: sbíhající se tok ── */}
      <section ref={stageRef} className={styles.stage} aria-label={tr('Fáze workflow')}>
        {!ready ? <p className={styles.empty}>{tr(loading ? 'Načítám workflow…' : 'Workflow nemá aktivní fáze.')}</p> : <>
          <svg className={styles.lines} width={W} height={H} aria-hidden="true">
            <defs>
              <linearGradient id="flow-fade" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#6f9bff" stopOpacity="0" /><stop offset="1" stopColor="#6f9bff" stopOpacity=".45" /></linearGradient>
            </defs>
            {phases.map(phase => {
              const p = source(phase.index);
              return <g key={phase.index} data-live={phase.live || undefined}>
                <line x1={Math.max(0, p.x - 220)} y1={p.y} x2={p.x - edgeOf(phase.index)} y2={p.y} stroke="url(#flow-fade)" className={styles.tail} />
                <path d={link(phase.index)} className={styles.path} />
              </g>;
            })}
            <line x1={hubX + HUB_R} y1={hubY} x2={bigX - bigR - 11} y2={bigY} className={styles.trunk} />
          </svg>
          {phases.map(phase => {
            const p = source(phase.index);
            return <div key={phase.index} className={styles.source} data-rooms={phase.rooms > 0 || undefined} style={{ left: p.x, top: p.y, '--phase': phase.color } as React.CSSProperties}
              onMouseEnter={() => { if (phase.rooms > 0) setHoverPhase(phase.index); }} onMouseLeave={() => setHoverPhase(null)}>
              <span className={styles.sourceLabel}>{phase.name}</span>
              {phase.rooms > 0 ? <span className={styles.orb} data-motion={phase.motion} title={t('{0}: {1} sálů', phase.name, phase.rooms)}
                style={{ '--spin': `${spinFor(phase.motion, phase.ratio)}s` } as React.CSSProperties}>
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  {/* Oblouk = podíl uplynulé doby z plánu fáze (při přesahu plný). */}
                  <circle cx="24" cy="24" r="22" className={styles.track} />
                  {phase.ratio !== null && <circle cx="24" cy="24" r="22" className={styles.progress} strokeDasharray={`${Math.min(1, phase.ratio) * ring} ${ring}`} />}
                  {spinFor(phase.motion, phase.ratio) > 0 && <circle cx="24" cy="2" r="2" className={styles.satellite} />}
                </svg>
                {phase.rooms}
              </span> : <span className={styles.dot} aria-hidden="true" />}
            </div>;
          })}
          <span className={styles.hub} data-live={running.length > 0 || undefined} style={{ left: hubX, top: hubY }} title={tr('Sály ve workflow')}>{scoped.length}</span>
          <span className={styles.big} data-motion={overruns.length > 0 ? 'overrun' : running.length > 0 ? 'running' : 'ready'} style={{ left: bigX, top: bigY, width: bigR * 2, height: bigR * 2, '--share': rows.length > 0 ? running.length / rows.length : 0 } as React.CSSProperties}>
            <i className={styles.orbit} aria-hidden="true" />
            <b>{running.length}</b><small>{tr('v provozu')}</small>
          </span>
          {hoverPhase !== null && (() => {
            const list = scoped.filter(row => row.index === hoverPhase).sort((a, b) => rank(a) - rank(b) || (b.elapsed ?? -1) - (a.elapsed ?? -1));
            // Okno nesmí zakrýt kouli fáze: u horních fází pod ní, u dolních nad ní.
            const at = source(hoverPhase);
            const place = at.y < H / 2 ? { top: at.y + 44 } : { bottom: H - at.y + 70 };
            return <div role="tooltip" className={styles.card} data-list={list.length > 6 || undefined} style={{ right: 16, ...place }}>
              <header><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><b>{t('{0} · {1} sálů', statusName(statuses[hoverPhase], hoverPhase), list.length)}</b></header>
              <ul className={styles.cardList}>
                {list.map(row => <li key={row.room.id} data-tone={row.overrun !== null || row.room.isEmergency ? 'high' : undefined}>
                  <span>{row.room.name}</span>
                  <em>{row.overrun !== null ? t('+{0}', duration(row.overrun)) : row.elapsed !== null ? duration(row.elapsed) : '—'}</em>
                </li>)}
              </ul>
            </div>;
          })()}
        </>}
      </section>
    </div>

  </div>;
}
