'use client';
import React from 'react';
import { CalendarDays, Check, CircleCheck, CircleOff, LayoutGrid, Layers3, Loader2, Pencil, Plus, RotateCcw, Stethoscope, Trash2 } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale } from '../../../lib/i18n/language';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewRoomBars, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { FilterGroup, SearchField, SettingsBar, SettingsBody, SettingsDialog, SettingsShell, SideCard, SideNotes, Switch } from './SettingsShell';
import styles from './settings-desktop.module.css';

export interface Specialty { id: string; name: string; short_code: string; description: string | null; accent_color: string | null; is_active: boolean; sort_order: number; allocation_count: number }
export interface SpecialtyEditor { id: string | null; name: string; shortCode: string; description: string; accentColor: string; isActive: boolean; sortOrder: number }
type Filter = 'all' | 'active' | 'inactive';
const TITLES: Record<Filter, string> = { all: 'Katalog oborů', active: 'Aktivní obory', inactive: 'Neaktivní obory' };

/** Operační obory na počítači ve vzhledu Statistik; data, ukládání i potvrzení drží DepartmentsManager. */
export function SpecialtiesDashboard({ departments, visible, loading, saving, error, isAdmin, filter, onFilter, query, onQuery, presets, editor, onEditor, onCreate, onEdit, onSave, onToggle, onDelete, onReload }: {
  departments: Specialty[];
  visible: Specialty[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  isAdmin: boolean;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  query: string;
  onQuery: (query: string) => void;
  presets: string[];
  editor: SpecialtyEditor | null;
  onEditor: (editor: SpecialtyEditor | null) => void;
  onCreate: () => void;
  onEdit: (department: Specialty) => void;
  onSave: () => void;
  onToggle: (department: Specialty) => void;
  onDelete: (department: Specialty) => void;
  onReload: () => void;
}) {
  useAppLanguage();
  const ready = !loading || departments.length > 0;
  const active = departments.filter(item => item.is_active);
  const used = departments.filter(item => item.allocation_count > 0);
  const inactive = departments.filter(item => !item.is_active);
  const allocations = departments.reduce((sum, item) => sum + item.allocation_count, 0);
  const color = (item: Specialty) => item.accent_color ?? presets[0];
  const share = (count: number) => ready ? `${number(count)} / ${number(departments.length)}` : '—';
  const set = (patch: Partial<SpecialtyEditor>) => editor && onEditor({ ...editor, ...patch });
  const canSave = Boolean(editor) && !saving && (editor?.name.trim().length ?? 0) >= 2 && (editor?.shortCode.trim().length ?? 0) >= 2;
  return <SettingsShell kicker="SYSTEM CONFIGURATION" icon={Stethoscope} title="OPERAČNÍ" mutedTitle="OBORY" sections={[]} section="" onSection={() => {}} label="Operační obory">
    <SettingsBar crumb="Operační obory" title={TITLES[filter]} filters={<>
      <FilterGroup<Filter> label="Filtrovat obory" value={filter} onChange={onFilter} options={[
        { id: 'all', label: 'Všechny', icon: LayoutGrid, count: ready ? departments.length : null },
        { id: 'active', label: 'Aktivní', icon: CircleCheck, count: ready ? active.length : null },
        { id: 'inactive', label: 'Neaktivní', icon: CircleOff, count: ready ? inactive.length : null },
      ]} />
      <SearchField label="Hledat operační obor" placeholder="Hledat obor" value={query} onChange={onQuery} />
    </>} actions={isAdmin ? <button type="button" className={controls.primary} onClick={onCreate}><Plus size={15} aria-hidden="true" />{tr('Přidat obor')}</button> : <p>{tr('Pouze pro čtení')}</p>} />
    <SettingsBody section="" label="Operační obory" sideLabel="Souhrn oborů" side={<>
      <SideCard icon={Layers3} title="Katalog oborů" text="Zdroj pro rozpis sálů">
        <dl>
          <div><dt>{tr('Celkem oborů')}</dt><dd>{ready ? number(departments.length) : '—'}</dd></div>
          <div><dt>{tr('Aktivní')}</dt><dd>{ready ? number(active.length) : '—'}</dd></div>
          <div><dt>{tr('V rozpisu')}</dt><dd>{ready ? number(used.length) : '—'}</dd></div>
          <div><dt>{tr('Přiřazení v rozpisu')}</dt><dd>{ready ? number(allocations) : '—'}</dd></div>
        </dl>
      </SideCard>
      <SideNotes title="Souhrn oborů" items={[
        ...(ready && inactive.length > 0 ? [{ tone: 'warn' as const, title: 'Neaktivní obory', text: inactive.map(item => item.name).join(', ') }] : []),
        ...(ready && departments.length > 0 && inactive.length === 0 ? [{ tone: 'good' as const, title: 'Obory', text: 'Všechny obory jsou aktivní.' }] : []),
        { tone: 'info', title: 'Mazání oboru', text: 'Smazat lze jen obor, který nebyl použit v rozpisu. Používaný obor lze deaktivovat; historická přiřazení zůstanou.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline items={[
        { label: 'Aktivní obory', hint: 'Plný dílek je aktivní obor', icon: <CircleCheck size={17} />, value: share(active.length),
          graphic: ready && departments.length > 0 && <OverviewRoomTicks label="Aktivní obory" on="aktivní" off="neaktivní" rooms={departments.map(item => ({ id: item.id, name: item.name, active: item.is_active }))} />,
          foot: !ready ? undefined : inactive.length > 0 ? { tone: 'warn', label: 'Neaktivní', text: number(inactive.length) } : { tone: 'good', label: 'Vše aktivní' } },
        { label: 'Obory v rozpisu', hint: 'Mají alespoň jedno přiřazení', icon: <CalendarDays size={17} />, value: share(used.length),
          graphic: ready && departments.length > 0 && <OverviewRoomTicks label="Obory v rozpisu" on="v rozpisu" off="nepoužitý" rooms={departments.map(item => ({ id: item.id, name: item.name, active: item.allocation_count > 0 }))} /> },
        { label: 'Přiřazení v rozpisu', hint: 'Bloky rozpisu podle oboru', icon: <Layers3 size={17} />, value: ready ? number(allocations) : '—',
          graphic: ready && allocations > 0 && <OverviewRoomBars label="Přiřazení v rozpisu" rooms={departments.map(item => ({ id: item.id, name: item.short_code, count: item.allocation_count }))} /> },
      ]} /></div>
      {error && <div className={financeStyles.status}><p role="alert">{tr(error)}</p><button type="button" onClick={onReload}>{tr('Zkusit znovu')}</button></div>}
      {!ready ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám operační obory…')}</p></div>
        : <div className={styles.table}><FinanceTable title="Operační obory" note="Barva a zkratka oboru se zobrazují v rozpisu sálů." colSpan={isAdmin ? 6 : 5}
          isEmpty={visible.length === 0} emptyText={departments.length === 0 ? (isAdmin ? 'Zatím nejsou založené žádné operační obory. Přidejte první obor a přiřaďte jej v Rozpisu sálů.' : 'Zatím nejsou založené žádné operační obory.') : 'Žádný obor neodpovídá filtru.'}
          head={<><th scope="col" className={tableStyles.identity}>{tr('Obor')}</th><th scope="col" className={[rateStyles.text, styles.wide].join(' ')}>{tr('Popis')}</th><th scope="col" className={tableStyles.numeric}>{tr('Pořadí')}</th><th scope="col" className={tableStyles.numeric}>{tr('V rozpisu')}</th><th scope="col" className={styles.center}>{tr('Aktivní')}</th>
            {isAdmin && <th scope="col" className={styles.action}><span className={styles.actionHead}>{tr('Úprava')}<button type="button" className={styles.refresh} aria-label={tr('Obnovit obory')} title={tr('Obnovit')} disabled={loading} onClick={onReload}><RotateCcw size={13} aria-hidden="true" /></button></span></th>}</>}
          foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><td className={rateStyles.text}>{t('{0} oborů', number(visible.length))}</td><td /><td className={tableStyles.numeric}>{number(visible.reduce((sum, item) => sum + item.allocation_count, 0))}</td><td className={styles.center}>{number(visible.filter(item => item.is_active).length)}</td>{isAdmin && <td />}</>}>
          {visible.map(item => <tr key={item.id} data-off={!item.is_active || undefined}>
            <th scope="row" className={tableStyles.identity}><span className={styles.identityRow}><span className={styles.code} style={{ '--code': color(item) } as React.CSSProperties}>{item.short_code}</span><span className={styles.name}>{item.name}</span></span></th>
            <td className={[rateStyles.text, styles.wide, styles.wrap].join(' ')}>{item.description || <span className={tableStyles.empty}>—</span>}</td>
            <td className={tableStyles.numeric}>{number(item.sort_order + 1)}</td>
            <td className={tableStyles.numeric}>{number(item.allocation_count)}</td>
            <td className={styles.center}><Switch checked={item.is_active} disabled={!isAdmin || saving} label={t('{0}: {1}', item.name, tr('Aktivní'))} onChange={() => onToggle(item)} /></td>
            {isAdmin && <td className={styles.action}><span className={[rateStyles.buttons, styles.icons].join(' ')}>
              <button type="button" aria-label={t('Upravit {0}', item.name)} title={tr('Upravit')} onClick={() => onEdit(item)}><Pencil size={13} aria-hidden="true" /></button>
              <button type="button" aria-label={t('Smazat {0}', item.name)} title={tr(item.allocation_count > 0 ? 'Používaný obor lze pouze deaktivovat' : 'Smazat obor')} disabled={saving || item.allocation_count > 0} onClick={() => onDelete(item)}><Trash2 size={13} aria-hidden="true" /></button>
            </span></td>}
          </tr>)}
        </FinanceTable></div>}
    </SettingsBody>
    {editor && <SettingsDialog crumb="Operační obory" title={tr(editor.id ? 'Upravit operační obor' : 'Nový operační obor')} busy={saving} onClose={() => onEditor(null)} onSubmit={() => { if (canSave) onSave(); }} footer={<>
      <button type="button" className={styles.dialogSecondary} disabled={saving} onClick={() => onEditor(null)}>{tr('Zrušit')}</button>
      <button type="submit" className={styles.dialogPrimary} disabled={!canSave}>{saving ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}{tr(editor.id ? 'Uložit změny' : 'Vytvořit obor')}</button>
    </>}>
      <div className={styles.formGrid}>
        <label className={styles.formField}><span>{tr('Název oboru')}</span><input required minLength={2} maxLength={100} value={editor.name} placeholder={tr('Např. Traumatologie')} onChange={event => set({ name: event.target.value })} /></label>
        <label className={styles.formField}><span>{tr('Zkratka oboru')}</span><input required minLength={2} maxLength={10} value={editor.shortCode} placeholder={tr('TRA')} onChange={event => set({ shortCode: event.target.value.replace(/\./g, '').toLocaleUpperCase(getAppLocale()) })} /><small>{tr('2–10 znaků, bez teček')}</small></label>
        <label className={[styles.formField, styles.full].join(' ')}><span>{tr('Krátký popis')}</span><textarea maxLength={240} rows={3} value={editor.description} placeholder={tr('Volitelný popis pro administrátory')} onChange={event => set({ description: event.target.value })} /><small>{editor.description.length} / 240</small></label>
      </div>
      <fieldset className={styles.formField}><legend><span>{tr('Barva v rozpisu')}</span></legend><div className={styles.colors}>
        {presets.map(value => <button key={value} type="button" aria-pressed={editor.accentColor === value} aria-label={t('Vybrat barvu {0}', value)} style={{ background: value }} onClick={() => set({ accentColor: value })}>{editor.accentColor === value && <Check size={15} color="#0f2233" aria-hidden="true" />}</button>)}
        <label>{tr('Vlastní')}<input type="color" value={editor.accentColor} onChange={event => set({ accentColor: event.target.value.toUpperCase() })} /></label>
      </div></fieldset>
      <label className={styles.toggleRow}><span><b>{tr('Aktivní pro nové rozpisy')}</b><small>{tr('Deaktivace zachová všechna historická přiřazení.')}</small></span><input type="checkbox" checked={editor.isActive} onChange={event => set({ isActive: event.target.checked })} /></label>
    </SettingsDialog>}
  </SettingsShell>;
}
