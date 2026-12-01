
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import { ChartNoAxesCombined } from 'lucide-react';
import { Cell, Pie, PieChart } from 'recharts';

interface OverviewRow {
  operations: number;
  isRunning: boolean;
  isPaused: boolean;
  isEmergency: boolean;
  phases: { stepIndex: number; name: string; color: string; ms: number }[];
}
interface Props {
  rows: OverviewRow[];
  totals: { operations: number; occupiedMinutes: number; workingMinutes: number; utilizationPct: number; utilizationAvailable?: boolean };
}
const duration = (minutes: number) => {
  const rounded = Math.round(minutes);
  return rounded >= 60 ? `${Math.floor(rounded / 60)} h ${rounded % 60} min` : `${rounded} min`;
};

/** Read-only overview of the same all-room daily measurements used by Statistics. */
export function TimelineDayOverview({ rows, totals }: Props) {
  useAppLanguage();
  const utilizationAvailable = totals.workingMinutes > 0 && totals.utilizationAvailable !== false;
  const byPhase = new Map<number, { name: string; color: string; ms: number }>();
  for (const row of rows) {
    for (const phase of row.phases) {
      if (!Number.isFinite(phase.ms) || phase.ms <= 0) continue;
      const previous = byPhase.get(phase.stepIndex);
      byPhase.set(phase.stepIndex, { name: phase.name, color: phase.color, ms: (previous?.ms ?? 0) + phase.ms });
    }
  }
  const phases = [...byPhase.entries()].sort(([a], [b]) => a - b).map(([stepIndex, phase]) => ({ stepIndex, ...phase }));
  const measuredMinutes = phases.reduce((sum, phase) => sum + phase.ms, 0) / 60000;
  const metrics = [
    { label: 'Cyklů dnes', value: totals.operations },
    { label: 'Probíhá', value: rows.filter(row => row.isRunning && !row.isPaused).length },
    { label: 'Pozastaveno', value: rows.filter(row => row.isPaused).length },
    { label: 'Stav nouze', value: rows.filter(row => row.isEmergency).length },
  ];

  return (
    <aside className="timeline-day-overview" aria-label={tr("Přehled dne pro všechny sály")}>
      <header className="timeline-overview-heading">
        <div><h2>{tr("Přehled dne")}</h2><p>{tr("Všechny sály · dnes")}</p></div>
        <ChartNoAxesCombined size={19} strokeWidth={1.5} aria-hidden="true" />
      </header>

      <section className="timeline-overview-card timeline-overview-capacity" aria-label={tr("Využití pracovní kapacity")}>
        <h3>{tr("Využití pracovní kapacity")}</h3>
        <p className="timeline-overview-number">{tr(utilizationAvailable ? totals.utilizationPct : '—')}{tr(utilizationAvailable && <span>%</span>)}</p>
        <dl className="timeline-overview-capacity-values">
          <div><dt>{tr("Obsazeno ve směnách")}</dt><dd>{tr(utilizationAvailable ? duration(totals.occupiedMinutes) : '—')}</dd></div>
          <div><dt>{tr("Kapacita směn")}</dt><dd>{tr(totals.workingMinutes > 0 ? duration(totals.workingMinutes) : 'Nenastavena')}</dd></div>
        </dl>
      </section>

      <section className="timeline-overview-card" aria-label={tr("Naměřený čas fází")}>
        <h3>{tr("Naměřený čas fází")}</h3>
        {tr(phases.length > 0 ? <>
          <div className="timeline-overview-chart">
            <div aria-hidden="true">
              <PieChart width={132} height={132}>
                <Pie data={phases} dataKey="ms" nameKey="name" cx={61} cy={61} innerRadius={43} outerRadius={58}
                  startAngle={90} endAngle={-270} paddingAngle={phases.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}>
                  {tr(phases.map(phase => <Cell key={phase.stepIndex} fill={phase.color} fillOpacity={0.35} />))}
                </Pie>
              </PieChart>
            </div>
            <div><strong>{tr(duration(measuredMinutes))}</strong><span>{tr("celkem")}</span></div>
          </div>
          <dl className="timeline-overview-phases">
            {tr(phases.map(phase => <div key={phase.stepIndex}>
              <dt><span style={{ backgroundColor: phase.color }} aria-hidden="true" />{tr(phase.name)}</dt>
              <dd>{tr(duration(phase.ms / 60000))}</dd>
            </div>))}
          </dl>
        </> : <p className="timeline-overview-empty">{tr("Zatím bez naměřených fází.")}</p>)}
      </section>

      <dl className="timeline-overview-metrics">
        {tr(metrics.map(metric => <div className="timeline-overview-card" key={metric.label}><dt>{tr(metric.label)}</dt><dd>{tr(metric.value)}</dd></div>))}
      </dl>
    </aside>
  );
}
