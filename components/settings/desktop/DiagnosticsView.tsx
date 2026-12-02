'use client';
import React from 'react';
import { Activity, Database, Gauge, Loader2, RefreshCw, Server, Wifi } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { formatFixed, getAppLocale } from '../../../lib/i18n/language';
import { FinanceTable } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewMeter, OverviewRoomBars } from '../../statistics/OverviewDayMetrics';
import { useSpeedDiagnostics } from '../../SpeedDiagnosticsPanel';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import { SettingsBar, SettingsBody, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

const figure = (value: number | null, unit: string) => value === null ? '—' : `${value < 10 ? formatFixed(value, 1) : Math.round(value)} ${unit}`;
const bars = (samples: number[]) => samples.map((count, index) => ({ id: String(index), name: t('Měření {0}', index + 1), count }));

/** Měření odezvy spouští jen uživatel; bez měření jsou hodnoty nahrazené pomlčkou. */
export function DiagnosticsView({ hospitalId, hospitalName, summary }: { hospitalId?: string | null; hospitalName?: string | null; summary: React.ReactNode }) {
  const { stageMeta, progress, result, liveAppMs, liveDatabaseMs, errorMessage, running, quality, recommendation, runTest } = useSpeedDiagnostics(hospitalId);
  const samples = result?.appSamples ?? [];
  const slowest = Math.max(...samples, 1);
  const ms = (value: number) => `${Math.round(value)} ms`;
  return <>
    <SettingsBar crumb="Rychlost a připojení" title="Rychlost aplikace a databáze" actions={<>
      <p role="status" aria-live="polite">{running && <Loader2 size={14} className={controls.spin} aria-hidden="true" />}{tr(stageMeta.label)}</p>
      <button type="button" className={controls.primary} disabled={running || !hospitalId} onClick={runTest}>{running ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : result ? <RefreshCw size={15} aria-hidden="true" /> : <Gauge size={15} aria-hidden="true" />}{tr(running ? 'Probíhá měření' : result ? 'Změřit znovu' : 'Spustit test')}</button>
    </>} />
    <SettingsBody section="diagnostics" label="Rychlost a připojení" sideLabel="Souhrn diagnostiky" side={<>
      <SideCard icon={Activity} title="Stav diagnostiky" text={stageMeta.detail}>
        <dl>
          <div><dt>{tr('Zařízení')}</dt><dd>{hospitalName || '—'}</dd></div>
          <div><dt>{tr('Poslední test')}</dt><dd>{result ? new Date(result.measuredAt).toLocaleString(getAppLocale()) : '—'}</dd></div>
          <div><dt>{tr('Kolísání odezvy')}</dt><dd>{result ? ms(result.jitterMs) : '—'}</dd></div>
        </dl>
        {running && <div className={styles.progress} role="progressbar" aria-label={tr('Průběh diagnostiky')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><i style={{ width: `${progress}%` }} /><span>{progress} %</span></div>}
        {!hospitalId && <p className={controls.hint}>{tr('Pro spuštění testu nejprve vyberte zdravotnické zařízení.')}</p>}
      </SideCard>
      {result && recommendation && <SideNotes title="Doporučení diagnostiky" items={[{ tone: result.score >= 75 ? 'good' : 'warn', title: quality.label, text: recommendation }]} />}
      {summary}
      <SideNotes title="Co se měří" items={[
        { tone: 'info', title: 'Aplikační server', text: 'Celková odezva včetně nemocniční sítě a proxy.' },
        { tone: 'info', title: 'Databázové spojení', text: 'Bezpečný dotaz omezený na právě zvolené zařízení.' },
        { tone: 'info', title: 'Bez klinických dat', text: 'Test nepřenáší pacienty, výkony ani personální údaje.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline className={styles.four} items={[
        { label: 'Odezva aplikace', hint: 'zařízení → aplikace', icon: <Server size={17} />, value: figure(result?.appMs ?? liveAppMs, 'ms'), graphic: result && <OverviewRoomBars label="Odezva aplikace" format={ms} rooms={bars(result.appSamples)} />, foot: result ? { tone: result.appMs > 800 ? 'warn' : 'good', label: result.appMs > 800 ? 'Vysoká odezva' : 'V pořádku' } : undefined },
        { label: 'Odezva databáze', hint: 'server → Supabase', icon: <Database size={17} />, value: figure(result?.databaseMs ?? liveDatabaseMs, 'ms'), graphic: result && <OverviewRoomBars label="Odezva databáze" format={ms} rooms={bars(result.databaseSamples)} />, foot: result ? { tone: result.databaseMs > 350 ? 'warn' : 'good', label: result.databaseMs > 350 ? 'Vysoká odezva' : 'V pořádku' } : undefined },
        { label: 'Rychlost přenosu', hint: 'kontrolní data', icon: <Wifi size={17} />, value: figure(result?.downloadMbps ?? null, 'Mb/s'), foot: result ? { tone: result.downloadMbps < 5 ? 'warn' : 'good', label: result.downloadMbps < 5 ? 'Nízká rychlost' : 'V pořádku' } : undefined },
        { label: 'Celkové skóre', hint: 'odezva, přenos a stabilita', icon: <Gauge size={17} />, value: result ? `${result.score} / 100` : '—', graphic: result && <OverviewMeter label="Celkové skóre" percent={result.score} />, foot: result ? { tone: result.score >= 75 ? 'good' : 'warn', label: quality.label } : undefined },
      ]} /></div>
      {errorMessage && <div className={financeStyles.status}><p role="alert">{tr('Test se nepodařilo dokončit')}: {tr(errorMessage)}</p></div>}
      <div className={styles.table}><FinanceTable title="Stabilita jednotlivých měření" note="Měření probíhá mezi tímto zařízením, serverem aplikace a databází. Nečte ani nepřenáší údaje pacientů." colSpan={4} isEmpty={samples.length === 0}
        emptyText={running ? 'Výsledky se zobrazí po dokončení měření.' : hospitalId ? 'Test můžete spustit pro aktuálně vybrané zařízení.' : 'Pro spuštění testu nejprve vyberte zdravotnické zařízení.'}
        head={<><th scope="col" className={tableStyles.identity}>{tr('Měření')}</th><th scope="col" className={tableStyles.numeric}>{tr('Odezva aplikace')}</th><th scope="col" className={tableStyles.numeric}>{tr('Odezva databáze')}</th><th scope="col" className={styles.wide}>{tr('Průběh')}</th></>}
        foot={result && <><th scope="row" className={tableStyles.identity}>{tr('Průměr')}</th><td className={tableStyles.numeric}>{figure(result.appMs, 'ms')}</td><td className={tableStyles.numeric}>{figure(result.databaseMs, 'ms')}</td><td /></>}>
        {samples.map((sample, index) => <tr key={index}>
          <th scope="row" className={tableStyles.identity}>{t('Měření {0}', index + 1)}</th>
          <td className={tableStyles.numeric}>{figure(sample, 'ms')}</td>
          <td className={tableStyles.numeric}>{figure(result?.databaseSamples[index] ?? null, 'ms')}</td>
          <td className={styles.wide}><span className={styles.bar} aria-hidden="true"><i style={{ width: `${sample / slowest * 100}%` }} /></span></td>
        </tr>)}
      </FinanceTable></div>
    </SettingsBody>
  </>;
}
