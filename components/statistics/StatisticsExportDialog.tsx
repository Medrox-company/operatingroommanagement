'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useEffect, useId, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, FileJson, FileText, LoaderCircle, Sheet, X } from 'lucide-react';
import type { OperatingRoom } from '../../types';
import { fetchNotificationsLog, fetchStatusHistory, getDatabaseHospitalId, type StatusHistoryProgress } from '../../lib/db';
import { downloadStatisticsCsv } from '../../lib/statistics-csv';
import { openStatisticsPrintReport } from '../../lib/statistics-print';
import { buildStatisticsPeriodExport, exportDateRange, statisticsExportOperationalDate, statisticsExportProgress, type StatisticsExportPreset } from '../../lib/statistics-export';
import { ExportRangeCalendar, pickCustomRange } from './ExportRangeCalendar';
import { StatisticsPreloader } from './StatisticsPreloader';
import styles from './statistics-export-dialog.module.css';

export interface StatisticsExportDialogProps {
  open: boolean;
  onClose: () => void;
  rooms: OperatingRoom[];
  hospitalId: string | null;
  hospitalName?: string;
  excludeShortPhases: boolean;
}
const initialProgress = (): StatusHistoryProgress => ({ loaded: 0, total: null, complete: false });
type ExportData = ReturnType<typeof buildStatisticsPeriodExport>;
const choices: Array<{ value: StatisticsExportPreset; label: string }> = [
  { value: 'day', label: 'Den' }, { value: 'week', label: 'Týden' }, { value: 'month', label: 'Měsíc' },
  { value: 'year', label: 'Rok' }, { value: 'custom', label: 'Vlastní období' },
];
/** Popisky výstupů; pořadí odpovídá tomu, co se v provozu používá nejčastěji. */
const outputs = [
  { format: 'pdf', name: 'PDF', action: 'PDF / tisk', Icon: FileText,
    content: 'Kompaktní grafy vytížení podle rozpisu, samostatné hodiny, podíl a časové vytížení ÚPS, fáze, výkonnost a provozní upozornění včetně pozdních příchodů.' },
  { format: 'csv', name: 'CSV', action: 'Stáhnout CSV', Icon: Sheet, content: 'Souhrny a navíc podrobné záznamy pro tabulkový procesor.' },
  { format: 'json', name: 'JSON', action: 'Stáhnout JSON', Icon: FileJson, content: 'Souhrny a navíc podrobné záznamy pro další zpracování.' },
] as const;
const steps = ['Období', 'Načtení záznamů', 'Soubor'];
const formatDate = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });

function downloadJson(data: ExportData) {
  const blob = new Blob([JSON.stringify(data.json, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${data.metadata.filename}.json`;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function StatisticsExportDialog({ open, onClose, rooms, hospitalId, hospitalName, excludeShortPhases }: StatisticsExportDialogProps) {
  useAppLanguage();
  const id = useId();
  const [preset, setPreset] = useState<StatisticsExportPreset>('month');
  const [anchor, setAnchor] = useState(() => statisticsExportOperationalDate());
  const [from, setFrom] = useState(() => statisticsExportOperationalDate());
  const [to, setTo] = useState(() => statisticsExportOperationalDate());
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{ scope: string; run: number; value: ExportData } | null>(null);
  const [historyProgress, setHistoryProgress] = useState<StatusHistoryProgress>(initialProgress);
  const [notificationProgress, setNotificationProgress] = useState<StatusHistoryProgress>(initialProgress);
  const request = useRef(0);
  const opener = useRef<HTMLElement | null>(null);
  const scope = JSON.stringify([hospitalId, preset, anchor, from, to, excludeShortPhases]);
  const scopeRef = useRef({ scope, open, hospitalId });
  scopeRef.current = { scope, open, hospitalId };
  const ready = open && data?.scope === scope && data.run === request.current ? data.value : null;
  const progress = statisticsExportProgress(historyProgress, notificationProgress, !!ready);
  let range: ReturnType<typeof exportDateRange> | null = null;
  let dateError: string | null = null;
  try { range = exportDateRange(preset, anchor, from, to); } catch (cause) {
    dateError = cause instanceof Error ? cause.message : 'Vyberte platné období.';
  }

  useEffect(() => {
    request.current += 1;
    setData(null); setBusy(false); setError(null);
    setHistoryProgress(initialProgress()); setNotificationProgress(initialProgress());
    return () => { request.current += 1; };
  }, [open, scope]);

  const close = () => { request.current += 1; setBusy(false); setData(null); onClose(); };
  const prepare = async () => {
    if (!range || !hospitalId || busy) return;
    const expectedScope = scope;
    const expectedHospital = hospitalId;
    const run = ++request.current;
    const active = () => request.current === run && scopeRef.current.open && scopeRef.current.scope === expectedScope
      && scopeRef.current.hospitalId === expectedHospital && getDatabaseHospitalId() === expectedHospital;
    setError(null); setData(null); setBusy(true);
    setHistoryProgress(initialProgress()); setNotificationProgress(initialProgress());
    try {
      if (!active()) throw new Error('Zdravotnické zařízení se změnilo. Otevřete export znovu.');
      const generatedAt = new Date();
      const upper = new Date(range.end.getTime() - 1);
      // No cache/31/370-day truncation. Earlier starts AND later closing phases
      // can prove a KPI endpoint inside the requested historical interval.
      const [history, notifications] = await Promise.all([
        fetchStatusHistory({ all: true, toDate: generatedAt, onProgress: value => { if (active()) setHistoryProgress(value); } }),
        fetchNotificationsLog({ all: true, fromDate: range.start, toDate: upper,
          onProgress: value => { if (active()) setNotificationProgress(value); } }),
      ]);
      if (!active()) return;
      if (history === null || notifications === null) {
        throw new Error(history === null ? 'Nepodařilo se načíst úplnou historii sálů. Zkuste načtení znovu.' : 'Nepodařilo se načíst úplný záznam notifikací. Zkuste načtení znovu.');
      }
      const prepared = buildStatisticsPeriodExport({ history, notifications, rooms, range,
        hospitalId: expectedHospital, hospitalName, excludeShortPhases, generatedAt });
      if (!active()) return;
      setData({ scope: expectedScope, run, value: prepared });
    } catch (cause) {
      if (request.current === run && scopeRef.current.open && scopeRef.current.scope === expectedScope) {
        setError(cause instanceof Error ? cause.message : 'Export se nepodařilo připravit.');
      }
    } finally {
      if (request.current === run && scopeRef.current.scope === expectedScope) setBusy(false);
    }
  };
  const exportFile = (format: 'csv' | 'json' | 'pdf') => {
    if (!ready || !open || !scopeRef.current.open || scopeRef.current.scope !== scope
      || data?.scope !== scope || data.run !== request.current || !hospitalId || getDatabaseHospitalId() !== hospitalId) {
      setData(null); setError('Zdravotnické zařízení nebo období se změnilo. Načtěte export znovu.'); return;
    }
    try {
      if (format === 'json') downloadJson(ready);
      else if (format === 'pdf') openStatisticsPrintReport(ready.report, ready.metadata);
      else downloadStatisticsCsv(ready.csvReport, { ...ready.metadata,
        hospitalName: ready.metadata.hospitalName?.replace(/^([\s]*[=+\-@])/, "'$1") });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Soubor se nepodařilo otevřít.'); }
  };

  const problem = error || dateError;
  const step = ready ? 2 : busy ? 1 : 0;
  const pick = (day: string) => {
    if (preset !== 'custom') { setAnchor(day); return; }
    // Rozdělaný výběr platí, jen dokud ho nezmění datové pole.
    const next = pickCustomRange(picked === from && picked === to ? picked : null, day);
    setFrom(next.from); setTo(next.to); setPicked(next.start);
  };

  return <Dialog.Root open={open} onOpenChange={next => { if (!next) close(); }}><Dialog.Portal>
    <Dialog.Overlay className={['timeline-popup-overlay', styles.overlay].join(' ')} />
    <Dialog.Content className={['timeline-popup-panel', 'statistics-module', styles.dialog].join(' ')}
      onOpenAutoFocus={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
      onCloseAutoFocus={event => { event.preventDefault(); if (opener.current?.isConnected) opener.current.focus({ preventScroll: true }); }}>
      <header className={['app-dialog-header', styles.head].join(' ')}>
        <div className={styles.heading}>
          <p className={styles.crumb}>{tr("Statistiky")}{hospitalName ? <> <span aria-hidden>›</span> {hospitalName}</> : null}</p>
          <Dialog.Title className={styles.title}>{tr("Export období")}</Dialog.Title>
        </div>
        <ol className={styles.steps}>{steps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} data-done={index < step || undefined}>
          <span aria-hidden>{index < step ? <Check size={12} /> : index + 1}</span>{tr(label)}</li>)}</ol>
        <button type="button" className={['app-dialog-close', styles.close].join(' ')} onClick={close} aria-label={tr("Zavřít export")}><X size={18} aria-hidden /></button>
        <Dialog.Description className={styles.lead}>{tr("Kompletní historické statistiky zařízení. Vyberte období, načtěte záznamy a pak otevřete výstup.")}</Dialog.Description>
      </header>

      <div className={styles.body}>
        <fieldset disabled={busy} className={styles.period}>
          <legend className={styles.srOnly}>{tr("Rozsah exportu")}</legend>
          <div className={styles.presets}>{choices.map(choice => <label key={choice.value}>
            <input type="radio" name={`${id}-period`} value={choice.value} checked={preset === choice.value} onChange={() => setPreset(choice.value)} />
            <span>{tr(choice.label)}</span></label>)}</div>
          <div className={styles.fields}>
            {preset === 'custom' ? <>
              <label htmlFor={`${id}-from`}><span>{tr("Od (včetně)")}</span><input id={`${id}-from`} type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
              <label htmlFor={`${id}-to`}><span>{tr("Do (včetně)")}</span><input id={`${id}-to`} type="date" value={to} min={from} onChange={event => setTo(event.target.value)} /></label>
            </> : <label htmlFor={`${id}-anchor`}><span>{tr(preset === 'day' ? 'Vybraný den' : preset === 'week' ? 'Den ve vybraném týdnu' : preset === 'month' ? 'Den ve vybraném měsíci' : 'Den ve vybraném roce')}</span>
              <input id={`${id}-anchor`} type="date" value={anchor} onChange={event => setAnchor(event.target.value)} /></label>}
          </div>
          <ExportRangeCalendar preset={preset} anchor={preset === 'custom' ? from : anchor}
            range={range} today={statisticsExportOperationalDate()} onPick={pick} />
        </fieldset>

        <div className={styles.result}>
          <dl className={styles.summary}>
            <div><dt>{tr("Od")}</dt><dd>{range ? formatDate(range.from) : '–'}</dd></div>
            <div><dt>{tr("Do (včetně)")}</dt><dd>{range ? formatDate(range.to) : '–'}</dd></div>
            <div><dt>{tr("Provozních dnů")}</dt><dd>{range ? range.days.length.toLocaleString(getAppLocale()) : '–'}</dd></div>
            <div><dt>{tr("Filtr fází ≥ 1 min")}</dt><dd>{tr(excludeShortPhases ? 'zapnutý' : 'vypnutý')}</dd></div>
          </dl>

          <div className={styles.status} data-state={problem ? 'error' : ready ? 'ready' : busy ? 'busy' : 'idle'}>
            {problem ? <p role="alert">{tr(problem)}</p> : null}
            {busy || ready ? <div role="status" aria-live="polite">
              <StatisticsPreloader compact progress={progress} label={tr(ready ? 'Export připraven' : historyProgress.complete && notificationProgress.complete ? 'Připravuji souhrny…' : 'Načítám všechny záznamy…')}
                hint={ready ? t('Ve zvoleném období: události {0}, notifikace {1}.', ready.sourceHistoryCount, ready.sourceNotificationCount) : tr("Počet zahrnuje také podpůrné záznamy před i po období potřebné pro správné párování.")} />
            </div> : problem ? null : <p>{tr("Záznamy se načtou až po stisku tlačítka Připravit export. Výstupy se pak odemknou.")}</p>}
          </div>

          <table className={styles.outputs}>
            <caption className={styles.srOnly}>{tr("Výstupy exportu")}</caption>
            <thead><tr><th scope="col">{tr("Formát")}</th><th scope="col">{tr("Co obsahuje")}</th><th scope="col">{tr("Výstup")}</th></tr></thead>
            <tbody>{outputs.map(({ format, name, action, content, Icon }) => <tr key={format}>
              <th scope="row"><Icon size={16} aria-hidden /><span>{name}</span></th>
              <td>{tr(content)}</td>
              <td><button type="button" className={styles.output} disabled={!ready || busy} onClick={() => exportFile(format)}>{tr(action)}</button></td>
            </tr>)}</tbody>
          </table>

          <ul className={styles.notes}>
            <li>{tr("Europe/Prague · provozní den 07:00 až 07:00 následujícího dne. Týden začíná v pondělí.")}</li>
            <li>{tr("Filtr fází nemění párování výkonů ani upozornění.")}</li>
            <li>{tr("Dřívější změny rozpisu a sazeb nejsou archivované: vytížení a referenční náklady používají uloženou konfiguraci. Budoucí dny se do vytížení nezapočítávají. Aktuální stav sálů do PDF nevstupuje.")}</li>
          </ul>
        </div>
      </div>

      <footer className={['app-dialog-footer', styles.foot].join(' ')}>
        <p>{range ? <b>{range.from === range.to ? formatDate(range.from) : `${formatDate(range.from)} – ${formatDate(range.to)}`}</b> : null}</p>
        <button type="button" className={styles.secondary} onClick={close}>{tr("Zavřít")}</button>
        {busy ? <button type="button" className={styles.secondary} onClick={() => { request.current += 1; setBusy(false); setData(null); }}><LoaderCircle size={15} className={styles.spin} aria-hidden />{tr("Zrušit načítání")}</button>
          : <button type="button" className={ready ? styles.secondary : styles.primary} disabled={!range || !hospitalId} onClick={() => void prepare()}>{tr(error ? 'Zkusit znovu' : ready ? 'Načíst znovu' : 'Připravit export')}</button>}
      </footer>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
