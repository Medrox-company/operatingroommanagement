'use client';
import React from 'react';
import { AlertTriangle, Download, FileJson, Info, Loader2, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale } from '../../../lib/i18n/language';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import type { DatabasePanelProps } from '../DatabasePanel';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { SettingsBar, SettingsBody, SettingsDialog, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

const RESETS = [
  { mode: 'operational' as const, name: 'Smazat provozní data', tag: 'Doporučeno', icon: Trash2, action: 'Smazat provozní data',
    removed: ['Historie změn stavů sálů', 'Rozpisy operací a směn', 'Log notifikací'], kept: ['Operační sály — zachovány, runtime stav resetován', 'Personál, oddělení, workflow statusy — zachovány'] },
  { mode: 'full' as const, name: 'Kompletní reset', tag: 'Příprava pro jiné zařízení', icon: AlertTriangle, action: 'Kompletní reset databáze',
    removed: ['Všechna provozní data (jako výše)', 'Všechny operační sály', 'Personál, oddělení a jejich sub-oddělení', 'Workflow statusy, kontakty managementu'], kept: ['Uživatelské účty a moduly — zachovány'] },
];
const list = (items: string[]) => <ul className={styles.list}>{items.map(item => <li key={item}>{tr(item)}</li>)}</ul>;

export function DatabaseView({ isAdmin, onRequestReset, lastResult, exportLoading, exportMessage, onExport, importFile, importPreview, importError, onImportFile, onRequestImport, onClearImport, summary }: DatabasePanelProps & { importError: string | null; summary: React.ReactNode }) {
  return <>
    <SettingsBar crumb="Administrace databáze" title="Zálohy a správa dat" />
    <SettingsBody section="database" label="Administrace databáze" sideLabel="Souhrn databáze" side={<>
      <SideCard icon={Info} title="Než začne ostrý provoz">
        <p className={controls.hint}>{tr('Aplikace nyní funguje v testovacím režimu. Než začne produkční sběr dat v konkrétním zařízení, doporučujeme smazat aktuální provozní data. Data sbíraná v produkci zůstanou uložena — reset můžete kdykoliv provést znovu.')}</p>
      </SideCard>
      {importPreview && <SideCard icon={FileJson} title="Vybraná záloha" text={importFile?.name}>
        <dl>
          <div><dt>{tr('Tabulek')}</dt><dd>{number(importPreview.tableCount)}</dd></div>
          <div><dt>{tr('Záznamů')}</dt><dd>{importPreview.totalRows.toLocaleString(getAppLocale())}</dd></div>
          <div><dt>{tr('Zařízení')}</dt><dd>{importPreview.hospital?.name || '—'}</dd></div>
          <div><dt>{tr('Vytvořeno')}</dt><dd>{importPreview.exportedAt ? new Date(importPreview.exportedAt).toLocaleString(getAppLocale()) : '—'}</dd></div>
          <div><dt>{tr('Autor')}</dt><dd>{importPreview.exportedBy || '—'}</dd></div>
        </dl>
      </SideCard>}
      {summary}
      <SideNotes title="Bezpečnost" items={[
        { tone: 'warn', title: 'Mazání a obnovu nelze vrátit', text: 'Před mazáním i obnovou si stáhněte zálohu.' },
        { tone: 'info', title: 'Potvrzení textem', text: <>{tr('Potvrzovací texty:')} <code>{tr('SMAZAT DATA')}</code>, <code>{tr('OBNOVIT DATA')}</code></> },
        { tone: 'info', title: 'Záznam akce', text: 'Akce je zaznamenána s identitou přihlášeného administrátora.' },
      ]} />
    </>}>
      {!isAdmin ? <div className={financeStyles.status}><p>{tr('Administrace databáze je dostupná pouze pro administrátora.')}</p></div> : <>
        {lastResult?.success && <div className={financeStyles.status}><p role="status"><b>{tr('Operace dokončena')}</b> · {tr(lastResult.message)}</p></div>}
        {exportMessage && <div className={financeStyles.status}><p role={exportMessage.type === 'error' ? 'alert' : 'status'}>{tr(exportMessage.text)}</p></div>}
        {importError && <div className={financeStyles.status}><p role="alert">{tr(importError)}</p></div>}
        <div className={styles.table}><FinanceTable title="Záloha a obnova" note="Záloha je JSON soubor pro pozdější obnovu · hesla uživatelů neobsahuje." colSpan={4} isEmpty={false} emptyText=""
          head={<><th scope="col" className={tableStyles.identity}>{tr('Operace')}</th><th scope="col" className={rateStyles.text}>{tr('Co se stane')}</th><th scope="col" className={rateStyles.text}>{tr('Soubor')}</th><th scope="col" className={styles.run}>{tr('Akce')}</th></>}>
          <tr>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{tr('Exportovat databázi')}<small>{tr('Stáhnout zálohu')}</small></span></th>
            <td className={[rateStyles.text, styles.wrap].join(' ')}>{list(['Všechny tabulky v jednom JSON souboru', 'Automatické stažení do prohlížeče', 'Hesla uživatelů jsou vyloučena'])}</td>
            <td className={[rateStyles.text, styles.wrap].join(' ')}>{tr('Vytvoří se při exportu')}</td>
            <td className={styles.run}><button type="button" className={controls.secondary} disabled={exportLoading} onClick={onExport}>{exportLoading ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}{tr('Exportovat')}</button></td>
          </tr>
          <tr>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{tr('Obnovit ze zálohy')}<small>{tr('Nahrát JSON soubor')}</small></span></th>
            <td className={[rateStyles.text, styles.wrap].join(' ')}>{list(['Stávající data budou přepsána obsahem zálohy', 'Uživatelské účty zůstanou zachovány'])}</td>
            <td className={[rateStyles.text, styles.wrap].join(' ')}>{importFile
              ? <span className={styles.file}><FileJson size={15} aria-hidden="true" /><span>{importFile.name}</span><button type="button" onClick={onClearImport} aria-label={tr('Odebrat soubor')}><X size={14} aria-hidden="true" /></button></span>
              : <label className={styles.pick}><Upload size={14} aria-hidden="true" />{tr('Vybrat soubor')}<input type="file" accept="application/json,.json" onChange={event => onImportFile(event.target.files?.[0] ?? null)} /></label>}</td>
            <td className={styles.run}><button type="button" className={controls.secondary} disabled={!importFile || !importPreview} onClick={onRequestImport}><RotateCcw size={15} aria-hidden="true" />{tr('Obnovit data')}</button></td>
          </tr>
        </FinanceTable></div>
        <div className={styles.table}><FinanceTable title="Mazání dat" note="Každá operace se potvrzuje zadáním textu a nelze ji vrátit." colSpan={4} isEmpty={false} emptyText=""
          head={<><th scope="col" className={tableStyles.identity}>{tr('Operace')}</th><th scope="col" className={rateStyles.text}>{tr('Smaže se')}</th><th scope="col" className={rateStyles.text}>{tr('Zůstane zachováno')}</th><th scope="col" className={styles.run}>{tr('Akce')}</th></>}>
          {RESETS.map(({ mode, name, tag, icon: Icon, action, removed, kept }) => <tr key={mode}>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{tr(name)}<small>{tr(tag)}</small></span></th>
            <td className={[rateStyles.text, styles.wrap].join(' ')}>{list(removed)}</td>
            <td className={[rateStyles.text, styles.wrap].join(' ')}>{list(kept)}</td>
            <td className={styles.run}><button type="button" className={[controls.secondary, styles.danger].join(' ')} aria-label={tr(action)} onClick={() => onRequestReset(mode)}><Icon size={15} aria-hidden="true" />{tr(mode === 'full' ? 'Kompletní reset' : 'Smazat data')}</button></td>
          </tr>)}
        </FinanceTable></div>
      </>}
    </SettingsBody>
  </>;
}

/** Potvrzení mazání nebo obnovy opsáním textu. */
export function ConfirmDataDialog({ kind, preview, confirmText, onConfirmTextChange, loading, result, onConfirm, onClose }: {
  kind: 'operational' | 'full' | 'import';
  preview?: { totalRows: number; tableCount: number; hospital?: { name?: string | null } } | null;
  confirmText: string;
  onConfirmTextChange: (value: string) => void;
  loading: boolean;
  result: { success: boolean; message: string } | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const phrase = kind === 'import' ? 'OBNOVIT DATA' : 'SMAZAT DATA';
  const title = kind === 'import' ? 'Obnovit data ze zálohy' : kind === 'full' ? 'Kompletní reset databáze' : 'Smazání provozních dat';
  const text = kind === 'import' ? 'Stávající obsah databáze bude smazán a nahrazen daty ze zálohy. Uživatelské účty zůstanou zachovány.'
    : kind === 'full' ? 'Smažete veškerá data kromě uživatelských účtů. Opravdu pokračovat?' : 'Smažete historii, rozpisy a notifikace. Konfigurace zůstane zachována. Opravdu pokračovat?';
  const ready = !loading && !result?.success && confirmText === phrase;
  return <SettingsDialog crumb="Administrace databáze" title={tr(title)} busy={loading} onClose={onClose} onSubmit={() => { if (ready) onConfirm(); }} footer={<>
    <p>{tr('Tuto akci nelze vrátit')}</p>
    <button type="button" className={styles.dialogSecondary} disabled={loading} onClick={onClose}>{tr(result?.success ? 'Zavřít' : 'Zrušit')}</button>
    {!result?.success && <button type="submit" className={styles.dialogDanger} disabled={!ready}>{loading ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : kind === 'import' ? <RotateCcw size={15} aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}{tr(kind === 'import' ? 'Obnovit nyní' : 'Smazat nyní')}</button>}
  </>}>
    <p className={styles.lead}>{tr(text)}</p>
    {preview && <dl className={styles.facts}>
      <div><dt>{tr('Tabulek v záloze')}</dt><dd>{number(preview.tableCount)}</dd></div>
      <div><dt>{tr('Celkem záznamů')}</dt><dd>{preview.totalRows.toLocaleString(getAppLocale())}</dd></div>
      <div><dt>{tr('Zdroj')}</dt><dd>{preview.hospital?.name || '—'}</dd></div>
    </dl>}
    <label className={styles.formField}><span>{t('Pro potvrzení zadejte přesně: {0}', phrase)}</span><input type="text" autoComplete="off" value={confirmText} disabled={loading || !!result?.success} onChange={event => onConfirmTextChange(event.target.value)} /></label>
    {result && <p className={styles.result} role={result.success ? 'status' : 'alert'} data-error={!result.success || undefined}>{tr(result.message)}</p>}
  </SettingsDialog>;
}
