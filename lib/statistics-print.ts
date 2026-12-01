import { localizePrintHtml } from './i18n/html';
import { getAppLocale } from './i18n/language';
import { t } from './i18n/translate';
import type { StatisticsReportTimeline } from './statistics-day-report';
/** Supplied black 1.png logo, optimized to 256px with transparency preserved.
 * Embedded for offline printing; only trusted static brand data is used.
 * SHA-256: 19b08f83e2738212c3b965248333b19c03413335e34d47542056e81657b8a6e3. */
export const OPERATINGROOM_REPORT_LOGO = 'data:image/png;base64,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';

export interface StatisticsReportMetric {
  label: string;
  value: string | number;
  detail?: string;
}

export interface StatisticsReportChartPoint {
  label: string;
  /** A missing denominator is deliberately not a measured zero. */
  value: number | null;
  color?: string;
  detail?: string;
  /** Measured share of the original total, even on continued charts. */
  sharePercent?: number;
  median?: number | null;
  p90?: number | null;
  sampleCount?: number;
  partial?: boolean;
}

export interface StatisticsReportChart {
  kind: 'bars' | 'line' | 'donut' | 'columns' | 'stacked';
  unit: '%' | 'h' | 'min' | 'Kč' | '';
  points: StatisticsReportChartPoint[];
  maxValue?: number;
  /** Monthly performance uses the same statistical marks as the app. */
  columnTrend?: { scale: { top: number; ticks: readonly number[] } | null };
  description?: string;
}

export interface StatisticsReportRoomPhases {
  name: string;
  operations: number | null;
  phases: readonly { label: string; color: string; milliseconds: number }[];
}

export interface StatisticsReportSection {
  title: string;
  description?: string;
  view?: string;
  /** `wrap`: slova se v buňce nedělí (words), nebo se text nezalamuje vůbec (none). */
  columns: Array<{ label: string; align?: 'left' | 'right'; width?: string; wrap?: 'words' | 'none' }>;
  rows: Array<Array<string | number>>;
  emptyMessage?: string;
  /** Empty columns and rows intentionally make this a chart-only section. */
  chart?: StatisticsReportChart;
  roomPhaseCharts?: readonly StatisticsReportRoomPhases[];
  /** Start a deliberately separated overview on fresh paper, not in preview. */
  startNewPage?: boolean;
}

export interface StatisticsReport {
  /** Committed view of a tab with selectable sections. */
  view?: string;
  /** Explicit graphic summary; original sections remain the complete appendix. */
  layout?: 'dashboard';
  dashboard?: StatisticsReportSection[];
  context?: string;
  /** A tab's exact local date filter overrides the outer rolling-period label. */
  periodLabel?: string;
  /** Earliest operational-day boundary needed from the shared calendar history. */
  requiredHistoryFrom?: string;
  /** Compact paper presentation is opt-in; existing tab reports stay unchanged. */
  presentation?: 'compact';
  metrics: StatisticsReportMetric[];
  sections: StatisticsReportSection[];
  /** Optional complete list of CSV sections, in place of the print tables. */
  csvSections?: StatisticsReportSection[];
  timeline?: StatisticsReportTimeline;
}

export interface StatisticsReportMetadata {
  tabLabel: string;
  periodLabel: string;
  hospitalName?: string;
  generatedAt: Date;
  filename: string;
}

function escapeHtml(value: string | number): string {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function chartValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

const CHART_INDIGO = '#3f51b5';

function chartColor(value: unknown, fallback = '#0e7490'): string {
  return typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value : fallback;
}

function chartNumber(value: number, unit: StatisticsReportChart['unit']): string {
  if (value > 0 && unit === '%' && value < .05) return `<${(0.1).toLocaleString(getAppLocale())} %`;
  if (value > 0 && unit === 'h' && value < .005) return '<0,01 h';
  const number = value.toLocaleString(getAppLocale(), { maximumFractionDigits: unit === 'h' ? 2 : unit === 'Kč' ? 0 : 1 });
  return unit ? `${number} ${unit}` : number;
}

function chartShareLabel(point: StatisticsReportChartPoint): string {
  const share = chartValue(point.sharePercent);
  return share === null || share > 100 ? '' : chartNumber(share, '%');
}

function chartMaximum(chart: StatisticsReportChart): number {
  return chart.points.reduce((maximum, point) => Math.max(maximum, chartValue(point.value) ?? 0),
    Math.max(chart.unit === '%' ? 100 : 1, chartValue(chart.maxValue) ?? 0));
}

function renderReportColumns(chart: StatisticsReportChart, title: string, caption: string): string {
  const text = escapeHtml;
  const trend = chart.columnTrend;
  const points = chart.points.map(point => ({
    ...point, value: chartValue(point.value), median: chartValue(point.median),
    p90: chartValue(point.p90), count: chartValue(point.sampleCount) ?? 0,
  }));
  const weighted = points.reduce((total, point) => point.value === null ? total : {
    count: total.count + point.count, minutes: total.minutes + point.value * point.count,
  }, { count: 0, minutes: 0 });
  const reference = weighted.count > 0 ? chartValue(weighted.minutes / weighted.count) : null;
  const maximum = chartMaximum(chart);
  const scale = trend?.scale?.top ?? maximum;
  const getHeight = (value: number) => `${(Math.max(0, Math.min(value / scale, 1)) * 100).toFixed(3)}%`;
  const ticks = trend?.scale?.ticks ?? [...new Set([0, chart.unit === '' ? Math.ceil(maximum / 2) : maximum / 2, maximum])];
  const peakSamples = Math.max(1, ...points.map(point => point.count));
  const printableValue = (value: number | null) => value === null
    ? chart.unit === '%' ? 'Bez rozpisu' : 'Není údaj'
    : chartNumber(value, chart.unit);
  const span = (className: string, at: number) => `<i class="${className}" style="bottom:${getHeight(at)}"></i>`;
  const sampleText = (count: number) => count.toLocaleString(getAppLocale());
  const legend = trend ? `<ul class="chart-column-trend-legend">
    <li><i data-mark="average"></i>${t('Průměr')}</li><li><i data-mark="median"></i>${t('Medián')}</li>
    <li><i data-mark="p90"></i>${t('90. percentil')}</li>
    ${reference !== null ? `<li><i data-mark="mean"></i>${t('Průměr 12 měsíců')} <b>${text(printableValue(reference))}</b></li>` : ''}
    ${weighted.count > 0 ? `<li><i data-mark="samples"></i>${t('Měření')}</li>` : ''}
  </ul>` : '';
  const marks = points.map((point, index) => {
    const { value, median, p90, partial } = point;
    const fill = chartColor(point.color, CHART_INDIGO);
    const stem = value !== null && p90 !== null && p90 > value
      ? `<i class="chart-column-stem" style="bottom:${getHeight(value)};height:${getHeight(Math.min(p90, scale) - value)}"></i>` : '';
    const percentile = p90 === null ? '' : p90 > scale
      ? `<small class="chart-column-over">▲ ${text(chartNumber(p90, ''))}</small>`
      : span('chart-column-p90', p90);
    return `<li class="chart-column-slot">
      <span class="chart-column-plot" aria-hidden="true">${stem}
        ${value === null ? '<i class="chart-column-empty">—</i>' : `<i class="chart-column-bar${value === 0 ? ' is-zero' : ''}"${partial ? ' data-partial' : ''} style="height:${getHeight(value)};--bar-color:${fill}"></i>`}
        ${median !== null ? span('chart-column-median', median) : ''}${percentile}
      </span>
      <span class="chart-column-tick">${trend ? `<strong>${value === null ? '—' : text(chartNumber(value, ''))}</strong><small>${text(point.label)}</small>` : index + 1}</span>
      ${trend && point.count > 0 ? `<span class="chart-column-samples"><small>${text(sampleText(point.count))}</small><i aria-hidden="true" style="height:${(point.count / peakSamples * 3).toFixed(3)}mm"></i></span>` : ''}
    </li>`;
  }).join('');
  const labels = trend ? '' : `<ol class="chart-column-labels">${points.map((point, index) =>
    `<li><span class="chart-column-index">${index + 1}</span><span>${text(point.label)}</span><strong>${text(printableValue(point.value))}</strong>${point.detail ? `<small>${text(point.detail)}</small>` : ''}</li>`).join('')}</ol>`;
  return `<figure class="report-chart report-columns-chart${trend ? ' report-columns-trend' : ''}" aria-label="${text(title)}">${caption}${legend}
    <div class="chart-column-layout">
      <div class="chart-column-axis" aria-hidden="true">${ticks.map(value =>
        `<span style="bottom:${getHeight(value)}">${text(chartNumber(value, value === scale || !trend ? chart.unit : ''))}</span>`).join('')}</div>
      <div class="chart-column-body">
        <div class="chart-column-grid" aria-hidden="true">${ticks.map(value => span('chart-column-rule', value)).join('')}</div>
        <ol class="chart-column-slots" style="--column-count:${points.length}">${marks}</ol>
        ${trend && reference !== null ? `<div class="chart-column-grid chart-column-reference" aria-hidden="true">${span('chart-column-mean', reference)}</div>` : ''}
      </div>
    </div>
    ${trend && points.some(point => point.p90 !== null && point.p90 > scale) ? `<p class="chart-caption chart-column-note">${t('▲ 90. percentil nad měřítkem grafu.')}</p>` : ''}
    ${labels}
  </figure>`;
}

function renderStackSegment(fraction: number, color: string, label: string): string {
  return `<span class="chart-stack-segment" title="${escapeHtml(label)}" style="width:${(fraction * 100).toFixed(3)}%;--bar-color:${color}"></span>`;
}

function roomPhaseDuration(milliseconds: number): string {
  if (milliseconds < 60_000) return t('Méně než 1 min');
  const minutes = Math.round(milliseconds / 60_000);
  const hours = Math.floor(minutes / 60);
  if (!hours) return t('{0} min', minutes);
  const remainder = minutes % 60;
  return remainder ? t('{0} h {1} min', hours, remainder) : t('{0} h', hours);
}

function roomPhaseScale(longestMilliseconds: number) {
  if (!longestMilliseconds) return { maximum: 0, ticks: [] };
  const targetStep = longestMilliseconds / 5_000;
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1_800, 3_600, 7_200, 10_800, 14_400, 21_600, 43_200, 86_400];
  const step = steps.find(seconds => seconds >= targetStep) ?? Math.ceil(targetStep / 86_400) * 86_400;
  const intervals = Math.ceil(longestMilliseconds / (step * 1_000));
  const ticks = Array.from({ length: intervals + 1 }, (_, index) => {
    const seconds = index * step;
    const label = step % 3_600 === 0 ? t('{0} h', seconds / 3_600)
      : step % 60 === 0 ? t('{0} min', seconds / 60) : t('{0} s', seconds);
    return { label, fraction: index / intervals };
  });
  return { maximum: intervals * step * 1_000, ticks };
}

/** Use one absolute time scale and phase order across the printed room charts. */
function renderRoomPhaseCharts(section: StatisticsReportSection, index: number, periodLabel: string): string {
  const text = escapeHtml;
  const rooms = (section.roomPhaseCharts ?? []).map(room => {
    const phases = room.phases.filter(phase => Number.isFinite(phase.milliseconds) && phase.milliseconds > 0);
    return { ...room, phases, total: phases.reduce((sum, phase) => sum + phase.milliseconds, 0) };
  });
  const colors = new Map<string, string>();
  for (const room of rooms) {
    for (const phase of room.phases) if (!colors.has(phase.label)) colors.set(phase.label, chartColor(phase.color, CHART_INDIGO));
  }
  const labels = [...colors.keys()];
  const scale = roomPhaseScale(rooms.reduce((longest, room) => Math.max(longest, room.total), 0));
  const tickLabels = scale.ticks.map(({ label, fraction }) =>
    `<span class="room-phase-tick" style="left:${(fraction * 100).toFixed(3)}%">${text(label)}</span>`).join('');
  const guides = scale.ticks.map(({ fraction }) =>
    `<i class="chart-bar-guide" style="left:${(fraction * 100).toFixed(3)}%"></i>`).join('');
  const renderRoom = (room: (typeof rooms)[number]) => {
    const phases = room.phases.sort((a, b) => labels.indexOf(a.label) - labels.indexOf(b.label));
    const phaseLabel = (phase: (typeof phases)[number]) => `${phase.label} · ${roomPhaseDuration(phase.milliseconds)}`;
    const segments = phases.map(phase => renderStackSegment(phase.milliseconds / scale.maximum, colors.get(phase.label)!, phaseLabel(phase))).join('');
    return `<li class="room-phase-row">
      <strong class="room-phase-name">${text(room.name)}</strong>
      <div class="room-phase-mark" role="img" aria-label="${text(phases.map(phaseLabel).join(', ') || 'Bez naměřených fází')}">
        <span aria-hidden="true">${guides}</span><span class="chart-stack-fill" aria-hidden="true">${segments}</span>
      </div>
      <strong class="room-phase-total"><span class="room-phase-sr">Celkový čas fází </span>${room.total > 0 ? text(roomPhaseDuration(room.total)) : '<span class="room-phase-missing" title="Bez naměřených fází">—</span>'}</strong>
      <strong class="room-phase-count"><span class="room-phase-sr">Zahájené výkony </span>${text(chartValue(room.operations)?.toLocaleString(getAppLocale()) ?? '—')}</strong>
    </li>`;
  };
  const pageSize = 18;
  const pageCount = Math.max(1, Math.ceil(rooms.length / pageSize));
  const pages: string[] = [];
  for (let page = 0; page < pageCount; page++) {
    const start = page * pageSize;
    const pageRooms = rooms.slice(start, start + pageSize);
    const phasesOnPage = new Set(pageRooms.flatMap(room => room.phases.map(phase => phase.label)));
    const legend = labels.filter(label => phasesOnPage.has(label)).map(label =>
      `<li><i aria-hidden="true" style="background:${colors.get(label)}"></i>${text(label)}</li>`).join('');
    pages.push(`<section class="report-section room-phase-sheet${pageRooms.length ? ' report-new-page' : ''}">
      <header class="room-phase-header">
        <div class="room-phase-heading">
          <h2><span class="section-number">${String(index + 1).padStart(2, '0')}</span>${text(section.title)}</h2>
          <span>${text(periodLabel)}${pageCount > 1 ? ` · ${start + 1}–${start + pageRooms.length} / ${rooms.length}` : ''}</span>
        </div>
        ${pageRooms.length && section.description ? `<p class="section-note">${text(section.description)}</p>` : ''}
        ${legend ? `<ul class="room-phase-legend" aria-label="Fáze">${legend}</ul>` : ''}
      </header>
      ${pageRooms.length ? `<figure class="room-phase-comparison">
        <figcaption class="room-phase-axis">
          <span>Operační sál</span>
          ${tickLabels ? `<span class="room-phase-scale">${tickLabels}</span>` : '<span class="room-phase-scale room-phase-missing">Bez naměřených fází</span>'}
          <span class="room-phase-total">Celkový čas fází</span>
          <span class="room-phase-count">Zahájené výkony</span>
        </figcaption>
        <ul class="room-phase-list">${pageRooms.map(renderRoom).join('')}</ul>
      </figure>` : '<p class="empty">Žádné sály k zobrazení.</p>'}
    </section>`);
  }
  return pages.join('');
}

/** Every plotted point has an escaped label and value. Geometry and colors are
 * constrained locally; no source text is treated as markup or CSS. */
function renderReportChart(chart: StatisticsReportChart, title: string,
  { paired = false, showPointValues = true, fillTrend = false } = {}): string {
  const text = escapeHtml;
  const values = chart.points.map(point => chartValue(point.value));
  const unit = chart.unit;
  const missing = unit === '%' ? 'Bez rozpisu' : 'Není údaj';
  const maximum = chartMaximum(chart);
  const label = (value: number | null) => value === null ? missing : chartNumber(value, unit);
  const caption = chart.description ? `<figcaption class="chart-caption">${text(chart.description)}</figcaption>` : '';
  const keepTogether = chart.points.length <= 18 ? ' report-chart--keep' : '';
  const hasDataTable = chart.kind === 'line' && !showPointValues;
  if (!chart.points.length || ((hasDataTable || chart.columnTrend) && values.every(value => value === null))) {
    return `<figure class="report-chart" aria-label="${text(title)}">${caption}<p class="chart-empty">Pro vybrané období nejsou k dispozici údaje pro graf.</p></figure>`;
  }
  if (chart.kind === 'stacked') {
    const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    const marks = total > 0 && Number.isFinite(total) ? chart.points.map((point, index) => {
      const value = values[index];
      return value ? renderStackSegment(value / total, chartColor(point.color, CHART_INDIGO), `${point.label} · ${label(value)}`) : '';
    }).join('') : '';
    return `<figure class="report-chart" aria-label="${text(title)}">${caption}<div class="chart-stacked-mark" aria-hidden="true"><span class="chart-stack-fill">${marks}</span></div></figure>`;
  }
  // A busy composition is more legible as directly labelled bars than a pie
  // with many indistinguishable slices; never group away recorded categories.
  if (chart.kind === 'donut' && chart.points.length > 7) return renderReportChart({ ...chart, kind: 'bars' }, title, { paired, showPointValues });

  if (chart.kind === 'donut') {
    const sum = values.reduce<number>((total, value) => total + (value ?? 0), 0);
    const total = Number.isFinite(sum) ? sum : 0;
    const complete = values.every(value => value !== null);
    const colors = ['#0e7490', '#2563eb', '#d97706', '#9d174d', '#64748b'];
    const radius = 62;
    const circumference = 2 * Math.PI * radius;
    const centerValue = total > 0 ? chartNumber(total, unit) : '—';
    const centerCaption = t(total > 0 ? complete ? 'CELKEM' : 'ZNÁMÉ HODNOTY' : 'BEZ NAMĚŘENÝCH DAT');
    const centerSize = Math.min(21, Math.round(150 / centerValue.length));
    const captionSize = Math.min(10, Math.round(147 / centerCaption.length));
    let offset = 0;
    const marks = total > 0 ? chart.points.map((point, index) => {
      const value = values[index] ?? 0;
      if (!value) return '';
      const length = value / total * circumference;
      const mark = `<circle cx="90" cy="90" r="${radius}" fill="none" stroke="${point.color ? chartColor(point.color) : colors[index % colors.length]}" stroke-width="23" stroke-dasharray="${length.toFixed(4)} ${circumference.toFixed(4)}" stroke-dashoffset="${(-offset).toFixed(4)}" transform="rotate(-90 90 90)"><title>${text(`${point.label}: ${label(values[index])}`)}</title></circle>`;
      offset += length;
      return mark;
    }).join('') : '';
    const legend = chart.points.map((point, index) => {
      const share = chartShareLabel(point);
      return `<li><span class="chart-key" style="background:${point.color ? chartColor(point.color) : colors[index % colors.length]}" aria-hidden="true"></span><span class="chart-legend-label">${text(point.label)}</span><strong>${text(label(values[index]))}</strong>${point.detail ? `<small${share ? ' class="chart-legend-detail"' : ''}>${text(point.detail)}</small>` : ''}${share ? `<small class="chart-share chart-legend-share">${text(share)}</small>` : ''}</li>`;
    }).join('');
    return `<figure class="report-chart report-donut-chart" aria-label="${text(title)}">${caption}<svg class="chart-donut-mark" viewBox="0 0 180 180" role="img" aria-label="${text(title)}"><title>${text(title)}</title><circle cx="90" cy="90" r="${radius}" fill="none" stroke="#e8edf3" stroke-width="23"/>${marks}<text x="90" y="90" text-anchor="middle" fill="#17233f" font-family="Arial,sans-serif" font-size="${centerSize}" font-weight="700">${text(centerValue)}</text><text x="90" y="109" text-anchor="middle" fill="#64748b" font-family="Arial,sans-serif" font-size="${captionSize}">${text(centerCaption)}</text></svg><ul class="chart-legend">${legend}</ul></figure>`;
  }

  if (chart.kind === 'columns') return renderReportColumns(chart, title, caption);

  if (chart.kind === 'bars') {
    const axis = `<div class="chart-bar-axis" aria-hidden="true"><span class="chart-bar-ticks"><span>0</span><span>${text(chartNumber(maximum, unit))}</span></span></div>`;
    return `<figure class="report-chart report-bar-chart${keepTogether}" aria-label="${text(title)}">${caption}${axis}${chart.points.map((point, index) => {
      const value = values[index];
      const width = ((value ?? 0) / maximum * 100).toFixed(3);
      const share = chartShareLabel(point);
      const valueMarkup = `<strong class="chart-bar-value${value === null ? ' chart-missing' : ''}">${text(label(value))}</strong>`;
      const metrics = share ? `<span class="chart-bar-metrics">${valueMarkup}<small class="chart-share">${text(share)}</small></span>` : valueMarkup;
      const bar = value === null ? '' : `<i class="chart-bar-fill${value === 0 ? ' is-zero' : ''}" style="width:${width}%;--bar-color:${chartColor(point.color, CHART_INDIGO)}"></i>`;
      return `<div class="chart-bar-row"><span class="chart-bar-label">${text(point.label)}</span><span class="chart-bar-mark" aria-hidden="true"><i class="chart-bar-guide" style="left:50%"></i>${bar}</span>${metrics}${point.detail ? `<span class="chart-bar-detail">${text(point.detail)}</span>` : ''}</div>`;
    }).join('')}</figure>`;
  }

  const width = paired ? 430 : 700;
  const height = paired ? 185 : 145;
  const left = Math.max(47, chartNumber(maximum, unit).length * 7 + 12);
  const right = 16;
  const top = 12;
  const bottom = 32;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const x = (index: number) => left + (chart.points.length > 1 ? index / (chart.points.length - 1) : .5) * plotWidth;
  const y = (value: number) => top + (1 - value / maximum) * plotHeight;
  const segments: string[][] = [];
  let segment: string[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (segment.length) segments.push(segment);
      segment = [];
    } else segment.push(`${x(index).toFixed(3)},${y(value).toFixed(3)}`);
  });
  if (segment.length) segments.push(segment);
  const intervals = Math.min(chart.points.length - 1, paired ? 3 : 6);
  const tickIndexes = intervals > 0
    ? new Set(Array.from({ length: intervals + 1 }, (_, index) => Math.round(index * (chart.points.length - 1) / intervals)))
    : new Set([0]);
  const grid = [0, .5, 1].map(fraction => `<line x1="${left}" y1="${y(maximum * fraction).toFixed(3)}" x2="${width - right}" y2="${y(maximum * fraction).toFixed(3)}" stroke="#dbe2ec" stroke-width="1"/><text x="${left - 8}" y="${(y(maximum * fraction) + 4).toFixed(3)}" text-anchor="end" fill="#475569" font-size="12">${text(chartNumber(maximum * fraction, unit))}</text>`).join('');
  const ticks = chart.points.map((point, index) => tickIndexes.has(index)
    ? `<text x="${x(index).toFixed(3)}" y="${height - 9}" text-anchor="${chart.points.length === 1 ? 'middle' : index === 0 ? 'start' : index === chart.points.length - 1 ? 'end' : 'middle'}" fill="#475569" font-size="12">${text(point.label)}</text>` : '').join('');
  const connected = segments.filter(points => points.length > 1);
  const area = fillTrend ? connected.map(points => {
    const baseline = y(0).toFixed(3);
    const firstX = points[0].split(',')[0];
    const lastX = points[points.length - 1].split(',')[0];
    return `<polygon points="${firstX},${baseline} ${points.join(' ')} ${lastX},${baseline}" fill="#e0f0f4"/>`;
  }).join('') : '';
  const lines = connected.map(points => `<polyline points="${points.join(' ')}" fill="none" stroke="#0e7490" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  const dots = chart.points.map((point, index) => values[index] === null ? '' : `<circle cx="${x(index).toFixed(3)}" cy="${y(values[index]!).toFixed(3)}" r="3" fill="${chartColor(point.color)}"><title>${text(`${point.label}: ${label(values[index])}`)}</title></circle>`).join('');
  return `<figure class="report-chart report-line-chart" aria-label="${text(title)}">${caption}<svg class="chart-line-mark" viewBox="0 0 ${width} ${height}" role="img" aria-label="${text(title)}" focusable="false"><title>${text(title)}</title>${area}${grid}${lines}${dots}${ticks}</svg>${showPointValues ? `<div class="chart-point-values">${chart.points.map((point, index) => `<span><span class="chart-point-label">${text(point.label)}</span><strong${values[index] === null ? ' class="chart-missing"' : ''}>${text(label(values[index]))}</strong>${point.detail ? `<small>${text(point.detail)}</small>` : ''}</span>`).join('')}</div>` : ''}</figure>`;
}

/** A named landscape page follows the portrait report. The entire header
 * repeats if there are more room rows than fit on one sheet. */
function renderDayTimeline(timeline: StatisticsReportTimeline, metadata: StatisticsReportMetadata): string {
  const text = escapeHtml;
  const metrics = timeline.metricColumns ?? [];
  const columnCount = 2 + metrics.length;
  const percent = (value: number) => `${Number.isFinite(value) ? Math.max(0, Math.min(100, value)).toFixed(5) : 0}%`;
  const look = (pattern: string | undefined) => {
    if (pattern === 'pause') return ' is-pause';
    if (pattern === 'clean') return ' is-clean';
    return pattern === 'uncertain' ? ' is-uncertain' : '';
  };
  const place = (span: { left: number; width: number }) => `left:${percent(span.left)};width:${percent(Math.min(span.width, 100 - span.left))}`;
  const hourLines = timeline.ticks.slice(1, -1).map(tick => `<i class="timeline-gridline${tick.midnight ? ' is-midnight' : ''}" style="left:${percent(tick.at)}" aria-hidden="true"></i>`).join('');
  const ticks = timeline.ticks.map((tick, i, all) => `<span class="timeline-tick${i === 0 ? ' is-first' : i === all.length - 1 ? ' is-last' : tick.midnight ? ' is-midnight' : i % 2 ? ' is-minor' : ''}" style="left:${percent(tick.at)}">${text(tick.label)}</span>`).join('');
  return `<article class="day-timeline-page" aria-label="Průběh dne">
    <table class="day-timeline-table">
      <colgroup><col class="timeline-room-column"><col>${metrics.map(() => '<col class="timeline-metric-column">').join('')}</colgroup>
      <thead>
        <tr><th colspan="${columnCount}" class="timeline-heading">
          <p class="eyebrow">Operační sály · Statistický report</p>
          <h2>Průběh dne</h2>
          <p class="timeline-context">${[metadata.hospitalName, metadata.periodLabel].filter(Boolean).map(text).join(' · ')}</p>
          <p class="timeline-context"><span>Skutečné časy výkonů, fáze a pauzy.</span>${timeline.ticks.some(tick => tick.midnight) ? ' <span>Svislá čára u 00:00 odděluje následující den.</span>' : ''}${timeline.repeatedHour ? ' <span>Při změně času označují písmena a a b první a druhý výskyt stejné hodiny.</span>' : ''}</p>
          <ul class="timeline-legend">${timeline.legend.map(item => `<li><i class="timeline-key${look(item.pattern)}" style="--mark:${chartColor(item.color)}" aria-hidden="true"></i>${text(item.label)}</li>`).join('')}</ul>
        </th></tr>
        <tr class="timeline-axis"><th scope="col">Operační sál</th><th scope="col"><div class="timeline-ticks">${ticks}</div></th>${metrics.map(({ label, unit }) => `<th scope="col" class="timeline-metric-heading">${text(label)} <small>${text(unit)}</small></th>`).join('')}</tr>
      </thead>
      <tbody>${timeline.rooms.length ? timeline.rooms.map(room => `<tr>
        <th scope="row" class="timeline-room"><strong>${text(room.name)}</strong><small>${text(room.schedule)}</small></th>
        <td class="timeline-cell"><div class="timeline-track">${hourLines}
          ${room.working ? `<i class="timeline-working" style="${place(room.working)}" aria-hidden="true"></i>` : ''}
          ${room.cycles.length ? room.cycles.map(cycle => `<span class="timeline-cycle${look(cycle.pattern)}" style="${place(cycle)}" title="${text(cycle.label)}"></span>`).join('') : '<span class="timeline-empty">Bez výkonu</span>'}
          ${room.phases.map(phase => `<span class="timeline-phase${look(phase.pattern)}" style="${place(phase)};--mark:${chartColor(phase.color)}" title="${text(phase.label)}"></span>`).join('')}
        </div></td>
        ${metrics.map(({ key }) => `<td class="timeline-metric">${text(room.metrics?.[key]?.toLocaleString(getAppLocale()) ?? '—')}</td>`).join('')}
      </tr>`).join('') : `<tr><td colspan="${columnCount}" class="empty">Žádné sály k zobrazení.</td></tr>`}</tbody>
    </table>
  </article>`;
}

/** Standalone paper-first document. No app styles, hidden overflow, dark tokens,
 * interactive chart dependency, remote resources or interpolated markup. */
export function buildStatisticsPrintHtml(report: StatisticsReport, metadata: StatisticsReportMetadata): string {
  const text = escapeHtml;
  const fullDay = report.view === 'all';
  const compactNumber = report.presentation === 'compact' ? new Intl.NumberFormat(getAppLocale(), { maximumFractionDigits: 3 }) : null;
  const expandedCompactMetrics = report.presentation === 'compact' && report.metrics.length >= 5 && report.metrics.length <= 6;
  const dashboardSections = report.layout === 'dashboard' ? report.dashboard ?? [] : [];
  const dashboardCharts = new Set(dashboardSections.map(section => section.chart).filter(Boolean));
  const detailSections = dashboardSections.length
    ? report.sections.flatMap(section => {
      if (!section.chart || !dashboardCharts.has(section.chart)) return [section];
      if (section.columns.length > 0) {
        // A table featured with its own chart keeps the data here and plots it once.
        return [dashboardSections.includes(section) ? { ...section, chart: undefined } : section];
      }
      // Per-point time/count evidence belongs in exact lookup tables, not in
      // three lines under every bar in the executive graphic summary.
      if (!section.chart.points.some(point => point.detail)) return [];
      const chart = section.chart;
      return [{ ...section, chart: undefined,
        columns: [{ label: 'Ukazatel / sál' }, { label: 'Hodnota', align: 'right' as const }, { label: 'Podrobnosti' }],
        rows: chart.points.map(point => [point.label, chartValue(point.value) === null
          ? chart.unit === '%' ? 'Bez rozpisu' : 'Není údaj'
          : chartNumber(point.value!, chart.unit), point.detail ?? '']),
      }];
    })
    : report.sections;
  const hasCharts = [...report.sections, ...dashboardSections].some(section => section.chart);
  const hasRoomPhaseCharts = detailSections.some(section => section.roomPhaseCharts);
  const numericText = (value: string | number): string => text(compactNumber && typeof value === 'number' && Number.isFinite(value) ? compactNumber.format(value) : value);
  const generated = metadata.generatedAt.toLocaleString(getAppLocale(), { dateStyle: 'long', timeStyle: 'short' });
  const reportSnapshot = fullDay ? 'Report zachycuje statistiky vybraného provozního dne v okamžiku vytvoření.'
    : report.layout === 'dashboard' ? 'Report zachycuje statistiky vybraného období v okamžiku vytvoření.'
    : 'Report zachycuje data a filtry vybrané záložky v okamžiku vytvoření.';
  // Only bounded adjacent summaries share a row. Long tables stay in normal
  // document flow, with their own repeated headers and natural page breaks.
  const canPair = (section: StatisticsReportSection): boolean => !section.startNewPage
    && !section.roomPhaseCharts
    && section.title.length <= 100
    && (section.description?.length ?? 0) <= 220
    && section.columns.length <= 3 && section.rows.length <= 7
    && section.columns.every(column => column.label.length <= 60)
    && (section.chart ? section.chart.points.length > 0 && section.chart.points.length <= 7 : section.rows.length > 0)
    && section.rows.every(row => row.every(cell => String(cell).length <= 90))
    && (!section.chart || (section.columns.length === 0 && section.rows.length === 0
      && (section.chart.description?.length ?? 0) <= 180
      && section.chart.points.every(point => point.label.length <= (section.chart!.kind === 'line' ? 12 : 70) && (point.detail?.length ?? 0) <= 110)));
  const columnClass = (column: StatisticsReportSection['columns'][number]): string => {
    const names = [column.align === 'right' && 'numeric', column.wrap === 'words' && 'whole-words', column.wrap === 'none' && 'one-line'].filter(Boolean);
    return names.length ? ` class="${names.join(' ')}"` : '';
  };
  const renderColumnWidths = (columns: StatisticsReportSection['columns']): string => {
    if (columns.length < 4) return '';
    const weights = columns.map((column, index) => index === 0 ? 1.8 : column.align === 'right' ? 1 : 1.5);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    const explicitWidths = columns.map(column => {
      const value = column.width?.match(/^([1-9]\d?(?:\.\d+)?)%$/)?.[1];
      return value ? Number(value) : 0;
    });
    const explicitTotal = explicitWidths.reduce((sum, width) => sum + width, 0);
    const adjustableWeight = weights.reduce((sum, weight, i) => explicitWidths[i] ? sum : sum + weight, 0);
    return `<colgroup>${weights.map((weight, i) => {
      const width = explicitTotal > 0 && explicitTotal < 100 && adjustableWeight > 0
        ? explicitWidths[i] || (100 - explicitTotal) * weight / adjustableWeight
        : 100 * weight / totalWeight;
      return `<col style="width:${width.toFixed(3)}%">`;
    }).join('')}</colgroup>`;
  };
  const renderSection = (section: StatisticsReportSection, index: number, paired = false) => {
    if (section.roomPhaseCharts) return renderRoomPhaseCharts(section, index, metadata.periodLabel);
    const stackedPoints = section.chart?.kind === 'stacked' ? section.chart.points : [];
    const rows = section.rows.map((row, rowIndex) => {
      const point = stackedPoints[rowIndex];
      const swatch = point ? `<span class="chart-key chart-table-key" style="background:${chartColor(point.color, CHART_INDIGO)}" aria-hidden="true"></span>` : '';
      const cells = section.columns.map((column, columnIndex) => `<td${columnClass(column)}>${columnIndex === 0 ? swatch : ''}${numericText(row[columnIndex] ?? '')}</td>`);
      return `<tr>${cells.join('')}</tr>`;
    }).join('');
    return `
    <section class="report-section${section.startNewPage ? ' report-new-page' : paired ? ' report-section--half' : ''}">
      <h2><span class="section-number">${String(index + 1).padStart(2, '0')}</span>${text(section.title)}</h2>
      ${section.description ? `<p class="section-note">${text(section.description)}</p>` : ''}
      ${section.chart ? renderReportChart(section.chart, section.title, { paired, showPointValues: !section.rows.length }) : ''}
      ${section.chart && !section.columns.length && !section.rows.length ? '' : `<table>
        ${renderColumnWidths(section.columns)}
        <thead><tr>${section.columns.map(column => `<th scope="col"${columnClass(column)}>${text(column.label)}</th>`).join('')}</tr></thead>
        <tbody>${rows || `<tr><td colspan="${Math.max(1, section.columns.length)}" class="empty">${text(section.emptyMessage ?? 'Pro vybraný filtr nejsou k dispozici žádné záznamy.')}</td></tr>`}</tbody>
      </table>`}
    </section>`;
  };
  const sectionBlocks: string[] = [];
  for (let index = 0; index < detailSections.length; index++) {
    const section = detailSections[index];
    const next = detailSections[index + 1];
    if (next && canPair(section) && canPair(next)) {
      sectionBlocks.push(`<div class="report-pair">${renderSection(section, index, true)}${renderSection(next, index + 1, true)}</div>`);
      index++;
    } else sectionBlocks.push(renderSection(section, index));
  }
  const sections = sectionBlocks.join('');
  // Keep data order and a common scale across continuation cards.
  const dashboardBlocks = dashboardSections.flatMap(section => {
    const source = section.chart;
    if (!source) return [section];
    const chart = source.kind === 'donut' && source.points.length > 7 ? { ...source, kind: 'bars' as const } : source;
    if ((chart.kind !== 'bars' && chart.kind !== 'columns') || chart.points.length <= 18) {
      return chart === source ? [section] : [{ ...section, chart }];
    }
    const chunkSize = 12;
    const maxValue = chartMaximum(chart);
    const chunks: StatisticsReportSection[] = [];
    for (let start = 0; start < chart.points.length; start += chunkSize) chunks.push({ ...section,
      title: `${section.title} (${start + 1}–${Math.min(start + chunkSize, chart.points.length)})`,
      chart: { ...chart, maxValue, points: chart.points.slice(start, start + chunkSize) } });
    return chunks;
  });
  const lead = dashboardBlocks.find(section => section.chart?.kind === 'line');
  const composition = dashboardBlocks.filter(section => section.chart?.kind === 'donut');
  const pair = composition.length === 2 && composition.every(section =>
    section.title.length <= 100 && (section.description?.length ?? 0) <= 320 &&
    section.chart?.points.every(point => point.label.length <= 70 && (point.detail?.length ?? 0) <= 90),
  ) ? composition : [];
  const renderDashboardCard = (section: StatisticsReportSection, paired = false) => {
    const chart = section.chart;
    const keep = section.title.length <= 110 && (section.description?.length ?? 0) <= 440 &&
      (!chart || (chart.points.length <= 18 && chart.points.every(point => point.label.length <= 110)));
    const hasLookup = chart?.kind === 'line' && report.sections.some(candidate =>
      candidate === section && section.columns.length > 0 && section.rows.length > 0);
    return `<section class="dashboard-card report-section${keep ? ' dashboard-card--keep' : ''}${paired ? ' report-section--half' : ''}${section === lead ? ' dashboard-lead' : ''}">
      <h2>${text(section.title)}</h2>
      ${section.description ? `<p class="section-note">${text(section.description)}</p>` : ''}
      ${chart ? renderReportChart(chart, section.title, { paired, showPointValues: !hasLookup, fillTrend: section === lead })
        : `<p class="chart-empty">${text(section.emptyMessage ?? 'Pro vybrané období nejsou k dispozici údaje pro graf.')}</p>`}
    </section>`;
  };
  const wideBlocks = dashboardBlocks.filter(section => section !== lead && !pair.includes(section));
  const allChartsEmpty = dashboardBlocks.length > 1 && dashboardBlocks.every(section => section.chart?.points.length === 0);
  const dashboardContent = allChartsEmpty
    ? '<section class="dashboard-card report-section dashboard-card--keep"><h2>Grafický souhrn</h2><p class="chart-empty">Pro vybrané období nejsou k dispozici údaje pro graf.</p></section>'
    : [
      lead ? renderDashboardCard(lead) : '',
      pair.length ? `<div class="report-pair dashboard-pair">${pair.map(section => renderDashboardCard(section, true)).join('')}</div>` : '',
      ...wideBlocks.map(section => renderDashboardCard(section)),
    ].join('');
  const dashboard = dashboardContent ? `<div class="report-dashboard">${dashboardContent}</div>` : '';

  return localizePrintHtml(`<!doctype html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text(metadata.filename)}</title>
<style>
  * { box-sizing: border-box; }
  html { color-scheme: light; background: #e8edf0; }
  body { margin: 0; color: #17233f; font: 9pt/1.4 Arial, Helvetica, sans-serif; font-variant-numeric: tabular-nums; }
  .report-toolbar { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 14px 24px; background: #17233f; color: #fff; font-size: 12px; }
  .report-toolbar p { margin: 0; }
  .report-toolbar small { display: block; margin-top: 3px; color: #cbd5e1; }
  .report-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  button { font: inherit; padding: 10px 16px; border: 1px solid #7b8aa5; border-radius: 6px; cursor: pointer; background: #fff; color: #17233f; }
  button.primary { background: #67e8f9; border-color: #67e8f9; }
  button:focus-visible { outline: 3px solid #06b6d4; outline-offset: 3px; }
  article { max-width: 210mm; margin: 20px auto; padding: 9mm 10mm; background: #f7f9fc; box-shadow: 0 3px 18px #17233f16; }
  .report-header { border-top: 3px solid #0e7490; border-bottom: 1px solid #cdd8df; padding-top: 4mm; padding-bottom: 3mm; margin-bottom: 4mm; break-inside: avoid; }
  .report-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 5mm; }
  .report-brand { display: flex; align-items: center; gap: 3mm; min-width: 0; flex: 1; }
  .report-logo { display: block; width: 40px; height: 36px; flex: 0 0 40px; object-fit: contain; }
  .report-identity { min-width: 0; }
  .eyebrow { margin: 0 0 1.5mm; color: #0e7490; font-size: 7pt; font-weight: 700; letter-spacing: .13em; text-transform: uppercase; }
  h1 { margin: 0; font-size: 20pt; font-weight: 700; line-height: 1.15; letter-spacing: -.025em; overflow-wrap: anywhere; }
  .metadata { display: grid; gap: 1mm; flex: 0 1 64mm; margin-top: 0; text-align: right; color: #475569; font-size: 7.5pt; line-height: 1.4; overflow-wrap: anywhere; }
  .metadata b { color: #17233f; }
  .context { margin: 3mm 0 0; padding: 2mm 3mm; border-left: 2px solid #0e7490; background: #edf3f5; font-size: 8pt; line-height: 1.4; white-space: pre-line; overflow-wrap: anywhere; }
  .metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid #d8e0eb; margin-bottom: 4mm; border-radius: 2px; background: #fff; overflow: hidden; break-inside: avoid; }
  .metric { min-width: 0; padding: 3mm; border-right: 1px solid #d8e0eb; }
  .metric:last-child { border-right: 0; }
  .metric-label { display: block; color: #475569; font-size: 7pt; font-weight: 600; line-height: 1.35; letter-spacing: .055em; text-transform: uppercase; }
  .metric-value { display: block; margin-top: 2mm; color: #0d656f; font-size: 19pt; font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; }
  .metric-detail { display: block; margin-top: 1.5mm; font-size: 7.2pt; line-height: 1.35; color: #475569; }
  .report-section { margin: 0 0 3mm; padding: 3mm; border: 1px solid #d8e0eb; border-radius: 2px; background: #fff; }
  .report-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: 3mm; margin-bottom: 3mm; break-inside: avoid; page-break-inside: avoid; }
  .report-pair .report-section { min-width: 0; margin-bottom: 0; }
  h2 { margin: 0 0 2.5mm; padding-bottom: 2mm; border-bottom: 1px solid #e1e8ed; font-size: 9pt; font-weight: 700; letter-spacing: .035em; line-height: 1.35; text-transform: uppercase; break-after: avoid; }
  .section-number { display: inline-block; margin-right: 2mm; color: #0e7490; font-size: 8pt; }
  .section-note { margin: 0 0 2.5mm; color: #475569; font-size: 7.5pt; line-height: 1.4; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8pt; line-height: 1.4; }
  thead { display: table-header-group; break-after: avoid; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th { padding: 2mm 1.6mm; border-top: 1px solid #cdd8df; border-bottom: 1px solid #aabac7; background: #f3f7f9; text-align: left; vertical-align: bottom; font-size: 7pt; font-weight: 600; line-height: 1.3; letter-spacing: .025em; text-transform: uppercase; overflow-wrap: anywhere; }
  td { padding: 2mm 1.6mm; border-bottom: 1px solid #e1e8ed; vertical-align: top; overflow-wrap: anywhere; white-space: pre-line; }
  tbody tr:nth-child(even) { background: #fafcfd; }
  tbody tr:last-child td { border-bottom: 0; }
  .numeric { text-align: right; }
  .whole-words, th.one-line, td.one-line { overflow-wrap: anywhere; }
  .empty { color: #475569; padding: 5mm 2mm; }
  .report-footer { margin-top: 4mm; padding-top: 2mm; border-top: 1px solid #cdd8df; font-size: 7pt; line-height: 1.4; color: #475569; }
  .report-footer strong { color: #17233f; font-size: 7.5pt; letter-spacing: .06em; }
  ${hasCharts || hasRoomPhaseCharts ? `
  .chart-bar-mark, .chart-stacked-mark, .room-phase-mark, .chart-column-grid:not(.chart-column-reference) { background: linear-gradient(#edf2f6, #f7f9fb); }
  .chart-column-bar, .chart-bar-fill, .chart-stack-segment {
    background-color: var(--bar-color);
    background-image: linear-gradient(180deg, color-mix(in srgb, var(--bar-color) 75%, #fff), var(--bar-color) 72%);
  }
  .chart-bar-mark, .chart-stacked-mark, .room-phase-mark { position: relative; display: block; min-width: 0; }
  .chart-bar-mark, .room-phase-mark { border-inline-start: 1px solid #a1afc2; border-inline-end: 1px solid #d5dfe8; }
  .chart-bar-guide { position: absolute; top: 0; bottom: 0; border-left: 1px solid #d5dfe8; }
  .chart-stack-fill { position: relative; display: flex; height: 100%; align-items: center; }
  .chart-stack-segment { flex-shrink: 0; height: 100%; }
  .chart-stack-segment:last-child { border-radius: 0 1.3mm 1.3mm 0; }
  ` : ''}
  ${hasCharts ? `
  .report-chart { margin: 0; }
  .report-chart--keep { break-inside: avoid; }
  .chart-caption { margin: 0 0 2mm; color: #475569; font-size: 8pt; line-height: 1.35; }
  .chart-empty { margin: 0; padding: 3mm 0; color: #475569; font-size: 8.5pt; }
  .report-bar-chart { --bar-columns: minmax(0, 1fr) minmax(0, 1.35fr) 22mm; --bar-gap: 3mm; }
  .chart-bar-axis, .chart-bar-row { display: grid; grid-template-columns: var(--bar-columns); align-items: center; gap: .7mm var(--bar-gap); }
  .chart-bar-axis { padding-bottom: 1mm; break-after: avoid; }
  .chart-bar-ticks { display: flex; grid-column: 2; justify-content: space-between; gap: .7mm; color: #475569; font-size: 7.5pt; line-height: 1.1; overflow-wrap: anywhere; }
  .chart-bar-ticks > :last-child { text-align: right; }
  .chart-bar-row { padding: 1.4mm 0; border-bottom: 1px solid #e5eaf1; break-inside: avoid; page-break-inside: avoid; }
  .chart-bar-label { min-width: 0; font-size: 9pt; line-height: 1.15; font-weight: 700; overflow-wrap: anywhere; }
  .chart-bar-mark { height: 3.4mm; }
  .chart-bar-fill { position: relative; display: block; height: 100%; border-radius: 0 1.3mm 1.3mm 0; }
  .chart-bar-fill.is-zero { min-width: .45mm; border-radius: 0 .45mm .45mm 0; }
  .chart-bar-value { text-align: right; font-size: 9pt; line-height: 1.15; overflow-wrap: anywhere; }
  .chart-bar-metrics { display: grid; justify-items: end; gap: .4mm; min-width: 0; }
  .chart-bar-detail { grid-column: 1 / -1; color: #475569; font-size: 8pt; line-height: 1.15; overflow-wrap: anywhere; }
  .chart-missing { color: #64748b; font-size: 8pt; font-weight: 400; }
  .chart-line-mark { display: block; width: 100%; height: auto; overflow: visible; break-inside: avoid; page-break-inside: avoid; }
  .chart-point-values { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1mm 4mm; padding-top: 1.5mm; font-size: 8pt; line-height: 1.3; }
  .chart-point-values > span { display: flex; flex-wrap: wrap; gap: 1mm 2mm; align-items: baseline; break-inside: avoid; page-break-inside: avoid; }
  .chart-point-label { color: #475569; overflow-wrap: anywhere; }
  .chart-point-values strong { margin-left: auto; }
  .chart-point-values small { flex-basis: 100%; color: #475569; font-size: 8pt; overflow-wrap: anywhere; }
  .report-section--half .chart-point-values { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .report-section--half .report-bar-chart { --bar-columns: minmax(0, 1.4fr) minmax(0, 1fr) 15mm; --bar-gap: 2mm; }
  .report-chart + table { margin-top: 3mm; }
  .chart-donut-mark { display: block; width: 36mm; height: 36mm; }
  .report-donut-chart { display: grid; grid-template-columns: 36mm minmax(0, 1fr); align-items: center; gap: 2mm; }
  .report-donut-chart .chart-caption { grid-column: 1 / -1; }
  .chart-legend { list-style: none; margin: 0; padding: 0; font-size: 7pt; line-height: 1.35; }
  .chart-legend li { display: grid; grid-template-columns: 2mm minmax(0, 1fr) auto; align-items: baseline; gap: 1mm; padding: 1.2mm 0; border-bottom: 1px solid #edf1f5; }
  .chart-legend li:last-child { border-bottom: 0; }
  .chart-key { width: 1.7mm; height: 1.7mm; display: inline-block; }
  .chart-table-key { margin-inline-end: 1.6mm; vertical-align: .1em; }
  .chart-stacked-mark { height: 6mm; overflow: hidden; }
  .chart-legend-label { overflow-wrap: anywhere; }
  .chart-legend strong { font-size: 7pt; white-space: nowrap; }
  .chart-legend small { grid-column: 2 / -1; color: #64748b; font-size: 6.8pt; }
  .chart-legend .chart-legend-detail { grid-column: 2; }
  .chart-legend .chart-legend-share { grid-area: 2 / 3; text-align: right; }
  .chart-bar-metrics .chart-share, .chart-legend .chart-share { color: #0d656f; font-size: 7pt; font-weight: 700; white-space: nowrap; }
  .report-columns-chart { --column-plot: 42mm; break-inside: avoid; }
  .report-columns-trend { --column-plot: 49mm; }
  .chart-column-layout { display: grid; grid-template-columns: 18mm minmax(0, 1fr); gap: 2mm; margin: 5mm 0 1mm; }
  .chart-column-axis { position: relative; height: var(--column-plot); color: #475569; font-size: 7.5pt; }
  .chart-column-axis span { position: absolute; right: 0; transform: translateY(50%); line-height: 1; }
  .chart-column-body { position: relative; min-width: 0; }
  .chart-column-grid { position: absolute; inset: 0 0 auto; height: var(--column-plot); pointer-events: none; }
  .chart-column-rule, .chart-column-mean { position: absolute; inset-inline: 0; border-top: 1px solid #d5dfe8; }
  .chart-column-rule:first-child { border-color: #a1afc2; }
  .chart-column-mean { border-color: #64748b; border-top-style: dashed; }
  .chart-column-slots { position: relative; display: grid; grid-template-columns: repeat(var(--column-count), minmax(0, 1fr)); list-style: none; padding: 0; margin: 0; text-align: center; }
  .chart-column-slot { min-width: 0; }
  .chart-column-plot { display: block; position: relative; height: var(--column-plot); }
  .chart-column-bar, .chart-column-p90, .chart-column-median, .chart-column-stem, .chart-column-empty, .chart-column-over { position: absolute; left: 50%; transform: translateX(-50%); }
  .chart-column-bar { bottom: 0; width: min(56%, 9mm); border-radius: 1.3mm 1.3mm 0 0; }
  .chart-column-bar[data-partial] { background-image: repeating-linear-gradient(135deg, var(--bar-color) 0 1mm, color-mix(in srgb, var(--bar-color) 72%, #fff) 1mm 1.8mm); }
  .chart-column-bar.is-zero { min-height: .45mm; border-radius: .45mm .45mm 0 0; }
  .chart-column-empty { bottom: 1mm; color: #64748b; font-size: 7.5pt; font-style: normal; }
  .chart-column-stem { width: .45mm; background: #8796ce; }
  .chart-column-p90, .chart-column-median { z-index: 1; background: #fff; transform: translate(-50%, 50%); }
  .chart-column-p90 { width: 2.4mm; height: 2.4mm; border: .45mm solid ${CHART_INDIGO}; border-radius: 50%; }
  .chart-column-median { width: min(46%, 7mm); height: 1.1mm; border: .28mm solid #17233f; border-radius: .7mm; }
  .chart-column-over { top: -2.4mm; border-radius: 1mm; padding: .2mm .8mm; background: ${CHART_INDIGO}; color: #fff; font-size: 6.5pt; line-height: 1.2; white-space: nowrap; }
  .chart-column-tick { display: grid; gap: .4mm; padding-top: 1.2mm; color: #475569; font-size: 7.5pt; line-height: 1.15; overflow-wrap: anywhere; }
  .chart-column-tick strong { color: #17233f; font-size: 8pt; }
  .chart-column-tick small { font-size: 7pt; }
  .chart-column-samples { position: relative; display: block; height: 7mm; margin-top: .8mm; line-height: 1; color: #475569; }
  .chart-column-samples small { font-size: 6.5pt; }
  .chart-column-samples i { position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); max-height: 3mm; min-height: .25mm; width: min(56%, 9mm); border-radius: .4mm; background: #bac4d4; }
  .chart-column-trend-legend { display: flex; flex-wrap: wrap; gap: 1mm 4mm; padding: 0; margin: 0; list-style: none; color: #475569; font-size: 7.5pt; }
  .chart-column-trend-legend li { display: flex; align-items: center; gap: 1mm; }
  .chart-column-trend-legend i { display: inline-block; width: 3.6mm; height: 2.4mm; flex: none; border-radius: .5mm; }
  .chart-column-trend-legend [data-mark='average'] { background: ${CHART_INDIGO}; }
  .chart-column-trend-legend [data-mark='median'] { height: 1.1mm; border: .28mm solid #17233f; }
  .chart-column-trend-legend [data-mark='p90'] { width: 2.4mm; border: .45mm solid ${CHART_INDIGO}; border-radius: 50%; }
  .chart-column-trend-legend [data-mark='mean'] { height: 0; border-top: .35mm dashed #64748b; border-radius: 0; }
  .chart-column-trend-legend [data-mark='samples'] { background: #bac4d4; }
  .chart-column-note { margin-top: 2mm; }
  .chart-column-labels { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1mm 3mm; margin: 1.5mm 0 0; padding: 0; list-style: none; font-size: 6.5pt; line-height: 1.25; }
  .chart-column-labels li { display: grid; grid-template-columns: 3mm minmax(0, 1fr) auto; gap: 1mm; align-items: baseline; overflow-wrap: anywhere; }
  .chart-column-index { color: #64748b; }
  .chart-column-labels strong { font-size: 7pt; }
  .chart-column-labels small { grid-column: 2 / -1; color: #64748b; font-size: 6.5pt; }
  ` : ''}
  ${dashboardSections.length ? `
  .report-dashboard { margin-bottom: 4mm; }
  .report-dashboard .dashboard-card { min-width: 0; padding: 3.5mm; }
  .dashboard-card--keep { break-inside: avoid; page-break-inside: avoid; }
  .dashboard-card:not(.dashboard-card--keep) .report-chart--keep { break-inside: auto; }
  .dashboard-card h2 { color: #17233f; }
  .dashboard-card .section-note { max-width: 88ch; overflow-wrap: anywhere; }
  .report-dashboard .dashboard-lead { border-top: 2px solid #0e7490; }
  .dashboard-lead .chart-line-mark { margin-top: 2mm; }
  .dashboard-card .report-bar-chart { --bar-columns: minmax(0, 1.24fr) minmax(0, 1.35fr) 23mm; }
  .dashboard-card .chart-bar-label, .dashboard-card .chart-bar-value { font-size: 8.5pt; }
  .report-dashboard .dashboard-card .chart-bar-detail { display: none; }
  .dashboard-card .chart-legend li { grid-template-columns: 2mm minmax(0, 1fr) minmax(0, 34%); }
  .dashboard-card .chart-legend strong { text-align: right; white-space: normal; overflow-wrap: anywhere; }
  .dashboard-card .chart-legend small { overflow-wrap: anywhere; }
  .dashboard-card .chart-column-labels { gap: 1.5mm 4mm; padding-top: 1.5mm; border-top: 1px solid #e1e8ed; font-size: 7.5pt; }
  .dashboard-card .chart-column-labels li { min-width: 0; padding-block: .7mm; break-inside: avoid; }
  .dashboard-pair .dashboard-card { margin-bottom: 0; }
  .dashboard-pair .report-donut-chart { grid-template-columns: 30mm minmax(0, 1fr); }
  .dashboard-pair .chart-donut-mark { width: 100%; height: auto; }
  .report-details-heading { margin: 5mm 0 3mm; break-inside: avoid; break-after: avoid; }
  .report-details-heading h2 { font-size: 12pt; border-bottom: 2px solid #0e7490; padding-bottom: 2mm; }
  .report-details-heading p { font-size: 8pt; color: #475569; }
  @media screen and (max-width: 370px) {
    .dashboard-pair .report-donut-chart { grid-template-columns: 24mm minmax(0, 1fr); }
    .dashboard-card .report-bar-chart { --bar-columns: minmax(0, 1.5fr) minmax(0, .8fr) 18mm; --bar-gap: 2mm; }
    .dashboard-card .chart-column-labels { grid-template-columns: minmax(0, 1fr); }
  }
  ` : ''}
  ${report.presentation === 'compact' ? `
  .compact-report { font-size: 9pt; line-height: 1.35; }
  .compact-report .report-header { margin-bottom: 4mm; padding-bottom: 3mm; }
  .compact-report h1 { font-size: 18pt; }
  .compact-report .eyebrow { margin-bottom: 1.5mm; }
  .compact-report .metadata { margin-top: 0; gap: 1mm; }
  .compact-report .context { margin-top: 3mm; padding: 2mm 3mm; font-size: 8pt; }
  .compact-report .metrics { margin-bottom: 4mm; }
  .compact-report .metric { padding: 2.5mm; }
  .compact-report .metric-value { margin-top: 1mm; font-size: 17pt; }
  .compact-report .report-section { margin-bottom: 4mm; }
  .compact-report h2 { margin-bottom: 2mm; font-size: 9pt; }
  .compact-report .section-note { margin-bottom: 2mm; }
  .compact-report table { font-size: 8pt; line-height: 1.25; }
  .compact-report th { padding: 1.7mm 1.5mm; }
  .compact-report td { padding: 1.7mm 1.5mm; }
  .compact-report .chart-bar-row { row-gap: .4mm; padding: 1mm 0; }
  .compact-report .chart-bar-label, .compact-report .chart-bar-value { font-size: 8.5pt; }
  .compact-report .report-footer { margin-top: 4mm; padding-top: 2mm; }
  ` : ''}
  ${fullDay ? `
  .complete-day-report th, .complete-day-report td { padding-block: 1.25mm; }
  .complete-day-report .report-section:not(:last-of-type) { break-inside: avoid; }
  ` : ''}
  ${hasRoomPhaseCharts ? `
  .room-phase-header { break-inside: avoid; break-after: avoid; }
  .room-phase-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 1mm 4mm; padding-bottom: 2mm; margin-bottom: 2mm; border-bottom: 1px solid #e1e8ed; }
  .room-phase-heading h2 { margin: 0; padding: 0; border: 0; }
  .room-phase-heading > span { color: #475569; font-size: 7.8pt; overflow-wrap: anywhere; }
  .room-phase-legend { display: flex; flex-wrap: wrap; gap: 1mm 4mm; margin: 0 0 3mm; padding: 0; list-style: none; font-size: 8pt; color: #475569; }
  .room-phase-legend li { display: inline-flex; align-items: baseline; gap: 1.3mm; max-width: 100%; overflow-wrap: anywhere; }
  .room-phase-legend i { flex: 0 0 2.6mm; height: 1.8mm; border: 1px solid #64748b55; border-radius: 1px; }
  .room-phase-comparison { margin: 0; }
  .room-phase-list { margin: 0; padding: 0; list-style: none; }
  .room-phase-axis, .room-phase-row { display: grid; grid-template-columns: minmax(0, 1.24fr) minmax(0, 2.45fr) minmax(17mm, .6fr) minmax(16mm, .46fr); column-gap: 3.5mm; padding-inline: 2.6mm; }
  .room-phase-axis { align-items: end; padding-block: 1.5mm; border-block: 1px solid #d8e0eb; background: #f1f5f9; color: #435875; font-size: 8pt; font-weight: 600; line-height: 1.25; break-after: avoid; }
  .room-phase-row { align-items: center; min-height: 9.5mm; padding-block: .9mm; border-bottom: 1px solid #e3eaf1; line-height: 1.25; break-inside: avoid; }
  .room-phase-row:nth-child(even) { background: #fafcfe; }
  .room-phase-name { color: #17233f; font-size: 9pt; }
  .room-phase-mark { height: 7mm; overflow: hidden; }
  .room-phase-mark .chart-stack-segment { height: 58%; }
  .room-phase-name, .room-phase-total, .room-phase-count { overflow-wrap: anywhere; }
  .room-phase-total, .room-phase-count { text-align: right; }
  .room-phase-row .room-phase-count { font-size: 10pt; }
  .room-phase-scale { position: relative; display: block; min-height: 3.5mm; color: #475569; font-size: 7.8pt; font-weight: 400; }
  .room-phase-tick { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
  .room-phase-tick:first-child { transform: none; }
  .room-phase-tick:last-child { transform: translateX(-100%); }
  .room-phase-missing { color: #64748b; font-weight: 400; }
  .room-phase-sr { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; white-space: nowrap; }
  @media screen and (max-width: 600px) {
    .room-phase-axis, .room-phase-row { grid-template-columns: minmax(0, 1fr) minmax(15mm, .44fr) minmax(14mm, .37fr); grid-template-areas: "name total count" "plot plot plot"; gap: .8mm 2.5mm; }
    .room-phase-axis > :first-child, .room-phase-name { grid-area: name; }
    .room-phase-scale, .room-phase-mark { grid-area: plot; }
    .room-phase-total { grid-area: total; }
    .room-phase-count { grid-area: count; }
  }
  ` : ''}
  ${expandedCompactMetrics ? `
  .compact-report .metrics--three-columns { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .compact-report .metrics--three-columns .metric:nth-child(3n) { border-right: 0; }
  .compact-report .metrics--three-columns .metric:nth-child(-n+3) { border-bottom: 1px solid #d8e0eb; }
  @media screen and (max-width: 700px) {
    .compact-report .metrics--three-columns { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .compact-report .metrics--three-columns .metric { border-right: 1px solid #d8e0eb; border-bottom: 1px solid #d8e0eb; }
    .compact-report .metrics--three-columns .metric:nth-child(2n), .compact-report .metrics--three-columns .metric:last-child { border-right: 0; }
    .compact-report .metrics--three-columns .metric:nth-child(n+5) { border-bottom: 0; }
  }
  ` : ''}
  ${report.timeline ? `
  .day-timeline-page { max-width: 297mm; }
  .timeline-room-column { width: 18%; }
  .timeline-metric-column { width: 7.5%; }
  .day-timeline-table .timeline-heading { padding: 3mm 0; border: 0; border-top: 2px solid #0e7490; background: transparent; text-transform: none; }
  .timeline-heading h2 { margin: 0; padding: 0; border: 0; font-size: 17pt; line-height: 1.1; text-transform: none; }
  .timeline-context { margin: 1mm 0 0; color: #475569; font-size: 8pt; font-weight: 400; }
  .timeline-legend { display: flex; flex-wrap: wrap; gap: 1mm 3.5mm; margin: 2.5mm 0 0; padding: 0; list-style: none; font-size: 7.5pt; font-weight: 400; }
  .timeline-legend li { display: inline-flex; align-items: baseline; gap: 1.5mm; max-width: 100%; }
  .timeline-key { width: 4mm; height: 2mm; flex: 0 0 4mm; background: var(--mark); border: 1px solid #64748b55; border-radius: 1px; }
  .timeline-axis th { padding: 1.3mm 2mm; font-size: 7.5pt; }
  .timeline-axis .timeline-metric-heading, .day-timeline-table .timeline-metric { padding-inline: 1mm; border-inline-start: 1px solid #dbe2ec; text-align: center; }
  .timeline-metric-heading small { display: block; color: #475569; font-size: 7pt; text-transform: none; }
  .day-timeline-table .timeline-metric { vertical-align: middle; font-weight: 600; }
  .timeline-ticks { height: 3.7mm; position: relative; white-space: nowrap; }
  .timeline-tick { position: absolute; transform: translateX(-50%); }
  .timeline-tick.is-first { transform: none; }
  .timeline-tick.is-last { transform: translateX(-100%); }
  .is-midnight { color: #06596c; font-weight: 700; }
  .day-timeline-table .timeline-room { padding: .7mm 2mm; border: 0; border-bottom: 1px solid #dbe2ec; background: transparent; font-size: 7.8pt; line-height: 1.18; letter-spacing: 0; text-transform: none; vertical-align: middle; }
  .timeline-room strong, .timeline-room small { display: block; }
  .timeline-room small { font-size: 7pt; font-weight: 400; color: #475569; }
  .day-timeline-table .timeline-cell { padding: 0 2mm; border-bottom: 1px solid #dbe2ec; vertical-align: middle; }
  .timeline-track { position: relative; height: 7mm; border-inline: 1px solid #e2e8f0; }
  .timeline-working, .timeline-cycle, .timeline-phase, .timeline-gridline { position: absolute; display: block; }
  .timeline-working { top: 1mm; height: 4.8mm; background: #cbd5e1; border-radius: .6mm; }
  .timeline-cycle { top: 1.4mm; height: 3.9mm; background: #64748b; border: 1px solid #64748b; border-radius: .5mm; }
  .timeline-phase { top: 1.8mm; height: 3.1mm; background: var(--mark); }
  .timeline-key.is-uncertain, .timeline-cycle.is-uncertain { border: 1px dashed #475569; background: #f8fafc; }
  .timeline-key.is-pause, .timeline-phase.is-pause { background: repeating-linear-gradient(90deg, var(--mark) 0 2px, #f1f5f9 2px 4px); }
  .timeline-key.is-clean, .timeline-phase.is-clean { background: repeating-linear-gradient(135deg, var(--mark) 0 3px, #f1f5f9 3px 4px); }
  .timeline-gridline { height: 100%; border-left: 1px solid #d5dee8; }
  .timeline-gridline.is-midnight { z-index: 1; border-left-color: #0e7490; }
  .timeline-empty { position: absolute; left: 1mm; top: 1.5mm; padding: 0 1mm; background: #f7f9fc; color: #475569; font-size: 7.5pt; }
  @media screen and (max-width: 700px) {
    .day-timeline-page { overflow-x: auto; }
    .day-timeline-table { min-width: 640px; }
    .timeline-tick.is-minor { display: none; }
  }
  @page statistics-day-course { size: A4 landscape; margin: 11mm 12mm 13mm; }
  ` : ''}
  @media (max-width: 700px) { article { margin: 0; padding: 20px 12px; } .metrics { grid-template-columns: repeat(2,minmax(0,1fr)); } table { font-size: 8pt; } .report-heading { flex-wrap: wrap; } .metadata { flex-basis: 100%; text-align: left; } .report-pair { grid-template-columns: minmax(0, 1fr); } }
  @page { size: A4 portrait; margin: 14mm 12mm 16mm; @bottom-left { content: "Statistiky operačních sálů"; font: 8pt Arial; color: #64748b; } @bottom-right { content: counter(page) " / " counter(pages); font: 8pt Arial; color: #64748b; } }
  @media print {
    html, body { margin: 0; padding: 0; height: auto; overflow: visible; background: #f7f9fc; color: #17233f; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-shadow: none !important; }
    .report-toolbar { display: none !important; }
    article { max-width: none; width: auto; margin: 0; padding: 0; box-shadow: none; }
    .metrics { grid-template-columns: repeat(4,minmax(0,1fr)); }
    .report-pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .report-heading { flex-wrap: nowrap; }
    .metadata { flex-basis: 64mm; text-align: right; }
    ${report.timeline ? '.day-timeline-page { page: statistics-day-course; break-before: page; margin: 0; padding: 0; }' : ''}
    ${dashboardSections.length ? '.report-details .report-section { -webkit-box-decoration-break: clone; box-decoration-break: clone; }' : ''}
    ${expandedCompactMetrics ? '.compact-report .metrics--three-columns { grid-template-columns: repeat(3, minmax(0, 1fr)); }' : ''}
    ${hasRoomPhaseCharts || report.sections.some(section => section.startNewPage) ? '.report-new-page { break-before: page; page-break-before: always; }' : ''}
    h1, h2, .report-header { break-after: avoid; }
    p { orphans: 3; widows: 3; }
  }
</style>${report.timeline ? `<style id="report-only-timeline-style" media="not all">
  @page { size: A4 landscape; margin: 11mm 12mm 13mm; }
  article:not(.day-timeline-page) { display: none; }
  .day-timeline-page { page: auto; break-before: auto; }
</style>` : ''}</head><body>
<div class="report-toolbar"><p><strong>Náhled reportu - ${text(metadata.tabLabel)}</strong><small id="report-help" role="status">PDF: v tiskovém dialogu vyberte „Uložit jako PDF“.</small></p><div class="report-actions"><button id="report-close" type="button">Zavřít</button>${report.timeline ? '<button id="report-print-timeline" type="button">Tisk časové osy</button>' : ''}<button id="report-print" class="primary" type="button">Tisk / Uložit PDF</button></div></div>
<article aria-label="Statistický report"${report.presentation === 'compact' ? ` class="compact-report${fullDay ? ' complete-day-report' : ''}"` : ''}>
  <header class="report-header"><div class="report-heading"><div class="report-brand"><img class="report-logo" alt="Operatingroom Management System" width="40" height="36" src="${OPERATINGROOM_REPORT_LOGO}"><div class="report-identity"><p class="eyebrow">Operační sály · Statistický report</p><h1>${text(metadata.tabLabel)}</h1></div></div>
    <div class="metadata">${metadata.hospitalName ? `<span><b>Zařízení:</b> ${text(metadata.hospitalName)}</span>` : ''}<span><b>Období:</b> ${text(metadata.periodLabel)}</span><span><b>Vytvořeno:</b> ${text(generated)}</span></div></div>
    ${report.context ? `<p class="context">${text(report.context)}</p>` : ''}
  </header>
  ${report.metrics.length ? `<div class="metrics${expandedCompactMetrics ? ' metrics--three-columns' : ''}">${report.metrics.map(metric => `<div class="metric"><span class="metric-label">${text(metric.label)}</span><strong class="metric-value">${numericText(metric.value)}</strong>${metric.detail ? `<span class="metric-detail">${text(metric.detail)}</span>` : ''}</div>`).join('')}</div>` : ''}
  ${dashboard}${dashboardSections.length && sections ? `<div class="report-details"><header class="report-details-heading"><h2>Podrobné tabulky a metodika</h2><p>Úplné hodnoty a podmínky výpočtů ke grafickému souhrnu.</p></header>${sections}</div>` : sections}
  <footer class="report-footer"><strong>OPERATINGROOM MANAGEMENT</strong> · ${text(metadata.tabLabel)} · ${text(metadata.periodLabel)}<br><span>${reportSnapshot}</span> <span>Prázdná hodnota není nahrazena odhadem.</span></footer>
</article>${report.timeline ? renderDayTimeline(report.timeline, metadata) : ''}</body></html>`);
}

/** The report owns its window and survives closing/cancelling the print dialog.
 * Never toggle application tabs, change the app title, or start new data loads. */
export function openStatisticsPrintReport(report: StatisticsReport, metadata: StatisticsReportMetadata): void {
  const html = buildStatisticsPrintHtml(report, metadata);
  const preview = window.open('', '_blank');
  if (!preview) throw new Error('Prohlížeč zablokoval náhled. Povolte otevírání oken pro tuto aplikaci a zkuste tisk znovu.');
  preview.opener = null;
  preview.document.open();
  preview.document.write(html);
  preview.document.close();
  const onlyTimelineStyle = report.timeline ? preview.document.getElementById('report-only-timeline-style') : null;
  const print = (onlyTimeline = false) => {
    if (preview.closed) return;
    onlyTimelineStyle?.setAttribute('media', onlyTimeline ? 'print' : 'not all');
    try {
      preview.print();
    } catch {
      const help = preview.document.getElementById('report-help');
      if (help) help.textContent = 'Automatický tisk není v tomto prohlížeči dostupný. Použijte tlačítko Tisk / Uložit PDF nebo tisk z nabídky prohlížeče.';
    }
  };
  preview.addEventListener?.('afterprint', () => onlyTimelineStyle?.setAttribute('media', 'not all'));
  preview.document.getElementById('report-print')?.addEventListener('click', () => print());
  preview.document.getElementById('report-print-timeline')?.addEventListener('click', () => print(true));
  preview.document.getElementById('report-close')?.addEventListener('click', () => preview.close());
  // Embedded brand artwork must be decoded before a native print snapshot.
  // An unavailable image must not prevent the clinical data from printing.
  const imagesReady = Array.from(preview.document.images).map(image => image.complete ? Promise.resolve() : new Promise<void>(resolve => {
    const done = () => { image.removeEventListener('load', done); image.removeEventListener('error', done); resolve(); };
    image.addEventListener('load', done, { once: true });
    image.addEventListener('error', done, { once: true });
  }));
  void Promise.all([preview.document.fonts.ready.catch(() => undefined), ...imagesReady]).then(() => {
    if (!preview.closed) preview.requestAnimationFrame(() => {
      if (!preview.closed) preview.requestAnimationFrame(() => {
        print();
      });
    });
  }).catch(() => print());
}
