'use client';
import React, { useState } from 'react';
import { ChevronDown, CircleCheck, CircleOff, Crown, LayoutGrid, Lock, Search, ShieldCheck, UserCog } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale } from '../../../lib/i18n/language';
import { FinanceTable } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewRoomBars, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import { ROLE_DEFS, useModuleToggles, type ModulesPanelProps } from '../ModulesPanel';
import { SETTINGS_TAB_SUBMODULE } from '../settings-tabs';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import { CheckCell, SettingsBar, SettingsBody, SideCard, SideNotes, Switch } from './SettingsShell';
import { DevicesTable } from './DevicesTable';
import styles from './settings-desktop.module.css';

const FILTERS = [
  { id: 'all', label: 'Všechny', icon: LayoutGrid },
  { id: 'on', label: 'Zapnuté', icon: CircleCheck },
  { id: 'off', label: 'Vypnuté', icon: CircleOff },
] as const;

/** Moduly v řádcích, role ve sloupcích; podmoduly se rozbalují pod svým modulem. */
export function ModulesView({ isAdmin, canManageRoles, modules, submodules, onToggleModule, onToggleRole, onToggleSubmodule, onToggleSubmoduleRole, summary }: ModulesPanelProps & { summary: React.ReactNode }) {
  const { pendingKey, toggleError, handleGlobalToggle, handleSubmoduleToggle, handleRoleToggle, handleSubmoduleRoleToggle } = useModuleToggles({ canManageRoles, onToggleModule, onToggleRole, onToggleSubmodule, onToggleSubmoduleRole });
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const [devices, setDevices] = useState(false);

  const sorted = [...modules].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const children = (id: string) => submodules.filter(sub => sub.module_id === id).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const needle = search.trim().toLocaleLowerCase(getAppLocale());
  const matches = (...texts: (string | null | undefined)[]) => !needle || texts.some(text => text && tr(text).toLocaleLowerCase(getAppLocale()).includes(needle));
  const enabled = modules.filter(module => module.is_enabled);
  const disabled = sorted.filter(module => !module.is_enabled);
  const disabledSubs = submodules.filter(sub => !sub.is_enabled);
  const counts = { all: modules.length, on: enabled.length, off: disabled.length };
  const visible = sorted.filter(module => (filter === 'all' || module.is_enabled === (filter === 'on')) && (matches(module.name, module.description) || children(module.id).some(sub => matches(sub.name))));
  const withRoles = enabled.reduce((sum, module) => sum + ROLE_DEFS.filter(role => module.allowed_roles?.includes(role.id)).length, 0);
  const perRole = ROLE_DEFS.map(role => ({ id: role.id, name: tr(role.label), count: enabled.filter(module => module.allowed_roles?.includes(role.id)).length }));
  const known = modules.length > 0;
  const toggleOpen = (id: string) => setOpen(open.includes(id) ? open.filter(item => item !== id) : [...open, id]);

  if (!isAdmin) return <>
    <SettingsBar crumb="Správa modulů" title="Správa modulů a rolí" />
    <SettingsBody section="modules" label="Správa modulů" sideLabel="Souhrn konfigurace" side={summary}><div className={financeStyles.status}><p>{tr('Správa modulů je dostupná pouze pro administrátora.')}</p></div></SettingsBody>
  </>;

  return <>
    <SettingsBar crumb="Správa modulů" title="Správa modulů a rolí"
      filters={<>
        <div role="group" aria-label={tr('Filtrovat moduly')}>{FILTERS.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}><Icon size={16} aria-hidden="true" />{tr(label)}<span aria-hidden="true">{known ? counts[id] : '—'}</span></button>)}</div>
        <label className={controls.search}><Search size={15} aria-hidden="true" /><input type="search" aria-label={tr('Hledat v modulech')} placeholder={tr('Hledat modul')} value={search} onChange={event => setSearch(event.target.value)} /></label>
      </>} />
    <SettingsBody section="modules" label="Správa modulů" sideLabel="Souhrn konfigurace" side={<>
      <SideCard icon={canManageRoles ? Crown : ShieldCheck} title={canManageRoles ? 'Superadministrátor' : 'Administrátor'} text="Přihlášen jako">
        <p className={controls.hint}>{tr(canManageRoles ? 'Nastavte, které role uvidí jednotlivé moduly a podmoduly. Změny se ukládají okamžitě.' : 'Přehled oprávnění vašeho zařízení. Změny provádí superadministrátor.')}</p>
      </SideCard>
      <SideCard icon={UserCog} title="Přístup rolí" text="Zapnuté moduly podle role">
        <dl>{perRole.map(role => <div key={role.id}><dt>{role.name}</dt><dd>{known ? t('{0} z {1}', role.count, enabled.length) : '—'}</dd></div>)}</dl>
      </SideCard>
      <SideNotes title="Souhrn modulů" items={[
        ...(!known ? [] : [disabled.length > 0 ? { tone: 'warn' as const, title: 'Vypnuté moduly', text: disabled.map(module => tr(module.name)).join(', ') } : { tone: 'good' as const, title: 'Moduly aplikace', text: 'Všechny moduly aplikace jsou zapnuté.' }]),
        ...(disabledSubs.length > 0 ? [{ tone: 'info' as const, title: 'Vypnuté podmoduly', text: disabledSubs.map(sub => tr(sub.name)).join(', ') }] : []),
        ...(disabled.some(module => module.id === 'acute-requests') ? [{ tone: 'warn' as const, title: 'Akutní výkony', text: 'Modul je vypnutý i pro superadministrátora. Požadavky a historie zůstávají uložené; role lze nastavovat až po zapnutí.' }] : []),
        { tone: 'info', title: 'Pozor u Nastavení', text: 'Odebráním administrátora ztratí přístup ke správě systému.' },
        { tone: 'info', title: 'Jak oprávnění fungují', text: 'Vypnutá část zmizí všem ostatním rolím bez ohledu na jejich přiřazení.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline items={[
        { label: 'Aktivní moduly', hint: 'Plný dílek je zapnutý modul', icon: <CircleCheck size={17} />, value: known ? `${enabled.length} / ${modules.length}` : '—',
          graphic: known && <OverviewRoomTicks label="Aktivní moduly" on="zapnuto" off="vypnuto" rooms={sorted.map(module => ({ id: module.id, name: tr(module.name), active: module.is_enabled }))} />,
          foot: !known ? undefined : disabled.length > 0 ? { tone: 'warn', label: 'Vypnuté', text: disabled.map(module => tr(module.name)).join(', ') } : { tone: 'good', label: 'Všechny zapnuté' } },
        { label: 'Podmoduly', hint: 'Plný dílek je zapnutá část', icon: <LayoutGrid size={17} />, value: submodules.length > 0 ? `${submodules.length - disabledSubs.length} / ${submodules.length}` : '—',
          graphic: submodules.length > 0 && <OverviewRoomTicks label="Podmoduly" on="zapnuto" off="vypnuto" rooms={submodules.map(sub => ({ id: sub.id, name: tr(sub.name), active: sub.is_enabled }))} />,
          foot: submodules.length === 0 ? undefined : disabledSubs.length > 0 ? { tone: 'info', label: 'Vypnuté', text: disabledSubs.map(sub => tr(sub.name)).join(', ') } : { tone: 'good', label: 'Všechny zapnuté' } },
        { label: 'Přidělená oprávnění', hint: 'Přístupy rolí do zapnutých modulů', icon: <UserCog size={17} />, value: known ? `${withRoles} / ${enabled.length * ROLE_DEFS.length}` : '—',
          graphic: known && <OverviewRoomBars label="Zapnuté moduly podle role" rooms={perRole} />,
          foot: known ? { tone: 'info', label: 'Nastavené role', text: String(perRole.length) } : undefined },
      ]} /></div>
      {toggleError && <div className={financeStyles.status}><p role="alert">{tr(toggleError)}</p></div>}
      <div className={[controls.matrix, styles.table, styles.roles].join(' ')}><FinanceTable title="Přístup rolí k modulům" colSpan={4 + ROLE_DEFS.length} isEmpty={visible.length === 0} emptyText={known ? 'Žádný modul neodpovídá filtru.' : 'Moduly se nepodařilo načíst.'}
        note={canManageRoles ? 'Změny se ukládají okamžitě · výběrem modulu rozbalíte jeho podmoduly.' : 'Přepínat smí pouze superadministrátor · výběrem modulu rozbalíte jeho podmoduly.'}
        head={<><th scope="col" className={tableStyles.identity}>{tr('Modul')}</th><th scope="col" className={styles.center}>{tr('Zapnuto')}</th><th scope="col" className={styles.center}>{tr('Superadmin')}</th>
          {ROLE_DEFS.map(role => <th key={role.id} scope="col" className={styles.center}>{tr(role.label)}</th>)}<th scope="col" className={styles.center}>{tr('Rolí')}</th></>}>
        {visible.map(module => {
          const parts = children(module.id);
          const expanded = open.includes(module.id);
          return <React.Fragment key={module.id}>
            <tr data-off={!module.is_enabled || undefined}>
              <th scope="row" className={tableStyles.identity}>{parts.length > 0
                ? <button type="button" className={[financeStyles.room, styles.expand].join(' ')} aria-expanded={expanded} onClick={() => toggleOpen(module.id)}><span>{tr(module.name)}<small>{t('Podmoduly: {0}', parts.length)}</small></span><ChevronDown size={15} aria-hidden="true" /></button>
                : <span className={styles.name}>{tr(module.name)}</span>}
                {module.id === 'devices' && module.is_enabled && <button type="button" className={styles.link} aria-expanded={devices} onClick={() => setDevices(!devices)}>{tr(devices ? 'Skrýt správu zařízení' : 'Spravovat zařízení')}</button>}</th>
              <td className={styles.center}><Switch checked={module.is_enabled} disabled={!canManageRoles || pendingKey === `g:${module.id}`} label={t('Globální přepínač modulu {0}', tr(module.name))} onChange={() => handleGlobalToggle(module.id, module.is_enabled)} /></td>
              <td className={styles.center}><span className={styles.locked} title={tr('Trvalý přístup')}><Lock size={13} aria-hidden="true" /></span></td>
              {ROLE_DEFS.map(role => { const allowed = !!module.allowed_roles?.includes(role.id); return <CheckCell key={role.id} checked={allowed} disabled={!canManageRoles || !module.is_enabled || pendingKey === `${module.id}:${role.id}`} label={`${tr(module.name)}: ${tr(role.label)}`} onChange={() => handleRoleToggle(module.id, role.id, allowed)} />; })}
              <td className={styles.center}>{ROLE_DEFS.filter(role => module.allowed_roles?.includes(role.id)).length}/{ROLE_DEFS.length}</td>
            </tr>
            {expanded && parts.map(sub => {
              const superadminOnly = sub.id === SETTINGS_TAB_SUBMODULE.hospital;
              const controlPlane = sub.id === SETTINGS_TAB_SUBMODULE.modules;
              return <tr key={sub.id} className={styles.sub} data-off={!sub.is_enabled || !module.is_enabled || undefined}>
                <th scope="row" className={tableStyles.identity}><span className={styles.name}>{tr(sub.name)}{controlPlane && <small>{tr('Řídicí podmodul musí zůstat aktivní')}</small>}</span></th>
                <td className={styles.center}><Switch checked={sub.is_enabled} disabled={!canManageRoles || !module.is_enabled || controlPlane || pendingKey === `sub-enabled:${sub.id}`} label={t('{0} podmodul {1}', tr(sub.is_enabled ? 'Vypnout' : 'Zapnout'), tr(sub.name))} onChange={() => handleSubmoduleToggle(sub.id, sub.is_enabled)} /></td>
                <td className={styles.center}><span className={styles.locked} title={tr('Trvalý přístup')}><Lock size={13} aria-hidden="true" /></span></td>
                {superadminOnly ? <td colSpan={ROLE_DEFS.length} className={styles.center}>{tr('Globální konfigurace bez možnosti přidělení jiné roli')}</td>
                  : ROLE_DEFS.map(role => { const allowed = !!sub.allowed_roles?.includes(role.id); return <CheckCell key={role.id} checked={allowed} disabled={!canManageRoles || !module.is_enabled || !sub.is_enabled || pendingKey === `sub:${sub.id}:${role.id}`} label={`${tr(sub.name)}: ${tr(role.label)}`} onChange={() => handleSubmoduleRoleToggle(sub.id, role.id, allowed)} />; })}
                <td className={styles.center}>{superadminOnly ? '—' : `${ROLE_DEFS.filter(role => sub.allowed_roles?.includes(role.id)).length}/${ROLE_DEFS.length}`}</td>
              </tr>;
            })}
          </React.Fragment>;
        })}
      </FinanceTable></div>
      {devices && <DevicesTable />}
    </SettingsBody>
  </>;
}
