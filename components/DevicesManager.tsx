'use client';
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import ModulePageHeading from './ModulePageHeading';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { DevicesDashboard } from './settings/desktop/DevicesDashboard';
import { 
  Smartphone, 
  Monitor, 
  Tablet,
  Shield, 
  ShieldOff, 
  Trash2, 
  Edit3, 
  Check, 
  X, 
  RotateCcw,
  Activity,
  Download,
  Info,
  AlertTriangle,
  Loader2,
  Globe,
  ChevronLeft
} from 'lucide-react';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { useHospitalRealtime } from '@/contexts/RealtimeContext';

interface DeviceInfo {
  id: string;
  device_id: string;
  device_name: string | null;
  device_type: string;
  platform: string;
  browser: string;
  is_active: boolean;
  is_pwa_installed: boolean;
  last_seen_at: string;
  installed_at: string | null;
  created_at: string;
  ip_address: string | null;
}

interface DevicesManagerProps {
  onBack?: () => void;
}

// Helper functions
function getCurrentDeviceId(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('orm_device_id') || '';
}

function isDeviceOnline(lastSeenAt: string): boolean {
  const lastSeen = new Date(lastSeenAt).getTime();
  const now = Date.now();
  return now - lastSeen < 5 * 60 * 1000;
}

function formatLastSeen(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  
  if (diffMins < 1) return 'Právě teď';
  if (diffMins < 60) return `Před ${diffMins} min`;
  if (diffHours < 24) return `Před ${diffHours} hod`;
  if (diffDays < 7) return `Před ${diffDays} dny`;
  return date.toLocaleDateString(getAppLocale());
}

function getDeviceTypeIcon(deviceType: string) {
  if (deviceType === 'mobile') return Smartphone;
  if (deviceType === 'tablet') return Tablet;
  return Monitor;
}

/** Počítač má Správu zařízení ve vzhledu Statistik, telefon původní karty. */
const DevicesManager: React.FC<DevicesManagerProps> = (props) => {
  const isMobileViewport = useMediaQuery('(max-width: 767px)');
  return isMobileViewport ? <MobileDevicesManager {...props} /> : <DevicesDashboard />;
};

const MobileDevicesManager: React.FC<DevicesManagerProps> = ({ onBack }) => {
  useAppLanguage();
  const confirm = useConfirm();
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentDeviceId, setCurrentDeviceId] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  useHospitalRealtime('devices', (payload) => {
    if (payload.eventType === 'INSERT' && payload.new) {
      const device = payload.new as unknown as DeviceInfo;
      setDevices((prev) => prev.some((item) => item.id === device.id) ? prev : [device, ...prev]);
    } else if (payload.eventType === 'UPDATE' && payload.new) {
      const device = payload.new as unknown as DeviceInfo;
      setDevices((prev) => prev.map((item) => item.id === device.id ? { ...item, ...device } : item));
    } else if (payload.eventType === 'DELETE' && payload.old) {
      const id = payload.old.id;
      setDevices((prev) => prev.filter((item) => item.id !== id));
    }
  }, () => { void fetchDevices(); });

  const fetchDevices = useCallback(async () => {
    try {
      setError(null);
      const response = await fetch('/api/devices');
      if (!response.ok) throw new Error('Failed to fetch devices');
      const data = await response.json();
      setDevices(data.devices || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při načítání zařízení');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCurrentDeviceId(getCurrentDeviceId());
    void fetchDevices();
  }, [fetchDevices]);

  const handleToggleActive = async (id: string, active: boolean) => {
    try {
      const response = await fetch('/api/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, is_active: active }),
      });
      if (!response.ok) throw new Error('Failed to update device');
      setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, is_active: active } : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při aktualizaci');
    }
  };

  const handleRename = async (id: string) => {
    if (!editName.trim()) return;
    try {
      const response = await fetch('/api/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, device_name: editName.trim() }),
      });
      if (!response.ok) throw new Error('Failed to rename device');
      setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, device_name: editName.trim() } : d)));
      setEditingId(null);
      setEditName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při přejmenování');
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirm(tr({
      title: 'Smazat zařízení?',
      description: 'Tato akce je nevratná.',
      confirmLabel: 'Smazat',
      danger: true,
    })))) return;
    try {
      const response = await fetch(`/api/devices?id=${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete device');
      setDevices((prev) => prev.filter((d) => d.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při mazání');
    }
  };

  // Stats
  const stats = {
    total: devices.length,
    active: devices.filter((d) => d.is_active).length,
    online: devices.filter((d) => isDeviceOnline(d.last_seen_at)).length,
    pwa: devices.filter((d) => d.is_pwa_installed).length,
  };

  return (
    <div className="statistics-module min-h-full w-full pb-10 font-sans">
      <header className="mb-7">
        <ModulePageHeading icon={Smartphone} kicker={tr("SPRÁVA ZAŘÍZENÍ")} title={tr("REGISTROVANÁ")} mutedTitle={tr("ZAŘÍZENÍ")} />
      </header>

      {/* Stejná lišta jako v Rozpisu sálů a Operačních oborech. */}
      <section className="admin-toolbar hide-scrollbar mb-4 overflow-x-auto rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
        <div className="flex min-w-max items-center gap-2.5">
          {tr(([
            { label: 'Celkem', value: stats.total, suffix: 'zařízení', icon: Smartphone, color: '#38BDF8' },
            { label: 'Aktivní', value: stats.active, suffix: 'zařízení', icon: Shield, color: '#34D399' },
            { label: 'Online', value: stats.online, suffix: 'zařízení', icon: Activity, color: '#22D3EE' },
            { label: 'PWA', value: stats.pwa, suffix: 'instalací', icon: Download, color: '#A78BFA' },
          ] as const).map(({ label, value, suffix, icon: Icon, color }) => (
            <div key={label} className="relative flex h-[68px] w-[112px] shrink-0 items-center overflow-hidden rounded-lg border border-white/[0.05] bg-black/10 px-3 py-2.5 2xl:w-[128px]">
              <div className="flex w-full items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[8px] font-semibold uppercase tracking-[0.08em] text-white/38" title={tr(label)}>{tr(label)}</p>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-[22px] font-light leading-none tabular-nums text-white/95">{tr(value)}</span>
                    <span className="text-[8px] font-medium text-white/28">{tr(suffix)}</span>
                  </div>
                </div>
                <Icon className="h-4 w-4 shrink-0" style={{ color }} strokeWidth={1.5} />
              </div>
            </div>
          )))}

          <div className="ml-1 h-10 w-px shrink-0 bg-white/[0.07]" aria-hidden="true" />

          <div className="w-[104px] shrink-0">
            <h2 className="text-[11px] font-semibold leading-tight text-white/92">{tr("Registrovaná zařízení")}</h2>
            <p className="mt-1 text-[8px] leading-tight text-white/38">{tr("Přístupy do aplikace")}</p>
          </div>

          <button
            type="button"
            onClick={fetchDevices}
            disabled={loading}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.025] text-white/42 hover:text-white disabled:opacity-40"
            aria-label={tr("Obnovit seznam zařízení")}
          >
            <RotateCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {/* Info banner */}
      <div className="mb-4 flex gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] p-3.5">
        <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
        <div className="text-sm text-white/70 leading-relaxed">
          <strong className="text-white">{tr("Jak to funguje:")}</strong>{tr(" Každé zařízení se automaticky zaregistruje při prvním přístupu do aplikace. Zařízení s ")}<span className="text-purple-400">{tr("nainstalovanou PWA")}</span>{tr(" jsou označena fialovou ikonou.")}<span className="text-cyan-400">{tr(" Online")}</span>{tr(" zařízení byla aktivní v posledních 5 minutách.")}</div>
      </div>

      {/* Error */}
      {tr(error && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.045] p-3.5 text-xs text-amber-100/85">
          <AlertTriangle className="w-5 h-5" />
          <span>{tr(error)}</span>
        </div>
      ))}

      {/* Loading */}
      {tr(loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
        </div>
      ))}

      {/* Empty state */}
      {tr(!loading && devices.length === 0 && (
        <div className="text-center py-12">
          <Smartphone className="w-12 h-12 text-white/20 mx-auto mb-4" />
          <p className="text-white/50">{tr("Zatím nebyla registrována žádná zařízení")}</p>
        </div>
      ))}

      {/* Devices list */}
      {tr(!loading && devices.length > 0 && (
        <div className="space-y-3">
          {tr(devices.map((device) => {
            const isCurrentDevice = device.device_id === currentDeviceId;
            const online = isDeviceOnline(device.last_seen_at);
            const DeviceIcon = getDeviceTypeIcon(device.device_type);

            return (
              <motion.div
                key={device.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`admin-device-card relative rounded-2xl border p-4 transition-all ${
                  !device.is_active
                    ? 'border-red-500/20 bg-red-500/[0.02] opacity-60'
                    : isCurrentDevice
                    ? 'border-blue-500/40 bg-blue-500/[0.06]'
                    : 'border-white/10 bg-white/[0.02]'
                }`}
              >
                {/* Current Device Badge */}
                {tr(isCurrentDevice && (
                  <div className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full bg-blue-500 text-[10px] font-bold uppercase tracking-wider text-white">
                    {tr("Toto zařízení")}</div>
                ))}

                <div className="flex items-start gap-4">
                  {/* Icon */}
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                    device.is_pwa_installed ? 'bg-purple-500/20' : device.is_active ? 'bg-blue-500/20' : 'bg-red-500/20'
                  }`}>
                    <DeviceIcon className={`w-6 h-6 ${
                      device.is_pwa_installed ? 'text-purple-400' : device.is_active ? 'text-blue-400' : 'text-red-400'
                    }`} />
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    {tr(editingId === device.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="flex-1 px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-sm focus:outline-none focus:border-blue-500"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRename(device.id);
                            if (e.key === 'Escape') { setEditingId(null); setEditName(''); }
                          }}
                        />
                        <button
                          onClick={() => handleRename(device.id)}
                          className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => { setEditingId(null); setEditName(''); }}
                          className="p-1.5 rounded-lg bg-white/10 text-white/60 hover:bg-white/20"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-white truncate text-lg">
                          {tr(device.device_name || 'Neznámé zařízení')}
                        </h3>
                        {tr(online && (
                          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" title={tr("Online")} />
                        ))}
                        {tr(device.is_pwa_installed && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-purple-500/20 text-purple-300">{tr("PWA")}</span>
                        ))}
                      </div>
                    ))}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-white/40">
                      <span>{tr(device.platform)}</span>
                      <span>•</span>
                      <span>{tr(device.browser)}</span>
                      <span>•</span>
                      <span>{tr(formatLastSeen(device.last_seen_at))}</span>
                    </div>
                    
                    {/* Detailed info */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 pt-2 border-t border-white/5 text-xs text-white/30">
                      {tr(device.ip_address && (
                        <div className="flex items-center gap-1">
                          <Globe className="w-3 h-3" />
                          <span>{tr(device.ip_address)}</span>
                        </div>
                      ))}
                      <div className="flex items-center gap-1">
                        <span>{tr("ID: ")}{tr(device.device_id.slice(0, 12))}...</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span>{tr("Registrace: ")}{tr(new Date(device.created_at).toLocaleDateString(getAppLocale()))}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => { setEditingId(device.id); setEditName(device.device_name || ''); }}
                      className="p-2 rounded-lg bg-white/5 text-white/40 hover:bg-white/10 hover:text-white transition-colors"
                      title={tr("Přejmenovat")}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleToggleActive(device.id, !device.is_active)}
                      className={`p-2 rounded-lg transition-colors ${
                        device.is_active
                          ? 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                      }`}
                      title={tr(device.is_active ? 'Deaktivovat' : 'Aktivovat')}
                    >
                      {tr(device.is_active ? <ShieldOff className="w-4 h-4" /> : <Shield className="w-4 h-4" />)}
                    </button>
                    {tr(!isCurrentDevice && (
                      <button
                        onClick={() => handleDelete(device.id)}
                        className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
                        title={tr("Smazat")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            );
          }))}
        </div>
      ))}
    </div>
  );
};

export default DevicesManager;
