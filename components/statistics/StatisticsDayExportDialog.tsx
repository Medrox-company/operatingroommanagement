import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FileDown, Sheet, X } from 'lucide-react';
import { tr } from '../../lib/i18n/translate';
import styles from './statistics-export-dialog.module.css';

export function StatisticsDayExportDialog({ date, canExport, onDateChange, onExport, error }: {
  date: string;
  canExport: boolean;
  onDateChange: (date: string) => void;
  onExport: (format: 'pdf' | 'csv') => void;
  error: string | null;
}) {
  return <Dialog.Portal>
    <Dialog.Overlay className={['timeline-popup-overlay', styles.overlay].join(' ')} />
    <Dialog.Content className={['timeline-popup-panel', 'statistics-module', styles.dialog, styles.dayDialog].join(' ')}>
      <header className={['app-dialog-header', styles.head].join(' ')}>
        <Dialog.Title className={styles.title}>{tr('Export dne')}</Dialog.Title>
        <Dialog.Close className={['app-dialog-close', styles.close].join(' ')} aria-label={tr('Zavřít export')}><X size={18} aria-hidden="true" /></Dialog.Close>
        <Dialog.Description className={styles.lead}>{tr('Sály, souhrn dne, časové metriky a chybná zadání v jednom souboru.')}</Dialog.Description>
      </header>
      <div className={styles.body}>
        <div className={styles.fields}>
          <label><span>{tr('Vybraný den')}</span><input type="date" value={date} onChange={event => onDateChange(event.target.value)} /></label>
        </div>
        {error && <p role="alert" className={styles.dayError}>{tr(error)}</p>}
      </div>
      <footer className={['app-dialog-footer', styles.foot].join(' ')}>
        <button type="button" className={styles.secondary} disabled={!canExport} onClick={() => onExport('csv')}><Sheet size={16} aria-hidden="true" />{tr('Stáhnout CSV')}</button>
        <button type="button" className={styles.primary} disabled={!canExport} onClick={() => onExport('pdf')}><FileDown size={16} aria-hidden="true" />{tr('Tisk / Uložit PDF')}</button>
      </footer>
    </Dialog.Content>
  </Dialog.Portal>;
}
