'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Activity, Bell, BellOff, BellRing, Check, Clock3, DoorOpen, LayoutGrid, Loader2, Monitor, Plus, Save, ShieldCheck, SlidersHorizontal, Smartphone, Trash2, Undo2, X, type LucideIcon } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import LiveClock from '../LiveClock';
import ModulePageHeading from '../ModulePageHeading';
import { Cell, FinanceTable, number } from '../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewMeter, OverviewRoomTicks } from '../statistics/OverviewDayMetrics';
import { AstraToneSwitch, useAstraTone } from '../statistics/AstraAppearance';
import { FilterGroup, SearchField, SettingsBar, SettingsBody, SideCard, SideNotes, Switch, type SideNote } from '../settings/desktop/SettingsShell';
import financeStyles from '../statistics/finance-dashboard.module.css';
import overviewStyles from '../statistics/overview-calendar.module.css';
import tableStyles from '../statistics/room-metrics-table.module.css';
import '../statistics/statistics-toolbar.css';
import '../statistics/statistics-astra.css';
import '../statistics/statistics-astra-dark.css';
import '../statistics/statistics-glass.css';
import settingsStyles from '../settings/desktop/settings-desktop.module.css';
import styles from './alerts-dashboard.module.css';
import astra from './alerts-astra.module.css';

export interface AlertCategory {
  id: string;
  label: string;
  description: string;
  note?: string;
  /** Barva jen u fází; určuje ji nemocnice. */
  options: { id: string; label: string; color?: string }[];
}
export interface AlertRoom {
  id: string;
  name: string;
  department: string;
  available: boolean;
  followed: boolean;
  /** Vybrané události podle kategorie, včetně těch, které už v nastavení nemocnice nejsou. */
  selected: Record<string, string[]>;
}
export interface AlertDelivery {
  native: boolean;
  user: string;
  role: string;
  status: string;
  enabled: boolean;
  sound: boolean;
  note: string;
  /** Povolit lze až s vybranou událostí. */
  canToggle: boolean;
}

const ICONS: Record<string, LucideIcon> = { phases: Activity, operations: SlidersHorizontal, timing: Clock3, safety: ShieldCheck };
const percent = (part: number, whole: number) => whole > 0 ? Math.round(part / whole * 100) : null;

/** Upozornění na počítači ve vzhledu Statistik: hlavička s druhy upozornění, lišta s filtrem a hledáním,
    karty ukazatelů, tabulka sálů s mřížkou pro hromadné nastavení a pravý sloupec s vybraným sálem
    a doručováním. Ukládá se až tlačítkem; před načtením se místo čísel ukazuje „—“. */
export function AlertsDashboard({ rooms, allRooms, categories, ready, busy, saving, error, saved, dirty, search, onSearch, followedOnly, onFollowedOnly, activeRoomId, onActiveRoom, onSelect, onUnfollow, onSave, onRevert, onReload, delivery, tonePicker, onSound, onDelivery }: {
  /** Sály po hledání a filtru. */
  rooms: AlertRoom[];
  allRooms: AlertRoom[];
  categories: AlertCategory[];
  ready: boolean;
  busy: boolean;
  saving: boolean;
  error: string;
  saved: string;
  dirty: boolean;
  search: string;
  onSearch: (value: string) => void;
  followedOnly: boolean;
  onFollowedOnly: (value: boolean) => void;
  activeRoomId: string | null;
  onActiveRoom: (id: string) => void;
  onSelect: (roomIds: string[], category: string, options: string[], on: boolean) => void;
  onUnfollow: (id: string) => void;
  onSave: () => void;
  onRevert: () => void;
  onReload: () => void;
  delivery: AlertDelivery;
  tonePicker?: React.ReactNode;
  onSound: (on: boolean) => void;
  onDelivery: () => void;
}) {
  useAppLanguage();
  const [categoryId, setCategoryId] = useState(categories[0].id);
  const { tone, switchTone } = useAstraTone();
  const saveRef = useRef<HTMLSpanElement>(null);
  const [saveVisible, setSaveVisible] = useState(true);
  useEffect(() => {
    if (!saveRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setSaveVisible(entry.isIntersecting));
    observer.observe(saveRef.current);
    return () => observer.disconnect();
  }, []);
  const category = categories.find(item => item.id === categoryId) ?? categories[0];
  const CategoryIcon = ICONS[category.id] ?? Bell;
  const locked = busy || !ready;
  const has = (room: AlertRoom, option: string, id = category.id) => Boolean(room.selected[id]?.includes(option));
  const inCategory = (room: AlertRoom, item = category) => item.options.filter(option => has(room, option.id, item.id)).length;
  const total = (room: AlertRoom) => categories.reduce((sum, item) => sum + (room.selected[item.id]?.length ?? 0), 0);
  const available = allRooms.filter(room => room.available);
  const followed = allRooms.filter(room => room.followed);
  const events = allRooms.reduce((sum, room) => sum + total(room), 0);
  const possible = available.length * category.options.length;
  const chosen = available.reduce((sum, room) => sum + inCategory(room), 0);
  const allPossible = allRooms.length * categories.reduce((sum, item) => sum + item.options.length, 0);
  const active = allRooms.find(room => room.id === activeRoomId) ?? null;
  const editable = rooms.filter(room => room.available);
  const DeviceIcon = delivery.native ? Smartphone : Monitor;
  const state = busy ? saving ? 'Ukládám nastavení…' : 'Načítám nastavení…' : dirty ? 'Neuložené změny' : saved ? 'Nastavení uloženo' : 'Vše je aktuální';
  const moveTab = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = categories.length - 1;
    const next = event.key === 'ArrowLeft' ? (index + last) % (last + 1) : event.key === 'ArrowRight' ? (index + 1) % (last + 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    setCategoryId(categories[next].id);
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  };
  const revertButton = <button type="button" className={styles.secondary} disabled={locked} onClick={onRevert}><Undo2 size={14} aria-hidden="true" />{tr('Vrátit změny')}</button>;
  const saveButton = <button type="button" className={[styles.primary, astra.save].join(' ')} disabled={locked || !dirty} onClick={onSave}><Save size={15} aria-hidden="true" />{tr('Uložit nastavení')}</button>;

  const activeEditable = Boolean(active && active.available && !locked);
  const activeAll = Boolean(active && category.options.length > 0 && category.options.every(option => has(active, option.id)));
  const followedShare = ready ? percent(followed.length, allRooms.length) : null;
  const eventShare = ready ? percent(events, allPossible) : null;
  const coverage = ready ? percent(chosen, possible) : null;
  const emptyText = !ready ? (busy ? 'Načítám nastavení…' : 'Nastavení není načtené.') : allRooms.length === 0 ? 'Po přidání sálů nemocnice si zde nastavíte vlastní upozornění.' : search ? 'Žádný sál neodpovídá hledání.' : 'Zatím nesledujete žádný sál.';

  const notes: SideNote[] = [
    ...(error ? [{ tone: 'warn' as const, title: 'Chyba', text: tr(error) }] : []),
    { tone: dirty ? 'warn' : 'good', title: state, text: dirty ? 'Změny se projeví až po uložení.' : saved ? tr(saved) : 'Na zamčené obrazovce jen sál a typ události.' },
    ...(category.note ? [{ tone: 'info' as const, title: category.label, text: tr(category.note) }] : []),
    { tone: 'info', title: 'Hromadné nastavení', text: 'Názvem sloupce vyberete událost u všech zobrazených sálů.' },
  ];

  const side = <>
    {/* Vybraný sál: události aktuálního druhu upozornění. */}
    <SideCard icon={CategoryIcon} title={active?.name ?? 'Vyberte sál v tabulce'} text={active ? t('{0} · {1} z {2} vybráno', tr(category.label), ready ? inCategory(active) : '—', category.options.length) : category.label}>
      {!ready ? <p className={astra.muted}>{busy ? tr('Načítám nastavení…') : '—'}</p>
        : !active ? <p className={astra.muted}>{tr('Sál vyberete kliknutím na jeho název v tabulce.')}</p>
        : category.options.length === 0 ? <p className={astra.muted}>{tr('Pro tuto nemocnici nejsou dostupné žádné fáze.')}</p>
        : <ul className={astra.picks}>
          {category.options.map(option => {
            const on = has(active, option.id);
            return <li key={option.id}><button type="button" aria-pressed={on} disabled={!activeEditable} onClick={() => onSelect([active.id], category.id, [option.id], !on)}>
              <i aria-hidden="true" style={option.color ? { background: option.color } : undefined} /><span>{tr(option.label)}</span><b aria-hidden="true">{on && <Check size={12} strokeWidth={3} />}</b>
            </button></li>;
          })}
        </ul>}
      {active && ready && <div className={astra.cardActions}>
        <button type="button" className={styles.secondary} disabled={!activeEditable || category.options.length === 0}
          onClick={() => onSelect([active.id], category.id, category.options.map(option => option.id), !activeAll)}>{activeAll ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}{tr(activeAll ? 'Zrušit výběr' : 'Vybrat vše')}</button>
        {active.followed && <button type="button" className={styles.secondary} disabled={locked} onClick={() => onUnfollow(active.id)}><Trash2 size={14} aria-hidden="true" />{tr('Zrušit sledování')}</button>}
      </div>}
    </SideCard>
    {/* Doručování na tomto zařízení. */}
    <SideCard icon={DeviceIcon} title={delivery.native ? 'Tento iPhone' : 'Tento prohlížeč'} text={delivery.role ? `${delivery.user} · ${tr(delivery.role)}` : delivery.user}>
      <dl>
        <div><dt>{tr('Stav')}</dt><dd><span className={astra.state} data-on={delivery.enabled || undefined}>{tr(delivery.status)}</span></dd></div>
        <div><dt>{tr('Zvuk oznámení')}</dt><dd><Switch checked={ready && delivery.sound} label={tr('Zvuk oznámení')} disabled={locked} onChange={() => onSound(!delivery.sound)} /></dd></div>
      </dl>
      {tonePicker}
      {delivery.native && <button type="button" className={styles.secondary} disabled={!delivery.canToggle} onClick={onDelivery}>{delivery.enabled ? <BellOff size={14} aria-hidden="true" /> : <Bell size={14} aria-hidden="true" />}{tr(delivery.enabled ? 'Vypnout oznámení' : 'Povolit oznámení')}</button>}
      {delivery.note && <p className={astra.muted}>{tr(delivery.note)}</p>}
    </SideCard>
    <SideNotes title="Stav nastavení" items={notes} />
  </>;

  return <div className={[styles.host, settingsStyles.shell, 'w-full h-full overflow-y-auto hide-scrollbar'].join(' ')}>
    <div className="app-module-shell w-full px-4 sm:px-6 md:pl-32 md:pr-10 py-6 md:py-10">
      <div className="app-module-content">
        <div className={['statistics-module statistics-desktop w-full', tone === 'dark' ? styles.dark : ''].join(' ')} data-stats-design="astra" data-astra-tone={tone}>
          <header className="statistics-page-header">
            <ModulePageHeading showClock={false} icon={Bell} kicker={tr('OPERATINGROOM CONTROL')} title={tr('UPOZORNĚNÍ')} />
            <div className="astra-header-nav">
              <nav className="stats-section-nav" aria-label={tr('Druhy upozornění')}>
                <div className="stats-section-tabs" role="tablist" aria-label={tr('Druhy upozornění')}>
                  {categories.map((item, index) => {
                    const Icon = ICONS[item.id] ?? Bell;
                    return <button key={item.id} id={`alerts-tab-${item.id}`} type="button" role="tab" aria-controls="alerts-panel" aria-selected={item.id === category.id} tabIndex={item.id === category.id ? 0 : -1}
                      onClick={() => setCategoryId(item.id)} onKeyDown={event => moveTab(event, index)}><Icon aria-hidden="true" strokeWidth={1.7} /><span>{tr(item.label)}</span></button>;
                  })}
                </div>
              </nav>
              <AstraToneSwitch tone={tone} onSwitch={switchTone} />
            </div>
            <LiveClock />
          </header>

          <SettingsBar root="Upozornění" crumb={category.label} title={active ? active.name : category.label}
            filters={<>
              <FilterGroup<'all' | 'followed'> label="Filtrovat seznam sálů" value={followedOnly ? 'followed' : 'all'} onChange={value => onFollowedOnly(value === 'followed')} options={[
                { id: 'all', label: 'Všechny', icon: LayoutGrid, count: allRooms.length },
                { id: 'followed', label: 'Sledované', icon: BellRing, count: ready ? followed.length : null },
              ]} />
              <SearchField label="Hledat operační sál" placeholder="Najít sál nebo obor…" value={search} onChange={onSearch} />
            </>}
            actions={<span ref={saveRef} className={astra.actions}>
              <p aria-live="polite" data-dirty={dirty || undefined}>{busy ? <Loader2 size={14} className={styles.spin} aria-hidden="true" /> : dirty ? <i aria-hidden="true" /> : ready && <Check size={14} aria-hidden="true" />}{!busy && !ready ? null : tr(state)}</p>
              {dirty && revertButton}
              {saveButton}
            </span>} />

          <SettingsBody section="" label={category.label} sideLabel="Vybraný sál a doručování" side={side}>
            {/* Souhrn ze skutečných počtů; před načtením „—“. */}
            <div className={overviewStyles.dayHeader}><OverviewMeasures inline className={settingsStyles.four} items={[
              { label: 'Operační sály', hint: 'Plný dílek je sál dostupný pro upozornění', icon: <DoorOpen size={17} />, value: ready ? number(allRooms.length) : '—',
                graphic: ready && allRooms.length > 0 && <OverviewRoomTicks label="Dostupné sály" on="dostupný" off="nedostupný" rooms={allRooms.map(room => ({ id: room.id, name: room.name, active: room.available }))} /> },
              { label: 'Sledované sály', hint: 'Sály s alespoň jednou událostí', icon: <BellRing size={17} />, value: ready ? `${number(followed.length)} / ${number(allRooms.length)}` : '—',
                graphic: followedShare !== null && <OverviewMeter percent={followedShare} label="Sledované sály" /> },
              { label: 'Vybrané události', hint: 'Všechny sály a druhy upozornění', icon: <Bell size={17} />, value: ready ? `${number(events)} / ${number(allPossible)}` : '—',
                graphic: eventShare !== null && <OverviewMeter percent={eventShare} label="Vybrané události" /> },
              { label: 'Pokrytí', hint: t('{0} · dostupné sály', tr(category.label)), icon: <CategoryIcon size={17} />, value: coverage !== null ? `${number(coverage)} %` : '—',
                foot: coverage === null ? undefined : { tone: coverage > 0 ? 'good' : 'info', label: `${number(chosen)} / ${number(possible)}`, text: tr('vybraných událostí') } },
            ]} /></div>

            {error && <div className={astra.alert}><p role="alert">{tr(error)}</p>{!ready && !busy && <button type="button" className={styles.secondary} onClick={onReload}>{tr('Zkusit znovu načíst nastavení')}</button>}</div>}

            {/* Hromadné nastavení: sály v řádcích, události ve sloupcích; názvem sálu se vybírá sál vpravo. */}
            <div id="alerts-panel" role="tabpanel" aria-labelledby={`alerts-tab-${category.id}`} className={settingsStyles.table}>
              <FinanceTable key={category.id} title={category.label} note={category.description} extra={category.note} colSpan={category.options.length + 2}
                isEmpty={!ready || rooms.length === 0} emptyText={emptyText}
                head={<>
                  <th scope="col" className={tableStyles.identity}>{tr('Operační sál')}</th>
                  {category.options.map(option => {
                    const all = editable.length > 0 && editable.every(room => has(room, option.id));
                    return <th key={option.id} scope="col" className={[styles.option, financeStyles.phaseHead].join(' ')}><i style={option.color ? { background: option.color } : undefined} aria-hidden="true" />
                      <button type="button" aria-pressed={all} disabled={locked || editable.length === 0} title={tr(all ? 'Zrušit u zobrazených sálů' : 'Vybrat u zobrazených sálů')}
                        onClick={() => onSelect(editable.map(room => room.id), category.id, [option.id], !all)}>{tr(option.label)}</button></th>;
                  })}
                  <th scope="col" className={[tableStyles.numeric, styles.total].join(' ')}>{tr('Vybráno')}</th>
                </>}
                foot={<>
                  <th scope="row" className={tableStyles.identity}>{tr('Sálů celkem')}</th>
                  {category.options.map(option => <td key={option.id} className={styles.sum}>{number(rooms.filter(room => has(room, option.id)).length)}</td>)}
                  <Cell>{number(rooms.reduce((sum, room) => sum + inCategory(room), 0))}</Cell>
                </>}>
                {rooms.map(room => {
                  const count = inCategory(room);
                  const all = count === category.options.length;
                  return <tr key={room.id} data-selected={room.id === active?.id || undefined} data-off={!room.available || undefined}>
                    <th scope="row" className={tableStyles.identity}><button type="button" className={[financeStyles.room, astra.room].join(' ')} aria-pressed={room.id === active?.id} aria-label={t('Nastavit upozornění: {0}', room.name)} onClick={() => onActiveRoom(room.id)}>
                      <span className={settingsStyles.name}>{room.name}<small>{!room.available ? tr('Nedostupný') : room.department ? tr(room.department) : '—'}{room.followed ? ` · ${tr('Sledovaný')}` : ''}</small></span></button></th>
                    {category.options.map(option => <td key={option.id} className={styles.cell}><label>
                      <input type="checkbox" role="switch" aria-label={`${room.name} · ${tr(option.label)}`} checked={has(room, option.id)} disabled={locked || !room.available}
                        onChange={event => onSelect([room.id], category.id, [option.id], event.target.checked)} /><span aria-hidden="true"><Check size={13} strokeWidth={3} /></span></label></td>)}
                    <td className={[tableStyles.numeric, styles.row].join(' ')}><button type="button" aria-label={t('{0}: {1}', tr(all ? 'Zrušit výběr' : 'Vybrat vše'), room.name)} disabled={locked || !room.available || category.options.length === 0}
                      onClick={() => onSelect([room.id], category.id, category.options.map(option => option.id), !all)}><b>{count}</b> / {category.options.length}</button></td>
                  </tr>;
                })}
              </FinanceTable>
            </div>
          </SettingsBody>

          {dirty && !saveVisible && <div className={styles.bar} role="group" aria-label={tr('Neuložené změny')}>
            <div><b>{tr('Neuložené změny')}</b><span>{tr('Změny se projeví až po uložení.')}</span></div>
            {revertButton}
            {saveButton}
          </div>}
        </div>
      </div>
    </div>
  </div>;
}
