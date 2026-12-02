'use client';

import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import styles from './overview-table.module.css';

type Column = { label: string; numeric?: boolean; rowHeading?: boolean };
type Row = { id: string; cells: React.ReactNode[]; selected?: boolean; color?: string; chart?: { value: number; max: number; color?: string; column?: number } };

/** Presentation only. All values and actions are supplied by the statistics module. */
export function OverviewTable({ title, columns, rows, note, visual, headingIcon, className = '', emptyText = 'Bez historických dat' }: {
  title: string;
  className?: string;
  columns: Column[];
  rows: Row[];
  note?: string;
  visual?: React.ReactNode;
  headingIcon?: React.ReactNode;
  emptyText?: string;
}) {
  useAppLanguage();
  const rowHeading = Math.max(0, columns.findIndex(column => column.rowHeading));
  return <section className={`${styles.panel} ${className}`} aria-label={tr(title)}>
    <div className={styles.scroll} role="region" aria-label={tr(title)} tabIndex={0}>
      <table className={styles.table}>
        <caption>{headingIcon ? <div className={styles.captionTitle}>{headingIcon}<strong>{tr(title)}</strong></div> : <strong>{tr(title)}</strong>}{visual && <div className={styles.visual}>{visual}</div>}</caption>
        <thead><tr>{columns.map((column, index) => <th scope="col" key={index} className={column.numeric ? styles.numeric : undefined}>{tr(column.label)}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} data-selected={row.selected || undefined}>
          {row.cells.map((cell, index) => index === rowHeading
            ? <th scope="row" key={index}>{cell}</th>
            : <td key={index} className={columns[index]?.numeric ? styles.numeric : undefined}
                style={index === row.cells.length - 1 && row.color ? { '--overview-value-color': row.color } as React.CSSProperties : undefined}>{row.chart && index === (row.chart.column ?? row.cells.length - 1) ? <span className={styles.chartValue}>
                <span className={styles.track} aria-hidden="true"><span style={{ width: `${row.chart.max > 0 && Number.isFinite(row.chart.value) ? Math.max(0, Math.min(100, row.chart.value / row.chart.max * 100)) : 0}%`, background: row.chart.color ?? 'var(--color-primary)' }} /></span>
                <span>{cell}</span>
              </span> : cell}</td>)}
        </tr>)}{rows.length === 0 && <tr><td className={styles.empty} colSpan={columns.length}>{tr(emptyText)}</td></tr>}</tbody>
      </table>
    </div>
    {note && <p className={styles.note}>{tr(note)}</p>}
  </section>;
}
