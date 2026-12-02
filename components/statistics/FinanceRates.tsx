'use client';
import React from 'react';
import { Building2, Gauge, Pencil, Scale } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { FinanceTable } from './FinanceDashboard';
import { OverviewMeasures, OverviewRoomBars, OverviewRoomTicks } from './OverviewDayMetrics';
import overviewStyles from './overview-calendar.module.css';
import tableStyles from './room-metrics-table.module.css';
import styles from './finance-rates.module.css';

export interface FinanceRate { id: string; name: string; department: string; rate: number | null }

/** Sazba se ukládá na haléře; celé koruny se píší bez desetin. */
const rateNumber = (value: number) => value.toLocaleString(getAppLocale(), { maximumFractionDigits: 2 });
const rateText = (value: number) => `${rateNumber(value)} Kč/h`;

/** Nastavení sazby: hodinové sazby všech sálů ve stejném rozvržení jako ostatní sekce Financí. */
export function FinanceRates({ rooms, average, median, editingId, editingValue, savingId, onEdit, onValue, onSave, onCancel }: {
  rooms: FinanceRate[];
  average: number;
  median: number;
  editingId: string | null;
  editingValue: string;
  savingId: string | null;
  onEdit: (id: string) => void;
  onValue: (value: string) => void;
  onSave: (id: string) => void;
  onCancel: () => void;
}) {
  useAppLanguage();
  const priced = rooms.filter((room): room is FinanceRate & { rate: number } => room.rate !== null).sort((a, b) => b.rate - a.rate);
  const missing = rooms.filter(room => room.rate === null);
  const highest = priced[0];
  const lowest = priced[priced.length - 1];
  const spread = highest ? highest.rate - lowest.rate : 0;
  const names = (rate: number) => priced.filter(room => room.rate === rate).map(room => room.name).join(', ');
  const notes: { tone: 'good' | 'warn' | 'info'; title: string; text: string }[] = [
    missing.length > 0 ? { tone: 'warn', title: 'Sály bez sazby', text: t('{0} – jejich náklady nelze vyčíslit.', missing.map(room => room.name).join(', ')) }
      : rooms.length > 0 ? { tone: 'good', title: 'Stav konfigurace', text: 'Všechny sály mají sazbu' } : { tone: 'info', title: 'Stav konfigurace', text: 'Žádné operační sály k zobrazení.' },
    ...(highest && spread > 0 ? [
      { tone: 'info' as const, title: 'Nejvyšší sazba', text: `${rateText(highest.rate)} – ${names(highest.rate)}` },
      { tone: 'info' as const, title: 'Nejnižší sazba', text: `${rateText(lowest.rate)} – ${names(lowest.rate)}` },
    ] : []),
    { tone: 'info', title: 'Kde se sazba používá', text: 'Náklady se vždy počítají podle aktuální sazby, změna se proto projeví i v minulých obdobích.' },
  ];
  return <div className={`${overviewStyles.overview} print-section`}>
    <div className={overviewStyles.dayLayout}>
      <section className={overviewStyles.dayPanel} aria-label={tr('Nastavení sazby')}>
        <div className={overviewStyles.tableCard}>
          <div className={overviewStyles.dayHeader}>
            <OverviewMeasures inline items={[
              { label: 'Průměrná sazba', hint: 'Napříč sály se sazbou', icon: <Gauge size={17} />, value: highest ? rateText(Math.round(average)) : '—',
                graphic: highest && <OverviewRoomBars label="Hodinové sazby po sálech" format={rateText} rooms={rooms.map(room => ({ id: room.id, name: room.name, count: room.rate ?? 0 }))} />,
                foot: { tone: 'info', label: 'Medián', text: highest ? rateText(Math.round(median)) : '—' } },
              { label: 'Nastavené sály', hint: 'Plný dílek je sál se sazbou', icon: <Building2 size={17} />, value: `${priced.length} / ${rooms.length}`,
                graphic: rooms.length > 0 && <OverviewRoomTicks label="Sály se sazbou" on="se sazbou" off="bez sazby" rooms={rooms.map(room => ({ id: room.id, name: room.name, active: room.rate !== null }))} />,
                foot: missing.length > 0 ? { tone: 'warn', label: 'Bez sazby', text: missing.map(room => room.name).join(', ') }
                  : rooms.length > 0 ? { tone: 'good', label: 'Všechny sály mají sazbu' } : undefined },
              { label: 'Rozpětí sazeb', hint: 'Rozdíl nejvyšší a nejnižší', icon: <Scale size={17} />, value: highest ? rateText(spread) : '—',
                foot: !highest ? undefined : spread > 0 ? { tone: 'info', label: 'Od – do', text: `${rateNumber(lowest.rate)} – ${rateText(highest.rate)}` } : { tone: 'info', label: 'Stejná sazba', text: rateText(highest.rate) } },
            ]} />
          </div>
          <FinanceTable title="Hodinové sazby operačních sálů" colSpan={5} isEmpty={rooms.length === 0} emptyText="Žádné operační sály k zobrazení."
            note="Platná sazba je nezáporné číslo včetně nuly · prázdné pole sazbu zruší · sál bez sazby se do nákladů nezapočítává."
            head={<><th scope="col" className={tableStyles.identity}>{tr('Operační sál')}</th><th scope="col" className={styles.text}>{tr('Oddělení')}</th>
              <th scope="col" className={styles.text}>{tr('Stav')}</th><th scope="col" className={tableStyles.numeric}>{tr('Hodinová sazba')}</th><th scope="col" className={styles.action}>{tr('Úprava')}</th></>}
            foot={<><th scope="row" className={tableStyles.identity}>{tr('Průměr')}</th><td /><td className={styles.text}>{t('{0} z {1} sálů', priced.length, rooms.length)}</td>
              <td className={tableStyles.numeric}>{highest ? <>{rateNumber(Math.round(average))}<span className={tableStyles.unit}> {tr('Kč/h')}</span></> : <span className={tableStyles.empty}>—</span>}</td><td /></>}>
            {rooms.map(room => {
              const editing = editingId === room.id;
              const saving = savingId === room.id;
              return <tr key={room.id} className={editing ? styles.editing : undefined}>
                <th scope="row" className={tableStyles.identity}>{room.name}</th>
                <td className={styles.text}>{room.department ? tr(room.department) : <span className={tableStyles.empty}>{tr('Bez přiřazeného oddělení')}</span>}</td>
                <td className={styles.text}><span className={styles.state} data-missing={room.rate === null || undefined}>{tr(room.rate === null ? 'Vyžaduje doplnění' : 'Zahrnuto do výpočtů')}</span></td>
                <td className={tableStyles.numeric}>{editing
                  ? <span className={styles.field}><input type="text" inputMode="decimal" autoFocus value={editingValue} disabled={saving} placeholder={tr('Bez sazby')}
                    aria-label={t('Hodinová sazba sálu {0}', room.name)} onChange={event => onValue(event.target.value)}
                    onFocus={event => event.target.select()}
                    onKeyDown={event => { if (event.key === 'Enter') onSave(room.id); if (event.key === 'Escape') onCancel(); }} /><span className={tableStyles.unit}>{tr('Kč/h')}</span></span>
                  : room.rate === null ? <span className={styles.missing}>{tr('Nenastaveno')}</span> : <><b>{rateNumber(room.rate)}</b><span className={tableStyles.unit}> {tr('Kč/h')}</span></>}</td>
                <td className={styles.action}><span className={styles.buttons}>{editing ? <>
                  <button type="button" className={styles.primary} disabled={saving} onClick={() => onSave(room.id)}>{tr(saving ? 'Ukládám…' : 'Uložit')}</button>
                  <button type="button" disabled={saving} onClick={onCancel}>{tr('Zrušit')}</button>
                </> : <button type="button" disabled={savingId !== null} onClick={() => onEdit(room.id)} aria-label={t('Upravit sazbu sálu {0}', room.name)}>
                  <Pencil size={13} aria-hidden="true" />{tr(room.rate === null ? 'Nastavit' : 'Upravit')}</button>}</span></td>
              </tr>;
            })}
          </FinanceTable>
        </div>
      </section>
      <aside className={overviewStyles.daySidebar} aria-label={tr('Souhrn sazeb')}>
        <section className={overviewStyles.insights}>
          <h3>{tr('Souhrn sazeb')}</h3>
          <ul>{notes.map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)}</ul>
        </section>
      </aside>
    </div>
  </div>;
}
