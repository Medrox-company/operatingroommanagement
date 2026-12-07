'use client';
import React from 'react';
import { LayoutGrid } from 'lucide-react';
import { tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { number } from '../../statistics/FinanceDashboard';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import type { TabId } from '../settings-tabs';
import { AccessView } from './AccessView';
import { ConfirmDataDialog, DatabaseView } from './DatabaseView';
import { DiagnosticsView } from './DiagnosticsView';
import { HospitalView } from './HospitalView';
import { ModulesView } from './ModulesView';
import { PowerBiKeysView } from './PowerBiKeysView';
import { SettingsBar, SettingsBody, SettingsShell, SideCard, type SettingsSection } from './SettingsShell';

type Without<C extends (props: never) => unknown, K extends string = 'summary'> = Omit<Parameters<C>[0], K>;

// Krátké názvy, aby se vedle záložek vešel celý nadpis; plný název je v liště pod hlavičkou.
const SHORT_LABELS: Record<TabId, string> = { hospital: 'Zařízení', modules: 'Moduly', diagnostics: 'Připojení', database: 'Databáze', access: 'Přístup' };

/** Nastavení systému na počítači ve vzhledu Statistik; nabízí jen sekce s oprávněním. */
export function SystemSettingsDashboard({ tabs, activeTab, onTab, stats, isSuperAdmin, hospital, modules, diagnostics, database, access, reset, restore }: {
  tabs: (SettingsSection & { id: TabId })[];
  activeTab: TabId;
  onTab: (id: TabId) => void;
  stats: { enabledModules: number; disabledModules: number; configuredRoles: number; pwa: number };
  isSuperAdmin: boolean;
  hospital: Without<typeof HospitalView>;
  modules: Without<typeof ModulesView>;
  diagnostics: Without<typeof DiagnosticsView>;
  database: Without<typeof DatabaseView>;
  access: Without<typeof AccessView>;
  reset: React.ComponentProps<typeof ConfirmDataDialog> | null;
  restore: React.ComponentProps<typeof ConfirmDataDialog> | null;
}) {
  useAppLanguage();
  const section = tabs.some(tab => tab.id === activeTab) ? activeTab : null;
  const known = stats.enabledModules + stats.disabledModules > 0;
  const summary = <SideCard icon={LayoutGrid} title="Souhrn konfigurace">
    <dl>
      <div><dt>{tr('Aktivní moduly')}</dt><dd>{known ? number(stats.enabledModules) : '—'}</dd></div>
      <div><dt>{tr('Vypnuté moduly')}</dt><dd>{known ? number(stats.disabledModules) : '—'}</dd></div>
      <div><dt>{tr('Nastavené role')}</dt><dd>{known ? number(stats.configuredRoles) : '—'}</dd></div>
      <div><dt>{tr('Instalace PWA')}</dt><dd>{tr(stats.pwa ? 'aktivní' : 'prohlížeč')}</dd></div>
    </dl>
  </SideCard>;
  return <SettingsShell kicker="SYSTEM CONTROL" sections={tabs.map(tab => ({ ...tab, label: SHORT_LABELS[tab.id] }))} section={section ?? ''} onSection={id => onTab(id as TabId)} label="Sekce nastavení systému">
    {section === 'hospital' && isSuperAdmin && <HospitalView {...hospital} summary={summary}>
      {hospital.hospital.id && <PowerBiKeysView hospitalId={hospital.hospital.id} hospitalName={hospital.hospital.hospital_name} />}
    </HospitalView>}
    {section === 'modules' && <ModulesView {...modules} summary={summary} />}
    {section === 'diagnostics' && <DiagnosticsView {...diagnostics} summary={summary} />}
    {section === 'database' && <DatabaseView {...database} summary={summary} />}
    {section === 'access' && <AccessView key={access.hospitalId} {...access} />}
    {tabs.length === 0 && <>
      <SettingsBar crumb="Nastavení systému" title="Bez oprávnění" />
      <SettingsBody section="" label="Nastavení systému" sideLabel="Souhrn konfigurace" side={null}>
        <div className={financeStyles.status}><p>{tr('Nemáte přidělenou žádnou část nastavení systému.')}</p><p>{tr('Přístup k jednotlivým podmodulům nastavuje superadministrátor.')}</p></div>
      </SettingsBody>
    </>}
    {reset && <ConfirmDataDialog {...reset} />}
    {restore && <ConfirmDataDialog {...restore} />}
  </SettingsShell>;
}
