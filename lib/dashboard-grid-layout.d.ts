export interface DashboardGridLayoutInput {
  width?: number;
  height?: number;
  count?: number;
  /** Legacy card minimum. Proportional iOS cards scale all content to fit. */
  minCardHeight?: number;
  appearance?: 'default' | 'ios';
}

export interface DashboardGridLayout {
  columns: number;
  rows: number;
  gap: number;
  cardHeight: number;
  maxWidth: number;
  density: 'compact' | 'comfortable';
}

export function calculateDashboardGridLayout(input?: DashboardGridLayoutInput): DashboardGridLayout;
