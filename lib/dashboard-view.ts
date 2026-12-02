export type DashboardView = 'cards' | 'spatial';

/** Unknown or retired choices safely resolve to the default cards view. */
export function resolveDashboardView(saved: string | null, canViewSpatial: boolean): DashboardView {
  return saved === 'spatial' && canViewSpatial ? 'spatial' : 'cards';
}
