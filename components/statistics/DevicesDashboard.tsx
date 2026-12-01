'use client';
import React from 'react';
import { Download, MonitorSmartphone, ShieldCheck, Wifi } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { Cell, FinanceTable, Head, Meter, Total, empty, number, share } from './FinanceDashboard';
import { OverviewMeasures, OverviewMeter, OverviewRoomBars, OverviewRoomTicks } from './OverviewDayMetrics';
import financeStyles from './finance-dashboard.module.css';
import overviewStyles from './overview-calendar.module.css';
import tableStyles from './room-metrics-table.module.css';
import styles from './tab-dashboard.module.css';

export type DevicesSection = 'log' | 'types' | 'platforms' | 'browsers';

export interface DeviceItem {
  id: string;
  name: string;
  type: string;
  platform: string | null;
  platformKey: string;
  browser: string | null;
  browserKey: string;
  online: boolean;
  active: boolean;
  pwa: boolean;
  lastSeenAt: string | null;
  lastSeen: string;
}

/** Názvy výrobců se píší jejich způsobem, neznámá hodnota zůstává, jak je uložená. */
const NAMES: Record<string, string> = { ios: 'iOS', android: 'Android', windows: 'Windows', macos: 'macOS', linux: 'Linux', chrome: 'Chrome', safari: 'Safari', firefox: 'Firefox', edge: 'Edge', opera: 'Opera' };
const named = (key: string) => key === 'unknown' ? tr('Neznámé') : NAMES[key] ?? key;
const EMPTY = 'Žádná registrovaná zařízení.';

function groups(items: DeviceItem[], key: (item: DeviceItem) => string) {
  const map = new Map<string, DeviceItem[]>();
  items.forEach(item => { const list = map.get(key(item)) ?? []; list.push(item); map.set(key(item), list); });
  return [...map].map(([name, list]) => ({ name, items: list })).sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, getAppLocale()));
}

function Log({ items }: { items: DeviceItem[] }) {
  return <FinanceTable title="Evidence zařízení" colSpan={8} isEmpty={items.length === 0} emptyText={EMPTY}
    note="Od poslední aktivity · online znamená aktivitu v posledních pěti minutách · PWA je aplikace nainstalovaná do zařízení."
    head={<><Head first label="Zařízení" /><th scope="col" className={styles.text}>{tr('Stav')}</th><th scope="col" className={styles.text}>{tr('Typ')}</th><th scope="col" className={styles.text}>{tr('Platforma')}</th><th scope="col" className={styles.text}>{tr('Prohlížeč')}</th><th scope="col" className={styles.text}>{tr('PWA')}</th><th scope="col" className={styles.text}>{tr('Přístup')}</th><Head label="Poslední aktivita" /></>}>
    {items.map(item => <tr key={item.id}>
      <th scope="row" className={tableStyles.identity}>{item.name}</th>
      <td className={styles.text}><span className={styles.state} data-on={item.online || undefined}><i aria-hidden="true" />{tr(item.online ? 'Online' : 'Offline')}</span></td>
      <td className={styles.text}>{tr(item.type)}</td>
      <td className={styles.text}>{item.platformKey === 'unknown' ? empty : NAMES[item.platformKey] ?? item.platform}</td>
      <td className={styles.text}>{item.browserKey === 'unknown' ? empty : item.browser}</td>
      <td className={styles.text}>{tr(item.pwa ? 'Ano' : 'Ne')}</td>
      <td className={styles.text}>{tr(item.active ? 'Povolený' : 'Zakázaný')}</td>
      <Cell>{item.lastSeenAt ? <>{tr(item.lastSeen)}<small>{new Date(item.lastSeenAt).toLocaleString(getAppLocale(), { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></> : tr('Nikdy')}</Cell>
    </tr>)}
  </FinanceTable>;
}

function Breakdown({ items, title, first, rows }: { items: DeviceItem[]; title: string; first: string; rows: { key: string; name: string; items: DeviceItem[] }[] }) {
  const line = (list: DeviceItem[], total: boolean) => <>
    <Cell>{total ? number(list.length) : <b>{number(list.length)}</b>}</Cell>
    <td className={tableStyles.numeric}>{total ? '100 %' : <Meter percent={list.length / items.length * 100} label={share(list.length, items.length)} />}</td>
    <Cell>{number(list.filter(item => item.online).length)}</Cell><Cell>{number(list.filter(item => item.pwa).length)}</Cell><Cell>{number(list.filter(item => item.active).length)}</Cell>
  </>;
  return <FinanceTable title={title} colSpan={6} isEmpty={rows.length === 0} emptyText={EMPTY} note="Všechna registrovaná zařízení bez časového omezení."
    head={<><Head first label={first} /><Head label="Zařízení" /><Head label="Podíl" /><Head label="Online nyní" /><Head label="Instalace PWA" /><Head label="Povolený přístup" /></>}
    foot={<><Total />{line(items, true)}</>}>
    {rows.map(row => <tr key={row.key}><th scope="row" className={tableStyles.identity}>{row.name}</th>{line(row.items, false)}</tr>)}
  </FinanceTable>;
}

/** Souhrn stojí jen na tom, co je v tabulkách. */
function notes(items: DeviceItem[]): { tone: 'good' | 'warn' | 'info'; title: string; text: string }[] {
  if (items.length === 0) return [{ tone: 'info', title: 'Bez zařízení', text: EMPTY }];
  const online = items.filter(item => item.online);
  const [type] = groups(items, item => item.type);
  const [platform] = groups(items, item => item.platformKey);
  const never = items.filter(item => !item.lastSeenAt);
  const month = items.filter(item => item.lastSeenAt && Date.now() - new Date(item.lastSeenAt).getTime() > 30 * 86_400_000);
  const blocked = items.filter(item => !item.active);
  return [
    { tone: online.length > 0 ? 'good' : 'info', title: 'Stav připojení', text: online.length > 0 ? t('Online {0} z {1} zařízení.', online.length, items.length) : 'Žádné zařízení není online.' },
    { tone: 'info', title: 'Nejčastější typ', text: t('{0} – {1} zařízení.', tr(type.name), share(type.items.length, items.length)) },
    { tone: 'info', title: 'Nejčastější platforma', text: t('{0} – {1} zařízení.', named(platform.name), share(platform.items.length, items.length)) },
    ...(month.length + never.length > 0 ? [{ tone: 'info' as const, title: 'Dlouho bez aktivity', text: t('{0} zařízení déle než 30 dnů nebo nikdy.', month.length + never.length) }] : []),
    ...(blocked.length > 0 ? [{ tone: 'warn' as const, title: 'Zakázaný přístup', text: t('{0} z {1} zařízení.', blocked.length, items.length) }] : []),
  ];
}

/** Zařízení na počítači ve stejném rozvržení jako Přehled; evidence na období nezávisí, proto je bez kalendáře. */
export function DevicesDashboard({ items, section }: { items: DeviceItem[] | null; section: DevicesSection }) {
  useAppLanguage();
  const list = items ?? [];
  const online = list.filter(item => item.online).length;
  const pwa = list.filter(item => item.pwa).length;
  const active = list.filter(item => item.active).length;
  const types = groups(list, item => item.type);
  const platforms = groups(list, item => item.platformKey);
  const browsers = groups(list, item => item.browserKey);
  const percent = (part: number) => Math.round(part / list.length * 100);
  return <div className={`${overviewStyles.overview} print-section`}>
    <div className={overviewStyles.dayLayout}>
      <section className={overviewStyles.dayPanel} aria-label={tr('Připojená zařízení')}>
        <div className={overviewStyles.tableCard}>
          {items ? <>
            <div className={overviewStyles.dayHeader}>
              <OverviewMeasures inline items={[
                { label: 'Registrovaná zařízení', hint: 'Celá evidence bez časového omezení', icon: <MonitorSmartphone size={17} />, value: number(list.length),
                  graphic: list.length > 0 && <OverviewRoomBars label="Zařízení podle platformy" rooms={platforms.map(group => ({ id: group.name, name: named(group.name), count: group.items.length }))} />,
                  foot: types[0] ? { tone: 'info', label: 'Nejčastější typ', text: types[0].name } : undefined },
                { label: 'Online nyní', hint: 'Aktivita v posledních pěti minutách', icon: <Wifi size={17} />, value: number(online),
                  graphic: list.length > 0 && list.length <= 40 ? <OverviewRoomTicks label="Zařízení online" on="online" off="offline" rooms={list.map(item => ({ id: item.id, name: item.name, active: item.online }))} />
                    : list.length > 0 && <OverviewMeter percent={percent(online)} label="Zařízení online" />,
                  foot: list.length > 0 ? { tone: online > 0 ? 'good' : 'info', label: t('{0} všech zařízení', share(online, list.length)) } : undefined },
                { label: 'Instalace PWA', hint: 'Aplikace nainstalovaná do zařízení', icon: <Download size={17} />, value: number(pwa),
                  graphic: list.length > 0 && <OverviewMeter percent={percent(pwa)} label="Instalace PWA" />,
                  foot: list.length > 0 ? { tone: 'info', label: t('{0} pokrytí', share(pwa, list.length)) } : undefined },
              ]} />
            </div>
            {section === 'log' && <Log items={list} />}
            {section === 'types' && <Breakdown items={list} title="Typy zařízení" first="Typ" rows={types.map(group => ({ key: group.name, name: tr(group.name), items: group.items }))} />}
            {section === 'platforms' && <Breakdown items={list} title="Platformy" first="Platforma" rows={platforms.map(group => ({ key: group.name, name: named(group.name), items: group.items }))} />}
            {section === 'browsers' && <Breakdown items={list} title="Prohlížeče" first="Prohlížeč" rows={browsers.map(group => ({ key: group.name, name: named(group.name), items: group.items }))} />}
          </> : <div className={financeStyles.status}><p>{tr('Načítání dat…')}</p></div>}
        </div>
      </section>
      <aside className={overviewStyles.daySidebar} aria-label={tr('Souhrn evidence')}>
        {items && <>
          <OverviewMeasures inline className={overviewStyles.sideMeasure} items={[{
            label: 'Aktivní zařízení', hint: 'Povolený přístup', icon: <ShieldCheck size={17} />, value: list.length > 0 ? `${number(active)} / ${number(list.length)}` : '—',
            graphic: list.length > 0 && <OverviewMeter percent={percent(active)} label="Povolený přístup" />,
            foot: list.length > 0 ? active === list.length ? { tone: 'good', label: 'Všechna zařízení mají přístup' } : { tone: 'warn', label: 'Zakázaný přístup', text: t('{0} zařízení', number(list.length - active)) } : undefined,
          }]} />
          <section className={overviewStyles.insights}>
            <h3>{tr('Souhrn evidence')}</h3>
            <ul>{notes(list).map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)}</ul>
          </section>
        </>}
      </aside>
    </div>
  </div>;
}
