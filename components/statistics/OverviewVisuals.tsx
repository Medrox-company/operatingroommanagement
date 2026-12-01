'use client';

import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import styles from './overview-visuals.module.css';

/** Graphs supplement the exact, accessible values in the adjacent tables. */
export function CapacityVisual({ value, active, total }: { value: number | null; active: number; total: number }) {
  useAppLanguage();
  const percent = value == null ? 0 : Math.max(0, Math.min(100, value));
  return <div className={styles.capacity}>
    <div className={styles.dial}>
      <svg viewBox="0 0 240 150" aria-hidden="true">
        <path d="M 24 120 A 96 96 0 0 1 216 120" fill="none" stroke="var(--stats-ghost)" strokeWidth="13" strokeLinecap="round" />
        <path d="M 24 120 A 96 96 0 0 1 216 120" fill="none" stroke="var(--color-primary)" strokeWidth="13" strokeLinecap="round" pathLength="100" strokeDasharray={`${percent} 100`} opacity=".8" />
        {[0,25,50,75,100].map(n => {const a = Math.PI + n / 100 * Math.PI; return <circle key={n} cx={120 + Math.cos(a)*78} cy={120 + Math.sin(a)*78} r="2" fill="var(--stats-muted)" />;})}
      </svg>
      <div className={styles.dialLabel}><strong>{value == null ? '—' : `${value} %`}</strong><span>{tr('Vytížení sálů')}</span></div>
    </div>
    <div className={styles.capacityLegend}><span className={styles.eyebrow}>{tr('Sály v provozu')}</span><strong>{active} <span>/ {total}</span></strong><div className={styles.roomMarks} aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} data-active={i < active} />)}</div></div>
  </div>;
}

export function PhaseCompositionVisual({ phases }: { phases: { label: string; percent: number; color: string }[] }) {
  useAppLanguage();
  const sum = phases.reduce((n,p)=>n + Math.max(0,p.percent),0);
  let offset = 0;
  return <div className={styles.composition}>
    <div className={styles.donut}>
      <svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="70" fill="none" stroke="var(--stats-ghost)" strokeWidth="17" />
        {phases.map(p=>{const share = sum ? Math.max(0,p.percent)/sum*100 : 0; const start=offset; offset+=share; return <circle key={p.label} cx="90" cy="90" r="70" fill="none" stroke={p.color} strokeWidth="17" pathLength="100" strokeDasharray={`${Math.max(0,share-.7)} ${100-Math.max(0,share-.7)}`} strokeDashoffset={-start} transform="rotate(-90 90 90)" opacity=".8" />;})}
      </svg>
      <div className={styles.donutLabel}><strong>{sum ? '100 %' : '—'}</strong><span>{tr('Podíl času')}</span></div>
    </div>
    <div className={styles.legend}>{phases.map(p=><div key={p.label}><i style={{background:p.color}} aria-hidden="true"/><span>{tr(p.label)}</span><strong>{p.percent} %</strong></div>)}</div>
  </div>;
}

export function OverviewColumns({ items }: { items: { t: string; v: number }[] }) {
  const peak=Math.max(1,...items.map(d=>d.v));
  return <div className={styles.columns} aria-hidden="true">
    <div className={styles.gridLines}><i/><i/><i/></div>
    {items.map((d,i)=><div className={styles.column} key={i}><span>{Math.round(d.v*10)/10}</span><i style={{height:`${Math.max(0,d.v)/peak*100}%`}}/><small>{tr(d.t)}</small></div>)}
  </div>;
}
