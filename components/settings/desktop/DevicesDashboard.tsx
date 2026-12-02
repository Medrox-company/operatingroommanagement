'use client';
import React, { useState } from 'react';
import { Activity, Download, LayoutGrid, Monitor, Shield, ShieldOff, Smartphone } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale } from '../../../lib/i18n/language';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewMeter } from '../../statistics/OverviewDayMetrics';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import { formatLastSeen, isDeviceOnline, useDevices } from '../DevicesSettingsPanel';
import { DevicesTableView } from './DevicesTable';
import { FilterGroup, SearchField, SettingsBar, SettingsBody, SettingsShell, SideCard, SideNotes } from './SettingsShell';

type Filter = 'all' | 'active' | 'inactive' | 'online';
const TITLES: Record<Filter, string> = { all: 'Všechna zařízení', active: 'Aktivní zařízení', inactive: 'Deaktivovaná zařízení', online: 'Zařízení online' };
const percent = (part: number, total: number) => total > 0 ? Math.round(part / total * 100) : 0;

/** Správa zařízení na počítači ve vzhledu Statistik; mobil má dál DevicesManager. */
export function DevicesDashboard() {
  useAppLanguage();
  const model = useDevices();
  const { devices, loading, currentDeviceId, stats } = model;
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const ready = !loading;
  const needle = query.trim().toLocaleLowerCase(getAppLocale());
  const matches = (device: typeof devices[number]) => (filter === 'all'
    || (filter === 'active' && device.is_active) || (filter === 'inactive' && !device.is_active) || (filter === 'online' && isDeviceOnline(device.last_seen_at)))
    && (!needle || [device.device_name, device.platform, device.browser, device.ip_address].join(' ').toLocaleLowerCase(getAppLocale()).includes(needle));
  const current = devices.find(device => device.device_id === currentDeviceId);
  const inactive = stats.total - stats.active;
  const value = (count: number) => ready ? `${number(count)} / ${number(stats.total)}` : '—';
  return <SettingsShell kicker="SPRÁVA ZAŘÍZENÍ" icon={Smartphone} title="REGISTROVANÁ" mutedTitle="ZAŘÍZENÍ" sections={[]} section="" onSection={() => {}} label="Správa zařízení">
    <SettingsBar crumb="Správa zařízení" title={TITLES[filter]} filters={<>
      <FilterGroup<Filter> label="Filtrovat zařízení" value={filter} onChange={setFilter} options={[
        { id: 'all', label: 'Všechna', icon: LayoutGrid, count: ready ? stats.total : null },
        { id: 'active', label: 'Aktivní', icon: Shield, count: ready ? stats.active : null },
        { id: 'inactive', label: 'Deaktivovaná', icon: ShieldOff, count: ready ? inactive : null },
        { id: 'online', label: 'Online', icon: Activity, count: ready ? stats.online : null },
      ]} />
      <SearchField label="Hledat zařízení" placeholder="Hledat zařízení" value={query} onChange={setQuery} />
    </>} />
    <SettingsBody section="" label="Registrovaná zařízení" sideLabel="Souhrn zařízení" side={<>
      <SideCard icon={Monitor} title="Toto zařízení" text="Prohlížeč, ve kterém pracujete">
        <dl>
          <div><dt>{tr('Název')}</dt><dd>{current ? current.device_name || tr('Neznámé zařízení') : '—'}</dd></div>
          <div><dt>{tr('Platforma')}</dt><dd>{current ? `${current.platform} · ${current.browser}` : '—'}</dd></div>
          <div><dt>{tr('Registrace')}</dt><dd>{current ? new Date(current.created_at).toLocaleDateString(getAppLocale()) : '—'}</dd></div>
        </dl>
      </SideCard>
      <SideNotes title="Jak to funguje" items={[
        ...(ready && inactive > 0 ? [{ tone: 'warn' as const, title: 'Deaktivovaná zařízení', text: t('{0} zařízení nemá přístup do aplikace.', number(inactive)) }] : []),
        { tone: 'info', title: 'Registrace', text: 'Každé zařízení se zaregistruje při prvním přístupu do aplikace.' },
        { tone: 'info', title: 'Online', text: 'Online zařízení byla aktivní v posledních 5 minutách.' },
        ...(current ? [{ tone: 'good' as const, title: 'Naposledy aktivní', text: tr(formatLastSeen(current.last_seen_at)) }] : []),
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline items={[
        { label: 'Aktivní zařízení', hint: 'Mají přístup do aplikace', icon: <Shield size={17} />, value: value(stats.active),
          graphic: ready && <OverviewMeter percent={percent(stats.active, stats.total)} label="Aktivní zařízení" />,
          foot: !ready ? undefined : inactive > 0 ? { tone: 'warn', label: 'Deaktivováno', text: number(inactive) } : { tone: 'good', label: 'Všechna aktivní' } },
        { label: 'Online', hint: 'Aktivita v posledních 5 minutách', icon: <Activity size={17} />, value: value(stats.online),
          graphic: ready && <OverviewMeter percent={percent(stats.online, stats.total)} label="Online" /> },
        { label: 'Instalace PWA', hint: 'Zařízení s nainstalovanou aplikací', icon: <Download size={17} />, value: value(stats.pwa),
          graphic: ready && <OverviewMeter percent={percent(stats.pwa, stats.total)} label="Instalace PWA" /> },
      ]} /></div>
      <DevicesTableView model={model} filter={matches} />
    </SettingsBody>
  </SettingsShell>;
}
