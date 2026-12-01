const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const finiteNonNegative = (value) => Number.isFinite(value) ? Math.max(0, value) : 0;

/**
 * Size the desktop room grid from the space available below its page header.
 * Proportional desktop cards fit every room within both viewport dimensions.
 * The legacy, non-proportional appearance retains its content minimum.
 * This helper has no dependency on room data, browser APIs, or the spatial view.
 *
 * @param {{ width?: number, height?: number, count?: number, minCardHeight?: number, appearance?: 'default' | 'ios' }} [input]
 * @returns {{ columns: number, rows: number, gap: number, cardHeight: number, maxWidth: number, density: 'compact' | 'comfortable' }}
 */
export function calculateDashboardGridLayout({ width, height, count, minCardHeight, appearance = 'default' } = {}) {
  const ios = appearance === 'ios';
  const availableWidth = finiteNonNegative(width);
  const availableHeight = finiteNonNegative(height);
  const roomCount = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(finiteNonNegative(count)));
  // Additional clinical evidence reserves room uniformly, never for isolated cards.
  const defaultMinimumHeight = ios ? 200 : 280;
  const contentMinimumHeight = Math.ceil(clamp(finiteNonNegative(minCardHeight) || defaultMinimumHeight, defaultMinimumHeight, 540));
  const preferredGap = Math.round(clamp(availableWidth * 0.008, ios ? 8 : 12, ios ? 20 : 24));
  // The two circular controls are 15.102% of a card apart. A 320px card
  // leaves at least 4px between their 44px targets, not just a touching edge.
  const minimumCardWidth = availableWidth >= 2500 ? 360 : 320;
  const maximumColumns = ios ? roomCount || 1 : Math.max(1, Math.min(
    roomCount || 1,
    Math.floor((availableWidth + preferredGap) / (minimumCardWidth + preferredGap)),
  ));

  const sizeCandidate = (candidateColumns) => {
    // Rebalance partial rows, e.g. six rooms become 3 + 3 instead of 5 + 1.
    const rows = roomCount === 0 ? 0 : Math.ceil(roomCount / candidateColumns);
    const columns = rows === 0 ? 1 : Math.ceil(roomCount / rows);
    const visibleRows = Math.max(1, rows);
    // Gaps shrink with dense grids too, so they cannot consume the available
    // space before the cards do. All content scales with the 5:4 card canvas.
    const gap = ios ? Math.floor(Math.min(preferredGap, availableWidth / columns / 8, availableHeight / visibleRows / 8)) : preferredGap;
    const columnGaps = (columns - 1) * gap;
    let maxWidth = Math.min(availableWidth, columns * (ios ? 500 : 520) + columnGaps);
    let cardWidth = Math.max(0, (maxWidth - columnGaps) / columns);
    const heightPerRow = (availableHeight - (visibleRows - 1) * gap) / visibleRows;

    if (ios) {
      // Never fall back to scrolling: compare all balanced arrangements and
      // keep the largest cards that fit. Round down to browser subpixels.
      cardWidth = Math.floor(Math.max(0, Math.min(cardWidth, heightPerRow / 0.8)) * 64) / 64;
      maxWidth = columns * cardWidth + columnGaps;
      const cardHeight = cardWidth * 0.8;
      return { columns, rows, gap, cardHeight, maxWidth, density: cardHeight < 280 ? 'compact' : 'comfortable' };
    }

    const minimumCardHeight = Math.max(contentMinimumHeight, Math.ceil(cardWidth * 0.72));
    const maximumCardHeight = Math.max(320, Math.min(540, cardWidth * 1.12));
    const cardHeight = Math.max(
      minimumCardHeight,
      Math.floor(Math.min(heightPerRow, maximumCardHeight)),
    );

    return {
      columns,
      rows,
      gap,
      cardHeight,
      maxWidth,
      density: cardHeight < 320 ? 'compact' : 'comfortable',
    };
  };

  // Proportional cards always fit; legacy cards use the widest balanced layout
  // as a fallback when their content minimum cannot fit vertically.
  const fallback = sizeCandidate(maximumColumns);
  let best = fallback;
  let bestArea = -1;
  const seenColumns = new Set();
  const consider = (layout) => {
    if (seenColumns.has(layout.columns)) return;
    seenColumns.add(layout.columns);
    const gridHeight = layout.rows === 0 ? 0 : layout.rows * layout.cardHeight + (layout.rows - 1) * layout.gap;
    if (gridHeight > availableHeight + 1e-8) return;
    const cardWidth = Math.max(0, (layout.maxWidth - (layout.columns - 1) * layout.gap) / layout.columns);
    const area = cardWidth * layout.cardHeight;
    if (area > bestArea || (area === bestArea && layout.rows < best.rows)) {
      best = layout;
      bestArea = area;
    }
  };

  consider(fallback);
  // Bound work even for invalid or implausibly large measurements/counts. The
  // actual widest candidate is considered above regardless of this bound.
  for (let columns = 1; columns <= Math.min(maximumColumns, 64); columns += 1) {
    consider(sizeCandidate(columns));
  }
  return best;
}
