export interface ComparisonPeriodSummary {
  operations: number;
  emergencies: number;
  averageOperationMinutes: number;
  hasData: boolean;
}

export function validPeriodSummary(value: unknown): value is ComparisonPeriodSummary {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return ['operations', 'emergencies', 'averageOperationMinutes'].every(key => Number.isSafeInteger(item[key]) && Number(item[key]) >= 0)
    && typeof item.hasData === 'boolean';
}

/** Only bounded reads; the authenticated session always determines the hospital. */
export function parseComparisonRanges(params: URLSearchParams): Array<{ from: string; to: string }> | null {
  const ranges = ['current', 'previous', 'lastYear'].map(name => ({ from: params.get(`${name}From`), to: params.get(`${name}To`) }));
  if (ranges.some(range => !range.from || !range.to)) return null;
  const result = ranges.map(range => ({ from: new Date(range.from!), to: new Date(range.to!) }));
  if (result.some(range => !Number.isFinite(+range.from) || !Number.isFinite(+range.to)
    || +range.to < +range.from || +range.to - +range.from > 370 * 86_400_000)) return null;
  return result.map(range => ({ from: range.from.toISOString(), to: range.to.toISOString() }));
}
