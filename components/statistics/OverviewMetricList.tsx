import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import type { BarItem } from './AppCharts';
import { OverviewTable } from './OverviewTable';
import styles from './overview-metric-list.module.css';

export function OverviewMetricList({ title, items, ranked = false, emptyText }: {
  title: string;
  items: BarItem[];
  ranked?: boolean;
  emptyText: string;
}) {
  useAppLanguage();
  const columns = [
    ...(ranked ? [{ label: 'Pořadí', numeric: true }] : []),
    { label: ranked ? 'Operační sál' : 'Obor', rowHeading: true },
    { label: 'Výkony', numeric: true },
  ];
  return <OverviewTable className={styles.compact} title={title} columns={columns} emptyText={emptyText}
    rows={items.map((item, index) => ({
      id: `${item.label}-${index}`,
      color: item.color,
      cells: [
        ...(ranked ? [index + 1] : []),
        item.sub ? <>{tr(item.label)}<small className={styles.sub}>{tr(item.sub)}</small></> : tr(item.label),
        tr(item.display ?? item.value.toLocaleString(getAppLocale())),
      ],
    }))} />;
}
