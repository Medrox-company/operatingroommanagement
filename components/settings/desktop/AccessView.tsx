'use client';
import React, { useState } from 'react';
import { Building2, CircleCheck, CircleOff, Eye, EyeOff, KeyRound, LayoutGrid, Loader2, LogOut, Search, UserCog, UserRoundCheck } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale } from '../../../lib/i18n/language';
import { ROLE_LABELS, type UserRole } from '../../../contexts/AuthContext';
import { useHospitalAccess } from '../../../hooks/useHospitalAccess';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import type { AccessPanelProps } from '../AccessPanel';
import { HospitalSsoSettings } from '../HospitalSsoSettings';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { SettingsBar, SettingsBody, SettingsDialog, SideCard, SideNotes, Switch } from './SettingsShell';
import styles from './settings-desktop.module.css';

const FILTERS = [
  { id: 'all', label: 'Všichni', icon: LayoutGrid },
  { id: 'on', label: 'Povolení', icon: CircleCheck },
  { id: 'off', label: 'Bez přístupu', icon: CircleOff },
] as const;
const roleName = (role?: string) => role ? tr(ROLE_LABELS[role as UserRole] ?? role) : '—';

export function AccessView({ user, isAdmin, isSuperAdmin, onLogout, hospitalName, hospitalId }: AccessPanelProps) {
  const {
    accessUsers, accessLoading, accessSaving, accessError, passwordFor, passwordValue, passwordRepeat, passwordVisible, passwordSaving, passwordError, passwordDone,
    closePasswordForm, openPasswordForm, canChangePasswordOf, submitPassword, toggleAccess, loadAccess, setPasswordValue, setPasswordRepeat, setPasswordVisible, setPasswordError,
  } = useHospitalAccess({ isAdmin, isSuperAdmin, hospitalId });
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [search, setSearch] = useState('');
  const ready = !accessLoading && accessUsers.length > 0;
  const allowed = accessUsers.filter(item => item.has_access);
  const noPassword = allowed.filter(item => !item.has_password);
  const secured = allowed.filter(item => item.has_password);
  const inactive = accessUsers.filter(item => !item.is_active);
  const counts = { all: accessUsers.length, on: allowed.length, off: accessUsers.length - allowed.length };
  const needle = search.trim().toLocaleLowerCase(getAppLocale());
  const visible = accessUsers.filter(item => (filter === 'all' || item.has_access === (filter === 'on')) && (!needle || `${item.name} ${item.email} ${roleName(item.role)}`.toLocaleLowerCase(getAppLocale()).includes(needle)));
  const target = accessUsers.find(item => item.id === passwordFor);
  const listNames = (items: typeof accessUsers) => items.map(item => item.name).join(', ');
  return <>
    <SettingsBar crumb="Přihlášení a přístup" title="Uživatelé nemocnice"
      filters={isAdmin && <>
        <div role="group" aria-label={tr('Filtrovat uživatele')}>{FILTERS.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}><Icon size={16} aria-hidden="true" />{tr(label)}<span aria-hidden="true">{ready ? counts[id] : '—'}</span></button>)}</div>
        <label className={controls.search}><Search size={15} aria-hidden="true" /><input type="search" aria-label={tr('Hledat uživatele')} placeholder={tr('Hledat uživatele')} value={search} onChange={event => setSearch(event.target.value)} /></label>
      </>}
      actions={<button type="button" className={controls.secondary} onClick={onLogout}><LogOut size={15} aria-hidden="true" />{tr('Odhlásit se')}</button>} />
    <SettingsBody section="access" label="Přihlášení a přístup" sideLabel="Souhrn přístupu" side={<>
      <SideCard icon={UserCog} title="Aktuální relace" text="Pod kým jste přihlášeni">
        <dl>
          <div><dt>{tr('Jméno')}</dt><dd>{user?.name || '—'}</dd></div>
          <div><dt>{tr('E-mail')}</dt><dd>{user?.email || '—'}</dd></div>
          <div><dt>{tr('Role')}</dt><dd>{roleName(user?.role)}</dd></div>
        </dl>
      </SideCard>
      <SideCard icon={Building2} title="Kontext zařízení" text="Databázový kontext celé relace">
        <dl><div><dt>{tr('Připojeno k')}</dt><dd>{hospitalName || tr('Nenakonfigurováno')}</dd></div><div><dt>{tr('Režim')}</dt><dd>{tr('Oddělený multi-hospital')}</dd></div></dl>
      </SideCard>
      <SideNotes title="Souhrn přístupu" items={[
        ...(isAdmin && ready ? [noPassword.length > 0 ? { tone: 'warn' as const, title: 'Bez hesla pro toto zařízení', text: listNames(noPassword) } : { tone: 'good' as const, title: 'Hesla', text: 'Všechny povolené role mají heslo.' }] : []),
        ...(inactive.length > 0 ? [{ tone: 'info' as const, title: 'Neaktivní účty', text: listNames(inactive) }] : []),
        { tone: 'info', title: 'Hesla zařízení', text: 'Každé zařízení má vlastní hesla — kromě superadministrátora, který se přihlašuje přes Google.' },
        { tone: 'info', title: 'Oddělení dat', text: 'Data nemocnic jsou oddělena pomocí hospital_id a RLS pravidel.' },
      ]} />
    </>}>
      {!isAdmin ? <div className={financeStyles.status}><p>{tr('Přístupy ostatních uživatelů spravuje administrátor.')}</p></div> : <>
        <div className={overviewStyles.dayHeader}><OverviewMeasures inline items={[
          { label: 'Povolený přístup', hint: 'Plný dílek se může přihlásit', icon: <UserRoundCheck size={17} />, value: ready ? `${allowed.length} / ${accessUsers.length}` : '—',
            graphic: ready && <OverviewRoomTicks label="Povolený přístup" on="povoleno" off="zakázáno" rooms={accessUsers.map(item => ({ id: item.id, name: item.name, active: item.has_access }))} />,
            foot: !ready ? undefined : counts.off > 0 ? { tone: 'info', label: 'Bez přístupu', text: listNames(accessUsers.filter(item => !item.has_access)) } : { tone: 'good', label: 'Všichni povoleni' } },
          { label: 'Nastavená hesla', hint: 'Z povolených uživatelů', icon: <KeyRound size={17} />, value: ready ? `${secured.length} / ${allowed.length}` : '—',
            graphic: ready && allowed.length > 0 && <OverviewRoomTicks label="Nastavená hesla" on="heslo nastaveno" off="bez hesla" rooms={allowed.map(item => ({ id: item.id, name: item.name, active: item.has_password }))} />,
            foot: !ready ? undefined : noPassword.length > 0 ? { tone: 'warn', label: 'Bez hesla', text: listNames(noPassword) } : { tone: 'good', label: 'Všechna nastavená' } },
          { label: 'Aktivní účty', hint: 'Účty povolené v systému', icon: <UserCog size={17} />, value: ready ? `${accessUsers.length - inactive.length} / ${accessUsers.length}` : '—',
            graphic: ready && <OverviewRoomTicks label="Aktivní účty" on="aktivní" off="neaktivní" rooms={accessUsers.map(item => ({ id: item.id, name: item.name, active: item.is_active }))} />,
            foot: !ready ? undefined : inactive.length > 0 ? { tone: 'warn', label: 'Neaktivní', text: listNames(inactive) } : { tone: 'good', label: 'Všechny aktivní' } },
        ]} /></div>
        {isSuperAdmin && hospitalId && <HospitalSsoSettings key={hospitalId}
          hospitalId={hospitalId} hospitalName={hospitalName} users={accessUsers} usersLoading={accessLoading} />}
        {accessError && <div className={financeStyles.status}><p role="alert">{tr(accessError)}</p><button type="button" onClick={() => void loadAccess()}>{tr('Zkusit znovu')}</button></div>}
        {accessLoading ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám uživatele…')}</p></div>
          : !(accessError && accessUsers.length === 0) && <div className={styles.table}><FinanceTable title="Uživatelé nemocnice" note="Přepínač přístupu se ukládá hned · heslo platí jen pro toto zařízení." colSpan={5} isEmpty={visible.length === 0} emptyText={accessUsers.length === 0 ? 'Nebyli nalezeni žádní uživatelé.' : 'Filtru neodpovídá žádný uživatel.'}
            head={<><th scope="col" className={tableStyles.identity}>{tr('Uživatel')}</th><th scope="col" className={rateStyles.text}>{tr('Role')}</th><th scope="col" className={styles.center}>{tr('Přístup')}</th><th scope="col" className={rateStyles.text}>{tr('Heslo')}</th><th scope="col" className={styles.action}>{tr('Úprava')}</th></>}
            foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><td className={rateStyles.text}>{t('{0} uživatelů', number(visible.length))}</td><td className={styles.center}>{number(visible.filter(item => item.has_access).length)}</td><td className={rateStyles.text}>{t('{0} s heslem', number(visible.filter(item => item.has_password).length))}</td><td /></>}>
            {visible.map(item => <tr key={item.id} data-off={!item.is_active || undefined}>
              <th scope="row" className={tableStyles.identity}><span className={styles.name}>{item.name}<small>{item.email}</small></span></th>
              <td className={rateStyles.text}>{roleName(item.role)}{!item.is_active && <small>{tr('Neaktivní účet')}</small>}</td>
              <td className={styles.center}>{item.access_is_global ? tr('Všechna zařízení') : <Switch checked={item.has_access} disabled={accessSaving === item.id || !item.is_active} label={t('{0}: {1}', item.name, tr('Přístup'))} onChange={() => void toggleAccess(item)} />}</td>
              <td className={rateStyles.text}>{passwordDone === item.id ? <span className={rateStyles.state} role="status">{tr('Heslo změněno')}</span>
                : item.has_password ? <span className={rateStyles.state}>{tr('Nastaveno')}</span>
                : item.has_access ? <span className={rateStyles.state} data-missing="" title={tr('Heslo pro toto zařízení není nastavené.')}>{tr('Nenastaveno')}</span> : <span className={tableStyles.empty}>—</span>}</td>
              <td className={styles.action}><span className={rateStyles.buttons}><button type="button" disabled={!canChangePasswordOf(item.role)} aria-label={t('Heslo: {0}', item.name)} title={tr(canChangePasswordOf(item.role) ? 'Nastavit nové heslo' : 'Heslo superadministrátora může měnit pouze superadministrátor')} onClick={() => openPasswordForm(item.id)}><KeyRound size={13} aria-hidden="true" />{tr('Heslo')}</button></span></td>
            </tr>)}
          </FinanceTable></div>}
      </>}
    </SettingsBody>
    {target && <SettingsDialog crumb="Přihlášení a přístup" title={t('Nové heslo: {0}', target.name)} busy={passwordSaving} onClose={closePasswordForm} onSubmit={() => { if (!passwordSaving && passwordValue) void submitPassword(target); }} footer={<>
      <p>{tr('Nejméně 10 znaků')}</p>
      <button type="button" className={styles.dialogSecondary} disabled={passwordSaving} onClick={closePasswordForm}>{tr('Zrušit')}</button>
      <button type="submit" className={styles.dialogPrimary} disabled={passwordSaving || passwordValue.length === 0}>{passwordSaving ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <KeyRound size={15} aria-hidden="true" />}{tr('Nastavit heslo')}</button>
    </>}>
      <p className={styles.lead}>{tr('V ostatních zařízeních zůstane heslo této role beze změny. Uživateli ho předejte bezpečnou cestou — zpětně už ho nikde nepřečtete.')}</p>
      <div className={styles.passwords}>
        {([['Nové heslo', passwordValue, setPasswordValue], ['Heslo znovu', passwordRepeat, setPasswordRepeat]] as const).map(([label, value, change]) => <label key={label} className={styles.formField}><span>{tr(label)}</span><input type={passwordVisible ? 'text' : 'password'} autoComplete="new-password" value={value} onChange={event => { change(event.target.value); setPasswordError(null); }} /></label>)}
      </div>
      <button type="button" className={styles.reveal} aria-pressed={passwordVisible} onClick={() => setPasswordVisible(shown => !shown)}>{passwordVisible ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}{tr(passwordVisible ? 'Skrýt heslo' : 'Zobrazit heslo')}</button>
      {passwordError && <p className={styles.result} role="alert" data-error="">{tr(passwordError)}</p>}
    </SettingsDialog>}
  </>;
}
