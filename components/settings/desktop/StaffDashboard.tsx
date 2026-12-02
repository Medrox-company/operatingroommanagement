'use client';
import React, { useState } from 'react';
import { CalendarOff, Check, Heart, Loader2, MapPin, Pencil, Plus, Shield, Star, Stethoscope, Trash2, UserRoundCheck, Users } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import type { SkillLevel } from '../../../types';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewMeter, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { SearchField, SettingsBar, SettingsBody, SettingsDialog, SettingsShell, SideCard, SideNotes, Switch } from './SettingsShell';
import styles from './settings-desktop.module.css';

export interface StaffPerson {
  id: string; name: string; role: 'DOCTOR' | 'NURSE'; skill_level?: SkillLevel; availability?: number; is_external?: boolean; is_recommended?: boolean;
  is_active: boolean; sick_leave_days?: number; vacation_days?: number; notes?: string;
}
type Category = 'doctors' | 'nurses';
const SKILLS: { id: SkillLevel; label: string; name: string }[] = [
  { id: 'L3', label: 'L3', name: 'L3' }, { id: 'L2', label: 'L2', name: 'L2' }, { id: 'L1', label: 'L1', name: 'L1' },
  { id: 'A', label: 'Abs.', name: 'Absolvent' }, { id: 'SR', label: 'SR', name: 'SR' }, { id: 'N', label: 'Nov.', name: 'Nováček' }, { id: 'S', label: 'Stáž', name: 'Stáž' },
];
const skillLabel = (level?: SkillLevel) => SKILLS.find(item => item.id === level)?.label;
const availability = (person: StaffPerson) => Math.max(0, Math.min(100, person.availability ?? 100));
const absence = (person: StaffPerson) => (person.sick_leave_days ?? 0) + (person.vacation_days ?? 0);
const roleName = (role: StaffPerson['role']) => role === 'DOCTOR' ? 'Anesteziologický lékař' : 'Sálová sestra';

/** Úprava pracovníka; ukládá se až tlačítkem. */
function StaffDialog({ person, saving, onClose, onSave, onDelete }: { person: StaffPerson; saving: boolean; onClose: () => void; onSave: (person: StaffPerson) => void; onDelete: () => void }) {
  const [draft, setDraft] = useState<StaffPerson>({ ...person });
  const set = (patch: Partial<StaffPerson>) => setDraft(current => ({ ...current, ...patch }));
  const days = (value: string) => Math.max(0, parseInt(value, 10) || 0);
  return <SettingsDialog crumb="Personál" title={draft.name || tr('Upravit personál')} busy={saving} onClose={onClose} onSubmit={() => { if (!saving && draft.name.trim()) onSave(draft); }} footer={<>
    <button type="button" className={styles.dialogSecondary} disabled={saving} onClick={onDelete}><Trash2 size={14} aria-hidden="true" />{tr('Smazat')}</button>
    <button type="submit" className={styles.dialogPrimary} disabled={saving || !draft.name.trim()}>{saving ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}{tr('Uložit změny')}</button>
  </>}>
    <div className={styles.formGrid}>
      <label className={[styles.formField, styles.full].join(' ')}><span>{tr('Jméno')}</span><input value={draft.name} placeholder={tr('Zadejte jméno...')} onChange={event => set({ name: event.target.value })} /></label>
    </div>
    <fieldset className={styles.formField}><legend><span>{tr('Role')}</span></legend><div className={styles.checks}>
      {(['DOCTOR', 'NURSE'] as const).map(role => <label key={role}><input type="radio" name="staff-role" checked={draft.role === role} onChange={() => set({ role })} />{tr(roleName(role))}</label>)}
    </div></fieldset>
    <fieldset className={styles.formField}><legend><span>{tr('Úroveň dovedností')}</span></legend><div className={styles.choices}>
      {SKILLS.map(skill => <label key={skill.id} title={tr(skill.name)}><input type="radio" name="staff-skill" checked={draft.skill_level === skill.id} onChange={() => set({ skill_level: skill.id })} />{tr(skill.label)}</label>)}
    </div></fieldset>
    <label className={styles.formField}><span>{t('Dostupnost · {0} %', number(availability(draft)))}</span><input className={styles.range} type="range" min="0" max="100" step="10" value={availability(draft)} onChange={event => set({ availability: parseInt(event.target.value, 10) })} /></label>
    <div className={styles.formGrid}>
      <label className={styles.formField}><span>{tr('PN (dny)')}</span><input type="number" min="0" value={draft.sick_leave_days ?? 0} onChange={event => set({ sick_leave_days: days(event.target.value) })} /></label>
      <label className={styles.formField}><span>{tr('Dovolená (dny)')}</span><input type="number" min="0" value={draft.vacation_days ?? 0} onChange={event => set({ vacation_days: days(event.target.value) })} /></label>
    </div>
    <div className={styles.checks}>
      <label><input type="checkbox" checked={Boolean(draft.is_external)} onChange={event => set({ is_external: event.target.checked })} />{tr('Externí pracovník')}</label>
      <label><input type="checkbox" checked={Boolean(draft.is_recommended)} onChange={event => set({ is_recommended: event.target.checked })} />{tr('Doporučený')}</label>
    </div>
    <label className={styles.formField}><span>{tr('Poznámky')}</span><textarea rows={2} value={draft.notes ?? ''} placeholder={tr('Zadejte dodatečné poznámky...')} onChange={event => set({ notes: event.target.value })} /></label>
    <label className={styles.toggleRow}><span><b>{tr('Aktivní pracovník')}</b><small>{tr('Neaktivního pracovníka nelze přiřadit na sál.')}</small></span><input type="checkbox" checked={draft.is_active} onChange={event => set({ is_active: event.target.checked })} /></label>
  </SettingsDialog>;
}

/** Personál na počítači ve vzhledu Statistik; data a ukládání drží StaffManager. */
export function StaffDashboard({ staff, visible, category, onCategory, query, onQuery, loading, saving, selected, onSelect, onToggle, onSave, onDelete, adding, onAdding, newName, onNewName, onAdd }: {
  staff: StaffPerson[];
  /** Pracovníci zvolené kategorie po hledání. */
  visible: StaffPerson[];
  category: Category;
  onCategory: (category: Category) => void;
  query: string;
  onQuery: (query: string) => void;
  loading: boolean;
  saving: boolean;
  selected: StaffPerson | null;
  onSelect: (id: string | null) => void;
  onToggle: (person: StaffPerson) => void;
  onSave: (person: StaffPerson) => void;
  onDelete: (id: string) => void;
  adding: boolean;
  onAdding: (adding: boolean) => void;
  newName: string;
  onNewName: (name: string) => void;
  onAdd: () => void;
}) {
  useAppLanguage();
  const ready = !loading;
  const role = category === 'doctors' ? 'DOCTOR' : 'NURSE';
  const group = staff.filter(person => person.role === role);
  const active = group.filter(person => person.is_active);
  const available = active.filter(person => availability(person) > 0);
  const absent = group.filter(person => absence(person) > 0);
  const average = active.length > 0 ? Math.round(active.reduce((sum, person) => sum + availability(person), 0) / active.length) : 0;
  const label = category === 'doctors' ? 'Anesteziologové' : 'Sestry';
  return <SettingsShell kicker="STAFF MANAGEMENT" icon={Shield} title="PERSONÁLNÍ" mutedTitle="MANAGEMENT" label="Kategorie personálu" section={category} onSection={id => onCategory(id as Category)}
    sections={[{ id: 'doctors', label: 'Anesteziologové', icon: Stethoscope }, { id: 'nurses', label: 'Sestry', icon: Heart }]}>
    <SettingsBar crumb={label} title={category === 'doctors' ? 'Anesteziologičtí lékaři' : 'Sálové sestry'}
      filters={<SearchField label="Hledat pracovníka" placeholder="Hledat jméno" value={query} onChange={onQuery} />}
      actions={<button type="button" className={controls.primary} onClick={() => onAdding(true)}><Plus size={15} aria-hidden="true" />{tr(category === 'doctors' ? 'Přidat lékaře' : 'Přidat sestru')}</button>} />
    <SettingsBody section={category} label={label} sideLabel="Souhrn personálu" side={<>
      <SideCard icon={Users} title="Úroveň dovedností" text="Aktivní pracovníci kategorie">
        <dl>{SKILLS.map(skill => <div key={skill.id}><dt>{tr(skill.name)}</dt><dd>{ready ? number(active.filter(person => person.skill_level === skill.id).length) : '—'}</dd></div>)}
          <div><dt>{tr('Bez úrovně')}</dt><dd>{ready ? number(active.filter(person => !person.skill_level).length) : '—'}</dd></div></dl>
      </SideCard>
      <SideNotes title="Souhrn personálu" items={[
        ...(ready && absent.length > 0 ? [{ tone: 'warn' as const, title: 'Absence', text: absent.map(person => `${person.name} (PN ${person.sick_leave_days ?? 0}, D ${person.vacation_days ?? 0})`).join(', ') }] : []),
        ...(ready && group.length > 0 && absent.length === 0 ? [{ tone: 'good' as const, title: 'Absence', text: 'Nikdo z kategorie nemá zapsanou absenci.' }] : []),
        { tone: 'info', title: 'Přiřazení na sály', text: 'Pracovníky na sály přiřazuje Přehled personálu nebo detail sálu.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline className={styles.four} items={[
        { label: 'Aktivní', hint: 'Plný dílek je aktivní pracovník', icon: <UserRoundCheck size={17} />, value: ready ? `${number(active.length)} / ${number(group.length)}` : '—',
          graphic: ready && group.length > 0 && <OverviewRoomTicks label="Aktivní" on="aktivní" off="neaktivní" rooms={group.map(person => ({ id: person.id, name: person.name, active: person.is_active }))} /> },
        { label: 'K dispozici', hint: 'Aktivní s dostupností nad 0 %', icon: <Users size={17} />, value: ready ? number(available.length) : '—' },
        { label: 'Průměrná dostupnost', hint: 'Aktivní pracovníci', icon: <Check size={17} />, value: ready && active.length > 0 ? `${number(average)} %` : '—',
          graphic: ready && active.length > 0 && <OverviewMeter percent={average} label="Průměrná dostupnost" /> },
        { label: 'Absence', hint: 'Pracovníci s PN nebo dovolenou', icon: <CalendarOff size={17} />, value: ready ? number(absent.length) : '—',
          foot: !ready || group.length === 0 ? undefined : absent.length > 0 ? { tone: 'warn', label: 'Zapsáno', text: t('{0} dní', number(absent.reduce((sum, person) => sum + absence(person), 0))) } : { tone: 'good', label: 'Bez absence' } },
      ]} /></div>
      {!ready ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám personál…')}</p></div>
        : <div className={styles.table}><FinanceTable title={label} note="Dostupnost je podíl pracovní kapacity · PN a dovolená ve dnech." colSpan={7}
          isEmpty={visible.length === 0} emptyText={group.length === 0 ? 'V této kategorii zatím nikdo není.' : 'Hledání neodpovídá žádný pracovník.'}
          head={<><th scope="col" className={tableStyles.identity}>{tr('Jméno')}</th><th scope="col" className={styles.center}>{tr('Úroveň')}</th><th scope="col" className={rateStyles.text}>{tr('Dostupnost')}</th><th scope="col" className={rateStyles.text}>{tr('Absence')}</th><th scope="col" className={rateStyles.text}>{tr('Označení')}</th><th scope="col" className={styles.center}>{tr('Aktivní')}</th><th scope="col" className={styles.center}>{tr('Úprava')}</th></>}
          foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><td className={styles.center}>{t('{0} osob', number(visible.length))}</td><td className={rateStyles.text}>{visible.some(person => person.is_active) ? `Ø ${number(Math.round(visible.filter(person => person.is_active).reduce((sum, person) => sum + availability(person), 0) / visible.filter(person => person.is_active).length))} %` : '—'}</td><td className={rateStyles.text}>{t('{0} dní', number(visible.reduce((sum, person) => sum + absence(person), 0)))}</td><td /><td className={styles.center}>{number(visible.filter(person => person.is_active).length)}</td><td /></>}>
          {visible.map(person => <tr key={person.id} data-off={!person.is_active || undefined}>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{person.name}<small>{tr(roleName(person.role))}</small></span></th>
            <td className={styles.center}>{skillLabel(person.skill_level) ? tr(skillLabel(person.skill_level)!) : <span className={tableStyles.empty}>—</span>}</td>
            <td className={rateStyles.text}><span className={styles.meterCell}><OverviewMeter percent={availability(person)} label="Dostupnost" /><b>{number(availability(person))} %</b></span></td>
            <td className={rateStyles.text}>{absence(person) > 0 ? <span className={rateStyles.missing}>{t('PN {0} · D {1}', number(person.sick_leave_days ?? 0), number(person.vacation_days ?? 0))}</span> : <span className={tableStyles.empty}>{tr('Bez absence')}</span>}</td>
            <td className={rateStyles.text}><span className={styles.flags}>{person.is_recommended && <span><Star size={12} aria-hidden="true" />{tr('Doporučený')}</span>}{person.is_external && <span><MapPin size={12} aria-hidden="true" />{tr('Externí')}</span>}{!person.is_recommended && !person.is_external && <span className={tableStyles.empty}>—</span>}</span></td>
            <td className={styles.center}><Switch checked={person.is_active} label={t('{0}: {1}', person.name, tr('Aktivní'))} onChange={() => onToggle(person)} /></td>
            <td className={styles.center}><span className={[rateStyles.buttons, styles.icons].join(' ')}><button type="button" aria-label={t('Upravit {0}', person.name)} title={tr('Upravit pracovníka')} onClick={() => onSelect(person.id)}><Pencil size={13} aria-hidden="true" /></button></span></td>
          </tr>)}
        </FinanceTable></div>}
    </SettingsBody>
    {selected && <StaffDialog key={selected.id} person={selected} saving={saving} onClose={() => onSelect(null)} onSave={onSave} onDelete={() => onDelete(selected.id)} />}
    {adding && <SettingsDialog crumb="Personál" title={tr(category === 'doctors' ? 'Nový anesteziologický lékař' : 'Nová sálová sestra')} busy={saving} onClose={() => { onAdding(false); onNewName(''); }} onSubmit={() => { if (!saving && newName.trim()) onAdd(); }} footer={<>
      <button type="button" className={styles.dialogSecondary} disabled={saving} onClick={() => { onAdding(false); onNewName(''); }}>{tr('Zrušit')}</button>
      <button type="submit" className={styles.dialogPrimary} disabled={saving || !newName.trim()}>{saving ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}{tr('Přidat')}</button>
    </>}>
      <label className={styles.formField}><span>{tr('Jméno')}</span><input autoFocus value={newName} placeholder={tr('Zadejte jméno...')} onChange={event => onNewName(event.target.value)} /></label>
      <p className={styles.lead}>{tr('Úroveň, dostupnost a další údaje doplníte v detailu pracovníka.')}</p>
    </SettingsDialog>}
  </SettingsShell>;
}
