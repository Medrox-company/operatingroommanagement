'use client';
import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Bell, Calculator, TriangleAlert, Users, X } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { GlassCalendar } from './AppCharts';
import { Cell, FinanceTable, Head, Meter, Total, empty, financeDuration, financeMoney, financeMoneyShort, number, share, sumOf } from './FinanceDashboard';
import { OverviewMeasures, OverviewMeter, OverviewRoomBars } from './OverviewDayMetrics';
import financeStyles from './finance-dashboard.module.css';
import overviewStyles from './overview-calendar.module.css';
import tableStyles from './room-metrics-table.module.css';
import dialogStyles from './statistics-export-dialog.module.css';
import styles from './tab-dashboard.module.css';

export type NotificationsSection = 'types' | 'rooms' | 'departments' | 'days' | 'log';

export interface NotificationItem {
  id: string;
  at: string;
  type: string;
  label: string;
  emergency: boolean;
  roomId: string | null;
  roomName: string;
  department: string;
  recipients: number;
  reason: string | null;
  durationSeconds: number | null;
  loss: number | null;
  rate: number | null;
  basis: string;
  endAt: string | null;
}
export interface NotificationsModel {
  items: NotificationItem[];
  rooms: { id: string; name: string }[];
  /** Dny vybraného období od nejstaršího; u jediného dne je prázdné. */
  days: string[];
  /** Roční výběr má řadu jen za posledních 30 dnů. */
  yearly: boolean;
  scopeNote: string;
}

const PAGE = 100;
const times = (value: number) => value === 0 ? <span className={tableStyles.empty}>0</span> : <>{number(value)}×</>;
const bold = (value: number) => value === 0 ? <span className={tableStyles.empty}>0</span> : <b>{number(value)}</b>;
const dayKey = (iso: string) => { const date = new Date(iso); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const longDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' });
const dateTime = (iso: string) => new Date(iso).toLocaleString(getAppLocale(), { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const interval = (seconds: number) => seconds > 0 && seconds < 60 ? '<1 min' : financeDuration(seconds / 60);
const recipientsOf = (items: NotificationItem[]) => sumOf(items, item => item.recipients);
const pricedOf = (items: NotificationItem[]) => items.filter(item => item.loss !== null);
const lossOf = (items: NotificationItem[]) => { const priced = pricedOf(items); return priced.length > 0 ? financeMoney(sumOf(priced, item => item.loss ?? 0)) : null; };

/** Skupiny záznamů podle klíče, od nejpočetnější. */
function groups(items: NotificationItem[], key: (item: NotificationItem) => string) {
  const map = new Map<string, NotificationItem[]>();
  items.forEach(item => { const list = map.get(key(item)) ?? []; list.push(item); map.set(key(item), list); });
  return [...map].map(([name, list]) => ({ name, items: list })).sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, getAppLocale()));
}

const EMPTY = 'Pro vybraný filtr nejsou evidovány žádné notifikace.';
/** Typy, sály a obory mají stejné sloupce. */
function Breakdown({ title, note, first, rows, model }: {
  title: string; note: string; first: string; rows: { key: string; name: React.ReactNode; items: NotificationItem[] }[]; model: NotificationsModel;
}) {
  const { items } = model;
  const line = (list: NotificationItem[], total: boolean) => <>
    <Cell>{total ? number(list.length) : bold(list.length)}</Cell>
    <td className={tableStyles.numeric}>{items.length === 0 || list.length === 0 ? empty : total ? '100 %' : <Meter percent={list.length / items.length * 100} label={share(list.length, items.length)} />}</td>
    <Cell>{list.length > 0 ? number(recipientsOf(list)) : empty}</Cell>
    <Cell>{list.length > 0 ? number(recipientsOf(list) / list.length, 1) : empty}</Cell>
    <Cell>{list.length > 0 ? t('{0} z {1}', number(pricedOf(list).length), number(list.length)) : empty}</Cell>
    <Cell>{lossOf(list) ?? empty}</Cell>
  </>;
  return <FinanceTable title={title} note={note} extra={model.scopeNote} colSpan={7} isEmpty={rows.length === 0} emptyText={EMPTY}
    head={<><Head first label={first} /><Head label="Notifikace" /><Head label="Podíl" /><Head label="Příjemci" /><Head label="Průměr příjemců" /><Head label="Vyčíslitelné" /><Head label="Součet dopadů" /></>}
    foot={<><Total />{line(items, true)}</>}>
    {rows.map(row => <tr key={row.key}><th scope="row" className={tableStyles.identity}>{row.name}</th>{line(row.items, false)}</tr>)}
  </FinanceTable>;
}
const LOSS_NOTE = 'Příjemci jsou součet doručení · dopad vychází z uloženého konce události, pracovní doby a sazby sálu, překryvy se neodečítají · „—“ dopad nelze vyčíslit.';

function Chart({ title, columns, hours = false }: { title: string; columns: { key: string; label: string; full: string; count: number }[]; hours?: boolean }) {
  const peak = Math.max(0, ...columns.map(column => column.count));
  if (peak === 0) return null;
  return <section className={financeStyles.chartCard} aria-label={tr(title)}>
    <h3>{tr(title)}</h3>
    <div className={[financeStyles.chart, hours ? styles.hours : ''].join(' ')} aria-hidden="true">{columns.map(column => <div key={column.key} title={`${column.full} · ${column.count}×`}>
      <span>{column.count > 0 && (columns.length <= 14 || column.count === peak) ? column.count : ''}</span>
      <i data-peak={(column.count > 0 && column.count === peak) || undefined} data-empty={column.count === 0 || undefined} style={{ height: column.count > 0 ? `${column.count / peak * 100}%` : undefined }} />
      <small>{column.label}</small></div>)}</div>
  </section>;
}

function Days({ model }: { model: NotificationsModel }) {
  const { items, days } = model;
  const perDay = new Map(groups(items, item => dayKey(item.at)).map(group => [group.name, group.items]));
  const perHour = Array.from({ length: 24 }, (_, hour) => items.filter(item => new Date(item.at).getHours() === hour));
  const first = perHour.findIndex(list => list.length > 0);
  const last = 23 - [...perHour].reverse().findIndex(list => list.length > 0);
  const hours = first < 0 ? [] : perHour.slice(first, last + 1).map((list, index) => ({ hour: first + index, list }));
  const listed = days.length > 0 ? days : [...perDay.keys()].sort();
  return <>
    {days.length > 0 && <Chart title="Notifikace po dnech" columns={days.map((day, index) => ({ key: day, full: longDate(day), count: perDay.get(day)?.length ?? 0,
      label: days.length <= 10 || (days.length - 1 - index) % 5 === 0 ? new Date(`${day}T12:00:00`).toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric' }) : '' }))} />}
    <Chart hours title="Notifikace po hodinách" columns={hours.map(({ hour, list }) => ({ key: String(hour), label: `${hour}`, full: `${hour}:00–${hour + 1}:00`, count: list.length }))} />
    <FinanceTable title="Notifikace podle data" colSpan={5} isEmpty={items.length === 0} emptyText={EMPTY}
      note={model.yearly ? 'Posledních 30 kalendářních dnů, i při výběru roku · příjemci jsou součet doručení.' : 'Všechny dny vybraného rozsahu · příjemci jsou součet doručení.'}
      head={<><Head first label="Datum" /><Head label="Notifikace" /><Head label="Podíl" /><Head label="Příjemci" /><Head label="Stav nouze" /></>}
      foot={<><Total />{[listed.flatMap(day => perDay.get(day) ?? [])].map(list => <React.Fragment key="total"><Cell>{number(list.length)}</Cell><Cell>{list.length > 0 ? '100 %' : empty}</Cell><Cell>{number(recipientsOf(list))}</Cell><Cell>{times(list.filter(item => item.emergency).length)}</Cell></React.Fragment>)}</>}>
      {[...listed].reverse().map(day => {
        const list = perDay.get(day) ?? [];
        const total = sumOf(listed, key => perDay.get(key)?.length ?? 0);
        return <tr key={day}>
          <th scope="row" className={[tableStyles.identity, financeStyles.day].join(' ')}>{longDate(day)}</th>
          <Cell>{bold(list.length)}</Cell>
          <td className={tableStyles.numeric}>{list.length > 0 ? <Meter percent={list.length / total * 100} label={share(list.length, total)} /> : empty}</td>
          <Cell>{list.length > 0 ? number(recipientsOf(list)) : empty}</Cell><Cell>{list.length > 0 ? times(list.filter(item => item.emergency).length) : empty}</Cell>
        </tr>;
      })}
    </FinanceTable>
  </>;
}

function Log({ model, onOpen }: { model: NotificationsModel; onOpen: (id: string) => void }) {
  const [limit, setLimit] = React.useState(PAGE);
  const { items } = model;
  return <>
    <FinanceTable title="Evidence jednotlivých notifikací" colSpan={7} isEmpty={items.length === 0} emptyText={EMPTY}
      note="Od nejnovější · výběrem řádku otevřete podrobnosti a finanční dopad · „—“ konec zdržení není evidovaný nebo chybí sazba." extra={model.scopeNote}
      head={<><Head first label="Datum a čas" /><th scope="col" className={styles.text}>{tr('Typ')}</th><th scope="col" className={styles.text}>{tr('Operační sál')}</th><Head label="Příjemci" /><th scope="col" className={styles.text}>{tr('Důvod')}</th><Head label="Měřený interval" /><Head label="Dopad" /></>}>
      {items.slice(0, limit).map(item => <tr key={item.id}>
        <th scope="row" className={tableStyles.identity}><button type="button" className={[financeStyles.room, styles.stamp].join(' ')} onClick={() => onOpen(item.id)}
          aria-label={t('Zobrazit podrobnosti notifikace {0}', `${tr(item.label)}, ${dateTime(item.at)}`)}>{dateTime(item.at)}</button></th>
        <td className={styles.text}>{item.emergency ? <span className={styles.tag} data-tone="warn">{tr(item.label)}</span> : tr(item.label)}</td>
        <td className={styles.text}>{item.roomName}</td>
        <Cell>{number(item.recipients)}</Cell>
        <td className={[styles.text, styles.reason].join(' ')}>{item.reason || empty}</td>
        <Cell>{item.durationSeconds === null ? empty : interval(item.durationSeconds)}</Cell>
        <Cell>{item.loss === null ? empty : <b>{financeMoney(item.loss)}</b>}</Cell>
      </tr>)}
    </FinanceTable>
    {items.length > limit && <p className={['app-dialog-footer', styles.foot].join(' ')}><span>{t('Zobrazeno {0} z {1} notifikací, report obsahuje všechny.', number(limit), number(items.length))}</span>
      <button type="button" className={[styles.more, 'print-hide'].join(' ')} onClick={() => setLimit(value => value + PAGE)}>{tr('Zobrazit další')}</button></p>}
  </>;
}

/** Podrobnosti notifikace: ve stejném okně jako Export období. */
function ItemDialog({ item, onClose }: { item: NotificationItem | null; onClose: () => void }) {
  if (!item) return null;
  const facts: [string, React.ReactNode, React.ReactNode?][] = [
    ['Datum a čas', dateTime(item.at)],
    ['Příjemci', number(item.recipients)],
    ['Měřený interval', item.durationSeconds === null ? tr('Není evidován') : interval(item.durationSeconds), item.endAt ? t('do {0}', dateTime(item.endAt)) : null],
    ['Dopad', item.loss === null ? tr('Nevyčíslitelné') : financeMoney(item.loss), item.rate === null ? tr('Sazba chybí') : `${number(item.rate)} Kč/h`],
  ];
  const rows: [string, React.ReactNode][] = [
    ['Typ', tr(item.label)], ['Operační sál', item.roomName], ['Obor', tr(item.department)], ['Důvod', item.reason || '—'], ['Způsob výpočtu', tr(item.basis)],
  ];
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className={['timeline-popup-overlay', dialogStyles.overlay].join(' ')} />
    <Dialog.Content className={['timeline-popup-panel', 'statistics-module', dialogStyles.dialog, financeStyles.dialog].join(' ')} aria-describedby={undefined}>
      <header className={['app-dialog-header', dialogStyles.head].join(' ')}>
        <div className={dialogStyles.heading}>
          <p className={dialogStyles.crumb}>{tr('Notifikace')} <span aria-hidden="true">›</span> {item.roomName}</p>
          <Dialog.Title className={dialogStyles.title}>{tr(item.label)}</Dialog.Title>
        </div>
        <span />
        <button type="button" className={['app-dialog-close', dialogStyles.close].join(' ')} onClick={onClose} aria-label={tr('Zavřít podrobnosti notifikace')}><X size={18} aria-hidden="true" /></button>
      </header>
      <div className={[dialogStyles.body, financeStyles.dialogBody].join(' ')}>
        <dl className={dialogStyles.summary}>{facts.map(([label, value, detail]) => <div key={label}><dt>{tr(label)}</dt><dd>{value}</dd>{detail && <small>{detail}</small>}</div>)}</dl>
        <table className={[dialogStyles.outputs, styles.dialogTable].join(' ')}>
          <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{tr(label)}</th><td>{value}</td></tr>)}</tbody>
        </table>
      </div>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}

/** Souhrn stojí jen na tom, co je v tabulkách. */
function notes(model: NotificationsModel): { tone: 'good' | 'warn' | 'info'; title: string; text: string }[] {
  const { items } = model;
  if (items.length === 0) return [{ tone: 'good', title: 'Bez notifikací', text: EMPTY }];
  const [type] = groups(items, item => item.label);
  const [room] = groups(items, item => item.roomName);
  const emergencies = items.filter(item => item.emergency);
  const unmeasured = items.length - pricedOf(items).length;
  return [
    emergencies.length > 0 ? { tone: 'warn', title: 'Stav nouze', text: groups(emergencies, item => item.roomName).map(group => `${group.name} ${group.items.length}×`).join(', ') }
      : { tone: 'good', title: 'Stav nouze', text: 'Žádná nouzová událost.' },
    { tone: 'info', title: 'Nejčastější typ', text: t('{0} – {1} notifikací.', tr(type.name), share(type.items.length, items.length)) },
    { tone: 'info', title: 'Nejvíce hlášení', text: t('{0} – {1} notifikací.', room.name, share(room.items.length, items.length)) },
    ...(unmeasured > 0 ? [{ tone: 'info' as const, title: 'Dopad nelze vyčíslit', text: t('{0} z {1} notifikací – chybí konec události nebo sazba sálu.', number(unmeasured), number(items.length)) }] : []),
  ];
}

/** Notifikace na počítači ve stejném rozvržení jako Přehled; čísla dodává NotificationsTab. */
export function NotificationsDashboard({ model, section, status, calendarStatus, day, daySelected, onDayChange, heat, selectedId, onSelect }: {
  /** Bez úplných dat se ukazatele nekreslí, jen kalendář a stav načítání. */
  model: NotificationsModel | null;
  section: NotificationsSection;
  status?: React.ReactNode;
  calendarStatus?: React.ReactNode;
  day: Date;
  daySelected: boolean;
  onDayChange: (day: Date) => void;
  heat: Record<string, number>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  useAppLanguage();
  const items = model?.items ?? [];
  const emergencies = items.filter(item => item.emergency);
  const priced = pricedOf(items);
  const perRoom = (list: NotificationItem[]) => (model?.rooms ?? []).map(room => ({ id: room.id, name: room.name, count: list.filter(item => item.roomId === room.id).length }));
  const types = groups(items, item => item.label);
  return <div className={`${overviewStyles.overview} print-section`}>
    <div className={overviewStyles.dayLayout}>
      <section className={overviewStyles.dayPanel} aria-label={tr('Přehled notifikací')}>
        <div className={overviewStyles.tableCard}>
          {model ? <>
            <div className={overviewStyles.dayHeader}>
              <OverviewMeasures inline items={[
                { label: 'Odeslané notifikace', hint: 'Sály s provozem ve vybraném rozsahu', icon: <Bell size={17} />, value: number(items.length),
                  graphic: items.length > 0 && <OverviewRoomBars label="Notifikace po sálech" rooms={perRoom(items)} />,
                  foot: types[0] ? { tone: 'info', label: 'Nejčastější typ', text: types[0].name } : { tone: 'good', label: 'Bez notifikací' } },
                { label: 'Příjemci celkem', hint: 'Součet doručení, nikoli osoby', icon: <Users size={17} />, value: number(recipientsOf(items)),
                  graphic: items.length > 0 && <OverviewRoomBars label="Příjemci podle typu" rooms={types.map(type => ({ id: type.name, name: tr(type.name), count: recipientsOf(type.items) }))} />,
                  foot: items.length > 0 ? { tone: 'info', label: t('{0} příjemců', number(recipientsOf(items) / items.length, 1)), text: tr('průměr na notifikaci') } : undefined },
                { label: 'Nouzové události', hint: 'Vyhlášené stavy nouze', icon: <TriangleAlert size={17} />, value: number(emergencies.length),
                  graphic: emergencies.length > 0 && <OverviewRoomBars label="Nouzové události po sálech" rooms={perRoom(emergencies)} />,
                  foot: emergencies.length > 0 ? { tone: 'warn', label: t('{0} notifikací', share(emergencies.length, items.length)) } : { tone: 'good', label: 'Žádná nouzová událost' } },
              ]} />
            </div>
            {section === 'types' && <Breakdown model={model} title="Notifikace podle typu" first="Typ" note={LOSS_NOTE} rows={types.map(type => ({ key: type.name, name: tr(type.name), items: type.items }))} />}
            {section === 'rooms' && <Breakdown model={model} title="Notifikace podle operačního sálu" first="Operační sál" note={LOSS_NOTE}
              rows={model.rooms.map(room => ({ key: room.id, name: room.name, items: items.filter(item => item.roomId === room.id) })).sort((a, b) => b.items.length - a.items.length)} />}
            {section === 'departments' && <Breakdown model={model} title="Notifikace podle oboru" first="Obor" note={LOSS_NOTE} rows={groups(items, item => item.department).map(group => ({ key: group.name, name: tr(group.name), items: group.items }))} />}
            {section === 'days' && <Days model={model} />}
            {section === 'log' && <Log model={model} onOpen={onSelect} />}
          </> : status}
        </div>
      </section>
      <aside className={overviewStyles.daySidebar} aria-label={tr('Vybraný den')}>
        <GlassCalendar className={`${overviewStyles.calendar} print-hide`} value={day} selected={daySelected} onChange={onDayChange} heat={heat} accent="#1c1c1e" browseFuture />
        {calendarStatus}
        {model && <>
          <OverviewMeasures inline className={overviewStyles.sideMeasure} items={[{
            label: 'Vyčíslené dopady', hint: 'Překryvy událostí nejsou odečteny', icon: <Calculator size={17} />, value: priced.length > 0 ? financeMoneyShort(sumOf(priced, item => item.loss ?? 0)) : '—',
            graphic: items.length > 0 && <OverviewMeter percent={Math.round(priced.length / items.length * 100)} label="Vyčíslitelné notifikace" />,
            foot: { tone: 'info', label: t('{0} z {1}', number(priced.length), number(items.length)), text: tr('notifikací lze vyčíslit') },
          }]} />
          <section className={overviewStyles.insights}>
            <h3>{tr(daySelected ? 'Souhrn vybraného dne' : 'Souhrn období')}</h3>
            <ul>{notes(model).map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)}</ul>
          </section>
        </>}
      </aside>
    </div>
    <ItemDialog item={items.find(item => item.id === selectedId) ?? null} onClose={() => onSelect(null)} />
  </div>;
}
