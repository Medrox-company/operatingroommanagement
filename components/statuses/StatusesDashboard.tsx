'use client';
import React, { useEffect, useState } from 'react';
import { Activity, BarChart3, Check, CircleCheck, CircleOff, Gauge, LayoutGrid, Loader2, Pencil, Radio, Save, Search, SlidersHorizontal, Timer, Undo2, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import type { WorkflowStatus } from '../../contexts/WorkflowStatusesContext';
import { DEFAULT_THRESHOLDS, type OperationalThresholds } from '../../hooks/useOperationalThresholds';
import { THRESHOLD_FIELDS, useThresholdSettings } from '../../hooks/useThresholdSettings';
import LiveClock from '../LiveClock';
import ModulePageHeading from '../ModulePageHeading';
import { FinanceTable, financeDuration, number } from '../statistics/FinanceDashboard';
import { AstraToneSwitch, useAstraTone } from '../statistics/AstraAppearance';
import { OverviewMeasures, OverviewRoomBars, OverviewRoomTicks } from '../statistics/OverviewDayMetrics';
import controls from '../alerts/alerts-dashboard.module.css';
import financeStyles from '../statistics/finance-dashboard.module.css';
import rateStyles from '../statistics/finance-rates.module.css';
import overviewStyles from '../statistics/overview-calendar.module.css';
import tableStyles from '../statistics/room-metrics-table.module.css';
import dialogStyles from '../statistics/statistics-export-dialog.module.css';
import '../statistics/statistics-toolbar.css';
import '../statistics/statistics-astra.css';
import '../statistics/statistics-astra-dark.css';
import styles from './statuses-dashboard.module.css';

export type StatusFilter = 'all' | 'active' | 'inactive' | 'special';
export interface StatusDraft {
  id: string;
  name: string;
  description: string;
  accent_color: string;
  default_duration_minutes: number;
  include_in_statistics: boolean;
  is_active: boolean;
}

const SECTIONS = [
  { id: 'statuses', label: 'Statusy', icon: Activity },
  { id: 'thresholds', label: 'Provozní prahy', icon: SlidersHorizontal },
] as const;
const FILTERS = [
  { id: 'all', label: 'Všechny', title: 'Všechny statusy', icon: LayoutGrid },
  { id: 'active', label: 'Aktivní', title: 'Aktivní statusy', icon: CircleCheck },
  { id: 'inactive', label: 'Neaktivní', title: 'Neaktivní statusy', icon: CircleOff },
  { id: 'special', label: 'Speciální', title: 'Speciální statusy', icon: Radio },
] as const;
const SPECIAL_TYPES: Record<string, string> = { pause: 'Pauza', hygiene: 'Hygiena', patient_called: 'Volání pacienta', patient_arrived_tract: 'Příjezd pacienta' };
const specialType = (status: WorkflowStatus) => SPECIAL_TYPES[status.special_type ?? ''] ?? 'Ruční aktivace';
const minutes = (status: WorkflowStatus) => status.default_duration_minutes || 0;
const order = (status: WorkflowStatus) => status.is_special ? 'S' : String((status.sort_order ?? 0) + 1).padStart(2, '0');
const names = (items: WorkflowStatus[]) => items.map(item => tr(item.name)).join(', ');
const unit = <span className={tableStyles.unit}> min</span>;
const empty = <span className={tableStyles.empty}>—</span>;

function Switch({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return <label className={[controls.sound, styles.switch].join(' ')}><input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} /><i aria-hidden="true" /></label>;
}

/** Úprava statusu v okně sdíleném se Statistikami. */
function StatusDialog({ status, draft, saving, onDraft, onSave, onClose }: {
  status: WorkflowStatus | null; draft: StatusDraft; saving: boolean; onDraft: (draft: StatusDraft) => void; onSave: () => void; onClose: () => void;
}) {
  // Neúplný kód barvy by rozbil barvy sálů; dřív uloženou hodnotu ale uložení neblokuje.
  const colorOk = draft.accent_color === status?.accent_color || /^#[0-9a-f]{6}$/i.test(draft.accent_color);
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className={['timeline-popup-overlay', dialogStyles.overlay].join(' ')} />
    <Dialog.Content className={['timeline-popup-panel', 'statistics-module', dialogStyles.dialog, styles.dialog].join(' ')} aria-describedby={undefined}>
      <header className={['app-dialog-header', dialogStyles.head].join(' ')}>
        <div className={dialogStyles.heading}>
          <p className={dialogStyles.crumb}>{tr('Statusy')} <span aria-hidden="true">›</span> {tr(status?.is_special ? 'Speciální status' : 'Workflow status')}</p>
          <Dialog.Title className={dialogStyles.title}><i className={styles.swatch} style={{ background: draft.accent_color }} aria-hidden="true" />{tr(draft.name)}</Dialog.Title>
        </div>
        <button type="button" className={['app-dialog-close', dialogStyles.close].join(' ')} onClick={onClose} aria-label={tr('Zavřít')}><X size={18} aria-hidden="true" /></button>
      </header>
      <form className={styles.form} onSubmit={event => { event.preventDefault(); if (!saving && draft.name.trim() && colorOk) onSave(); }}>
        <div className={styles.fields}>
          <label><span>{tr('Název')}</span><input type="text" value={draft.name} onChange={event => onDraft({ ...draft, name: event.target.value })} /></label>
          <div><span>{tr('Barva')}</span><div className={styles.color}>
            <input type="color" aria-label={tr('Barva statusu')} value={draft.accent_color} onChange={event => onDraft({ ...draft, accent_color: event.target.value })} />
            <input type="text" aria-label={tr('Kód barvy')} aria-invalid={!colorOk} value={draft.accent_color} onChange={event => onDraft({ ...draft, accent_color: event.target.value.trim() })} />
          </div>{!colorOk && <small role="alert">{tr('Zadejte barvu ve tvaru #RRGGBB.')}</small>}</div>
          {!status?.is_special && <>
            <label><span>{tr('Výchozí trvání (min)')}</span><input type="number" min="0" value={draft.default_duration_minutes} onChange={event => onDraft({ ...draft, default_duration_minutes: parseInt(event.target.value, 10) || 0 })} /></label>
            <label><span>{tr('Popis')}</span><input type="text" value={draft.description} placeholder={tr('Volitelný popis…')} onChange={event => onDraft({ ...draft, description: event.target.value })} /></label>
          </>}
        </div>
        <div className={styles.options}>
          {([['is_active', 'Aktivní status', 'Dostupný v operačním workflow'], ['include_in_statistics', 'Započítat do statistik', 'Zahrnout do analytických přehledů']] as const).map(([key, label, hint]) =>
            <label key={key}><span><b>{tr(label)}</b><small>{tr(hint)}</small></span><input type="checkbox" role="switch" checked={draft[key]} onChange={event => onDraft({ ...draft, [key]: event.target.checked })} /><i aria-hidden="true" /></label>)}
        </div>
        <footer className={['app-dialog-footer', dialogStyles.foot].join(' ')}><p>{tr('Změna se projeví hned na všech sálech.')}</p>
          <button type="button" className={dialogStyles.secondary} onClick={onClose}>{tr('Zrušit')}</button>
          <button type="submit" className={dialogStyles.primary} disabled={saving || !draft.name.trim() || !colorOk}><Save size={15} aria-hidden="true" />{tr('Uložit status')}</button></footer>
      </form>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}

/** Správa statusů na počítači ve vzhledu Statistik: statusy v tabulce, provozní prahy jako druhá sekce. */
export function StatusesDashboard({ statuses, visible, loading, saving, error, loadError, filter, onFilter, search, onSearch, onReload, onToggleActive, onToggleStatistics, onEdit, draft, onDraft, onSaveDraft, onCancelDraft }: {
  statuses: WorkflowStatus[];
  /** Statusy po hledání a filtru. */
  visible: WorkflowStatus[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  loadError: boolean;
  filter: StatusFilter;
  onFilter: (value: StatusFilter) => void;
  search: string;
  onSearch: (value: string) => void;
  onReload: () => void;
  onToggleActive: (status: WorkflowStatus) => void;
  onToggleStatistics: (status: WorkflowStatus) => void;
  onEdit: (status: WorkflowStatus) => void;
  draft: StatusDraft | null;
  onDraft: (draft: StatusDraft) => void;
  onSaveDraft: () => void;
  onCancelDraft: () => void;
}) {
  useAppLanguage();
  const { tone, switchTone } = useAstraTone();
  const [section, setSection] = useState<'statuses' | 'thresholds'>('statuses');
  const thresholds = useThresholdSettings();
  const [typed, setTyped] = useState<Partial<Record<keyof OperationalThresholds, string>>>({});
  useEffect(() => { setTyped({}); }, [thresholds.saved]);

  const ready = !loading && !loadError;
  const active = statuses.filter(status => status.is_active);
  const inactive = statuses.filter(status => !status.is_active);
  const counted = statuses.filter(status => status.include_in_statistics);
  const ignored = statuses.filter(status => !status.include_in_statistics);
  const special = statuses.filter(status => status.is_special);
  const counts: Record<StatusFilter, number> = { all: statuses.length, active: active.length, inactive: inactive.length, special: special.length };
  const flow = active.filter(status => !status.is_special);
  const cycle = flow.reduce((sum, status) => sum + minutes(status), 0);
  // Součet v patičce tabulky: jen aktivní fáze, stejně jako karta délky cyklu.
  const shownCycle = visible.filter(status => status.is_active && !status.is_special).reduce((sum, status) => sum + minutes(status), 0);
  const longest = [...flow].sort((a, b) => minutes(b) - minutes(a))[0];
  const untimed = flow.filter(status => minutes(status) === 0);
  const notes: { tone: 'good' | 'warn' | 'info'; title: string; text: string }[] = [
    inactive.length > 0 ? { tone: 'warn', title: 'Neaktivní statusy', text: names(inactive) } : { tone: 'good', title: 'Aktivní statusy', text: 'Všechny statusy jsou aktivní.' },
    ...(ignored.length > 0 ? [{ tone: 'info' as const, title: 'Mimo statistiky', text: names(ignored) }] : []),
    ...(untimed.length > 0 ? [{ tone: 'info' as const, title: 'Bez výchozího trvání', text: names(untimed) }] : []),
    { tone: 'info', title: 'Kde se statusy používají', text: 'Názvy a barvy platí na sálech, časové ose i ve statistikách.' },
  ];

  const value = (key: keyof OperationalThresholds) => Number(typed[key] ?? thresholds.saved[key]);
  const valid = (key: keyof OperationalThresholds) => { const current = value(key); return typed[key] !== '' && Number.isInteger(current) && current >= 1 && current <= 240; };
  const locked = thresholds.loading || !thresholds.loadSucceeded || thresholds.state === 'saving';
  const dirty = THRESHOLD_FIELDS.some(({ key }) => typed[key] !== undefined && (!valid(key) || value(key) !== thresholds.saved[key]));
  const allValid = THRESHOLD_FIELDS.every(({ key }) => valid(key));
  const changed = THRESHOLD_FIELDS.filter(({ key }) => thresholds.saved[key] !== DEFAULT_THRESHOLDS[key]);
  const thresholdState = thresholds.loading ? 'Načítám nastavení…' : thresholds.state === 'saving' ? 'Ukládám nastavení…' : dirty ? 'Neuložené změny' : thresholds.state === 'saved' ? 'Nastavení uloženo' : 'Vše je aktuální';
  const saveThresholds = () => { if (!locked && dirty && allValid) void thresholds.save(Object.fromEntries(THRESHOLD_FIELDS.map(({ key }) => [key, value(key)])) as unknown as OperationalThresholds); };
  const moveTab = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? 1 - index : event.key === 'Home' ? 0 : event.key === 'End' ? 1 : null;
    if (next === null) return;
    event.preventDefault();
    setSection(SECTIONS[next].id);
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  };

  return <div className={controls.host}>
    <div className={['statistics-module statistics-desktop w-full', tone === 'dark' ? controls.dark : ''].join(' ')} data-stats-design="astra" data-astra-tone={tone}>
      <header className="statistics-page-header">
        <ModulePageHeading showClock={false} icon={Activity} kicker={tr('OPERATINGROOM CONTROL')} title={tr('SPRÁVA')} mutedTitle={tr('STATUSŮ')} />
        <div className="astra-header-nav">
          <nav className="stats-section-nav" aria-label={tr('Sekce správy statusů')}>
            <div className="stats-section-tabs" role="tablist" aria-label={tr('Sekce správy statusů')}>
              {SECTIONS.map(({ id, label, icon: Icon }, index) => <button key={id} id={`statuses-tab-${id}`} type="button" role="tab" aria-controls="statuses-panel" aria-selected={id === section} tabIndex={id === section ? 0 : -1}
                onClick={() => setSection(id)} onKeyDown={event => moveTab(event, index)}><Icon aria-hidden="true" strokeWidth={1.7} /><span>{tr(label)}</span></button>)}
            </div>
          </nav>
          <AstraToneSwitch tone={tone} onSwitch={switchTone} />
        </div>
        <LiveClock />
      </header>

      <div className="statistics-tabs stats-commandbar">
        <div className="stats-commandbar-filters">
          <div className="stats-day-title">
            <p>{tr('Správa statusů')} <span aria-hidden="true">/</span> <b>{tr(section === 'statuses' ? 'Statusy' : 'Provozní prahy')}</b></p>
            <h2>{tr(section === 'statuses' ? FILTERS.find(item => item.id === filter)!.title : 'Prahy upozornění')}</h2>
          </div>
          {section === 'statuses' && <>
            <div role="group" aria-label={tr('Filtrovat statusy')}>
              {FILTERS.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => onFilter(id)}><Icon size={16} aria-hidden="true" />{tr(label)}<span aria-hidden="true">{ready ? counts[id] : '—'}</span></button>)}
            </div>
            <label className={controls.search}><Search size={15} aria-hidden="true" /><input type="search" aria-label={tr('Hledat ve statusech')} placeholder={tr('Hledat status')} value={search} onChange={event => onSearch(event.target.value)} /></label>
          </>}
        </div>
        {section === 'thresholds' && <div className={controls.save}>
          <p aria-live="polite" data-dirty={dirty || undefined}>{thresholds.loading || thresholds.state === 'saving' ? <Loader2 size={14} className={controls.spin} aria-hidden="true" /> : dirty ? <i aria-hidden="true" /> : thresholds.loadSucceeded && <Check size={14} aria-hidden="true" />}{!thresholds.loading && !thresholds.loadSucceeded ? null : tr(thresholdState)}</p>
          {dirty && <button type="button" className={controls.secondary} disabled={locked} onClick={() => setTyped({})}><Undo2 size={14} aria-hidden="true" />{tr('Vrátit změny')}</button>}
          <button type="button" className={controls.primary} disabled={locked || !dirty || !allValid} onClick={saveThresholds}><Save size={15} aria-hidden="true" />{tr('Uložit prahy')}</button>
        </div>}
      </div>

      <div id="statuses-panel" role="tabpanel" aria-labelledby={`statuses-tab-${section}`} tabIndex={0} className="stats-tab-panel min-w-0">
        <div className={overviewStyles.overview}>
          <div className={overviewStyles.dayLayout}>
            {section === 'statuses' ? <>
              <section className={overviewStyles.dayPanel} aria-label={tr('Správa statusů')}>
                <div className={overviewStyles.tableCard}>
                  <div className={overviewStyles.dayHeader}>
                    <OverviewMeasures inline items={[
                      { label: 'Aktivní statusy', hint: 'Plný dílek je aktivní status', icon: <CircleCheck size={17} />, value: ready ? `${active.length} / ${statuses.length}` : '—',
                        graphic: ready && statuses.length > 0 && <OverviewRoomTicks label="Aktivní statusy" on="aktivní" off="neaktivní" rooms={statuses.map(status => ({ id: status.id, name: tr(status.name), active: status.is_active }))} />,
                        foot: !ready || statuses.length === 0 ? undefined : inactive.length > 0 ? { tone: 'warn', label: 'Neaktivní', text: names(inactive) } : { tone: 'good', label: 'Všechny aktivní' } },
                      { label: 'Výchozí délka cyklu', hint: 'Součet aktivních fází', icon: <Timer size={17} />, value: ready && cycle > 0 ? financeDuration(cycle) : '—',
                        graphic: ready && cycle > 0 && <OverviewRoomBars label="Výchozí trvání po fázích" format={count => `${number(count)} min`} rooms={flow.map(status => ({ id: status.id, name: tr(status.name), count: minutes(status) }))} />,
                        foot: !ready ? undefined : cycle > 0 ? { tone: 'info', label: 'Nejdelší fáze', text: `${tr(longest.name)} · ${number(minutes(longest))} min` } : { tone: 'warn', label: 'Bez výchozího trvání' } },
                      { label: 'Ve statistikách', hint: 'Plný dílek se započítává', icon: <BarChart3 size={17} />, value: ready ? `${counted.length} / ${statuses.length}` : '—',
                        graphic: ready && statuses.length > 0 && <OverviewRoomTicks label="Ve statistikách" on="ve statistikách" off="mimo statistiky" rooms={statuses.map(status => ({ id: status.id, name: tr(status.name), active: status.include_in_statistics }))} />,
                        foot: !ready || statuses.length === 0 ? undefined : ignored.length > 0 ? { tone: 'info', label: 'Mimo statistiky', text: names(ignored) } : { tone: 'good', label: 'Všechny započítané' } },
                    ]} />
                  </div>

                  {(error || loadError) && <div className={financeStyles.status}><p role="alert">{tr(error ?? 'Statusy se nepodařilo načíst.')}</p>{loadError && <button type="button" onClick={onReload}>{tr('Zkusit znovu')}</button>}</div>}
                  {loading ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám workflow statusy…')}</p></div>
                    : !loadError && <div className={styles.table}><FinanceTable title="Workflow statusů" colSpan={7} note="Pořadí určuje průběh výkonu · přepínače se ukládají hned · výběrem statusu otevřete úpravu."
                      isEmpty={visible.length === 0} emptyText={statuses.length === 0 ? 'Zatím nejsou dostupné žádné workflow statusy' : 'Filtru neodpovídá žádný status'}
                      head={<><th scope="col" className={styles.center}>{tr('Pořadí')}</th><th scope="col" className={tableStyles.identity}>{tr('Status')}</th><th scope="col" className={rateStyles.text}>{tr('Typ')}</th>
                        <th scope="col" className={tableStyles.numeric}>{tr('Výchozí trvání')}</th><th scope="col" className={styles.center}>{tr('Aktivní')}</th><th scope="col" className={styles.center}>{tr('Ve statistikách')}</th><th scope="col" className={styles.action}>{tr('Úprava')}</th></>}
                      foot={<><td /><th scope="row" className={[tableStyles.identity, styles.total].join(' ')}>{tr('Celkem')}</th><td className={rateStyles.text}>{t('{0} statusů', number(visible.length))}</td>
                        <td className={tableStyles.numeric}>{shownCycle > 0 ? <>{number(shownCycle)}{unit}</> : empty}</td>
                        <td className={styles.center}>{number(visible.filter(status => status.is_active).length)}</td><td className={styles.center}>{number(visible.filter(status => status.include_in_statistics).length)}</td><td /></>}>
                      {visible.map(status => <tr key={status.id} data-off={!status.is_active || undefined}>
                        <td className={styles.center}><span className={styles.order}><i style={{ background: status.accent_color }} aria-hidden="true" />{order(status)}</span></td>
                        <th scope="row" className={tableStyles.identity}><button type="button" className={financeStyles.room} aria-label={t('Upravit {0}', tr(status.name))} onClick={() => onEdit(status)}>{tr(status.name)}{status.description && <small>{tr(status.description)}</small>}</button></th>
                        <td className={rateStyles.text}>{tr(status.is_special ? 'Speciální' : 'Workflow')}{status.is_special && <small>{tr(specialType(status))}</small>}</td>
                        <td className={tableStyles.numeric}>{status.is_special ? <span className={tableStyles.empty}>{tr('tlačítkem')}</span> : minutes(status) > 0 ? <><b>{number(minutes(status))}</b>{unit}</> : empty}</td>
                        <td className={styles.center}><Switch checked={status.is_active} disabled={saving} label={t('{0}: {1}', tr(status.name), tr('Aktivní'))} onChange={() => onToggleActive(status)} /></td>
                        <td className={styles.center}><Switch checked={status.include_in_statistics} disabled={saving} label={t('{0}: {1}', tr(status.name), tr('Ve statistikách'))} onChange={() => onToggleStatistics(status)} /></td>
                        <td className={styles.action}><span className={rateStyles.buttons}><button type="button" disabled={saving} aria-label={t('Upravit {0}', tr(status.name))} onClick={() => onEdit(status)}><Pencil size={13} aria-hidden="true" />{tr('Upravit')}</button></span></td>
                      </tr>)}
                    </FinanceTable></div>}
                </div>
              </section>
              <div className={overviewStyles.daySidebar} role="complementary" aria-label={tr('Průběh workflow')}>
                <section className={controls.card} aria-label={tr('Průběh workflow')}>
                  <header><span className={controls.tile} aria-hidden="true"><Activity size={17} /></span><div><h3>{tr('Průběh workflow')}</h3><p>{tr('Aktivní fáze v pořadí výkonu')}</p></div></header>
                  {ready && (flow.length > 0 ? <ol className={styles.flow}>{flow.map(status => <li key={status.id}><i style={{ background: status.accent_color }} aria-hidden="true" /><span>{tr(status.name)}</span>{minutes(status) > 0 && <b>{number(minutes(status))} min</b>}</li>)}</ol>
                    : <p className={controls.hint}>{tr('Žádná fáze workflow není aktivní.')}</p>)}
                </section>
                {ready && statuses.length > 0 && <section className={overviewStyles.insights}>
                  <h3>{tr('Souhrn nastavení')}</h3>
                  <ul>{notes.map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)}</ul>
                </section>}
              </div>
            </> : <>
              <section className={overviewStyles.dayPanel} aria-label={tr('Provozní prahy')}>
                <div className={overviewStyles.tableCard}>
                  <div className={overviewStyles.dayHeader}>
                    <OverviewMeasures inline className={styles.four} items={THRESHOLD_FIELDS.map(({ key, label }) => ({
                      label, value: thresholds.loadSucceeded ? `${thresholds.saved[key]} min` : '—',
                      foot: !thresholds.loadSucceeded ? undefined : thresholds.saved[key] === DEFAULT_THRESHOLDS[key] ? { tone: 'info' as const, label: 'Výchozí hodnota' }
                        : { tone: 'good' as const, label: 'Upraveno', text: t('výchozí {0} min', DEFAULT_THRESHOLDS[key]) },
                    }))} />
                  </div>
                  {thresholds.message && <div className={financeStyles.status}><p role="alert">{tr(thresholds.message)}</p></div>}
                  <div className={styles.table}><FinanceTable title="Provozní prahy upozornění" note="Kdy má systém upozornit, že něco trvá jinak, než je na tomto pracovišti obvyklé." colSpan={4} isEmpty={false} emptyText=""
                    head={<><th scope="col" className={tableStyles.identity}>{tr('Práh')}</th><th scope="col" className={rateStyles.text}>{tr('Kdy se použije')}</th><th scope="col" className={tableStyles.numeric}>{tr('Výchozí')}</th><th scope="col" className={tableStyles.numeric}>{tr('Hodnota')}</th></>}>
                    {THRESHOLD_FIELDS.map(({ key, label, hint }) => <tr key={key} className={typed[key] !== undefined && value(key) !== thresholds.saved[key] ? rateStyles.editing : undefined}>
                      <th scope="row" className={tableStyles.identity}>{tr(label)}</th>
                      <td className={[rateStyles.text, styles.hint].join(' ')}>{tr(hint)}</td>
                      <td className={tableStyles.numeric}>{DEFAULT_THRESHOLDS[key]}{unit}</td>
                      <td className={[tableStyles.numeric, styles.value].join(' ')}><span className={rateStyles.field}><input type="text" inputMode="numeric" aria-label={t('{0} v minutách', tr(label))} aria-invalid={!valid(key)} disabled={locked}
                        value={thresholds.loadSucceeded ? typed[key] ?? String(thresholds.saved[key]) : ''} placeholder="—" onFocus={event => event.target.select()}
                        onChange={event => setTyped({ ...typed, [key]: event.target.value.trim() })}
                        onKeyDown={event => { if (event.key === 'Enter') saveThresholds(); }} />{unit}</span>
                        {!valid(key) && <small role="alert">{tr('Celé číslo 1–240')}</small>}</td>
                    </tr>)}
                  </FinanceTable></div>
                </div>
              </section>
              <div className={overviewStyles.daySidebar} role="complementary" aria-label={tr('Souhrn prahů')}>
                <section className={overviewStyles.insights}>
                  <h3>{tr('Souhrn prahů')}</h3>
                  <ul>
                    {thresholds.loadSucceeded && <li data-tone={thresholds.configured ? 'good' : 'warn'}><div><strong>{tr('Zdroj hodnot')}</strong><p>{thresholds.configured ? tr('Nastavení nemocnice v databázi.')
                      : <>{tr('Prahy zatím nejsou v databázi — aplikace jede na výchozích hodnotách. Uložení bude fungovat po spuštění skriptu ')}<code>scripts/add-operational-thresholds.sql</code>.</>}</p></div></li>}
                    {thresholds.loadSucceeded && <li data-tone="info"><div><strong>{tr('Upravené prahy')}</strong><p>{changed.length > 0 ? changed.map(item => tr(item.label)).join(', ') : tr('Všechny prahy mají výchozí hodnotu.')}</p></div></li>}
                    <li data-tone="info"><div><strong>{tr('Platný rozsah')}</strong><p>{tr('Celé minuty od 1 do 240.')}</p></div></li>
                  </ul>
                </section>
              </div>
            </>}
          </div>
        </div>
      </div>
      {draft && <StatusDialog status={statuses.find(item => item.id === draft.id) ?? null} draft={draft} saving={saving} onDraft={onDraft} onSave={onSaveDraft} onClose={onCancelDraft} />}
    </div>
  </div>;
}
