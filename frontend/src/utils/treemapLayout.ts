import { ThemeMode } from '../types/preferences';

export interface TreemapInputItem<T> {
  id: string;
  value: number;
  data: T;
}

export interface TreemapRect<T> {
  id: string;
  x: number;      // percentage 0..100
  y: number;      // percentage 0..100
  width: number;  // percentage 0..100
  height: number; // percentage 0..100
  data: T;
}

interface AreaItem<T> {
  id: string;
  area: number;
  data: T;
}

function worstAspectRatio(rowAreas: number[], shortSide: number): number {
  if (rowAreas.length === 0 || shortSide <= 0) return Infinity;
  const sum = rowAreas.reduce((acc, a) => acc + a, 0);
  if (sum <= 0) return Infinity;
  const maxA = Math.max(...rowAreas);
  const minA = Math.min(...rowAreas);
  const s2 = shortSide * shortSide;
  const sum2 = sum * sum;
  return Math.max((s2 * maxA) / sum2, sum2 / (s2 * minA));
}

/**
 * Pure Bruls-Huizing-van Wijk Squarified Treemap layout in percentage coordinates (0..100).
 * Keeps tile aspect ratios close to 1:1 for clean readability across desktop and mobile.
 */
export function computeSquarifiedTreemap<T>(
  items: TreemapInputItem<T>[],
  containerWidth = 100,
  containerHeight = 100
): TreemapRect<T>[] {
  const valid = items
    .filter((i) => Number.isFinite(i.value) && i.value > 0)
    .sort((a, b) => b.value - a.value);

  if (valid.length === 0) return [];

  const totalValue = valid.reduce((acc, item) => acc + item.value, 0);
  const totalArea = containerWidth * containerHeight;

  const remaining: AreaItem<T>[] = valid.map((item) => ({
    id: item.id,
    area: (item.value / totalValue) * totalArea,
    data: item.data,
  }));

  const rects: TreemapRect<T>[] = [];
  let x = 0;
  let y = 0;
  let w = containerWidth;
  let h = containerHeight;

  const layoutRow = (row: AreaItem<T>[]) => {
    const rowSum = row.reduce((acc, item) => acc + item.area, 0);
    if (rowSum <= 0) return;

    if (w >= h) {
      // Vertical strip on the left edge
      const stripWidth = h > 0 ? rowSum / h : 0;
      let cursorY = y;
      for (const item of row) {
        const itemHeight = stripWidth > 0 ? item.area / stripWidth : 0;
        rects.push({
          id: item.id,
          x: (x / containerWidth) * 100,
          y: (cursorY / containerHeight) * 100,
          width: (stripWidth / containerWidth) * 100,
          height: (itemHeight / containerHeight) * 100,
          data: item.data,
        });
        cursorY += itemHeight;
      }
      x += stripWidth;
      w = Math.max(0, w - stripWidth);
    } else {
      // Horizontal strip on the top edge
      const stripHeight = w > 0 ? rowSum / w : 0;
      let cursorX = x;
      for (const item of row) {
        const itemWidth = stripHeight > 0 ? item.area / stripHeight : 0;
        rects.push({
          id: item.id,
          x: (cursorX / containerWidth) * 100,
          y: (y / containerHeight) * 100,
          width: (itemWidth / containerWidth) * 100,
          height: (stripHeight / containerHeight) * 100,
          data: item.data,
        });
        cursorX += itemWidth;
      }
      y += stripHeight;
      h = Math.max(0, h - stripHeight);
    }
  };

  let row: AreaItem<T>[] = [];
  while (remaining.length > 0) {
    const next = remaining[0];
    const shortSide = Math.min(w, h);
    if (row.length === 0) {
      row.push(remaining.shift()!);
      continue;
    }

    const currentWorst = worstAspectRatio(
      row.map((r) => r.area),
      shortSide
    );
    const candidateWorst = worstAspectRatio(
      [...row.map((r) => r.area), next.area],
      shortSide
    );

    if (candidateWorst <= currentWorst) {
      row.push(remaining.shift()!);
    } else {
      layoutRow(row);
      row = [];
    }
  }

  if (row.length > 0) {
    layoutRow(row);
  }

  return rects;
}

export interface HeatmapTileColors {
  background: string;
  border: string;
  text: string;
  subText: string;
}

/**
 * Clean, subtle institutional green/red color intensity scale based on % change.
 * Avoids harsh neon colors while clearly distinguishing magnitude.
 */
export function getHeatmapTileColors(changePercent: number, theme: ThemeMode): HeatmapTileColors {
  const isDark = theme === 'dark';

  if (changePercent >= 2.5) {
    return {
      background: isDark ? '#14532d' : '#15803d',
      border: isDark ? '#22c55e' : '#166534',
      text: '#ffffff',
      subText: 'rgba(255, 255, 255, 0.88)',
    };
  }
  if (changePercent >= 1.2) {
    return {
      background: isDark ? '#166534' : '#22a055',
      border: isDark ? '#22c55e' : '#15803d',
      text: '#ffffff',
      subText: 'rgba(255, 255, 255, 0.88)',
    };
  }
  if (changePercent >= 0.35) {
    return {
      background: isDark ? 'rgba(22, 163, 74, 0.32)' : '#dcfce7',
      border: isDark ? 'rgba(34, 197, 94, 0.45)' : '#86efac',
      text: isDark ? '#ecfdf5' : '#14532d',
      subText: isDark ? '#bbf7d0' : '#166534',
    };
  }
  if (changePercent > -0.35) {
    return {
      background: isDark ? '#1e293b' : '#f1f5f9',
      border: isDark ? '#334155' : '#cbd5e1',
      text: isDark ? '#f1f5f9' : '#0f172a',
      subText: isDark ? '#94a3b8' : '#475569',
    };
  }
  if (changePercent > -1.2) {
    return {
      background: isDark ? 'rgba(220, 38, 38, 0.30)' : '#fee2e2',
      border: isDark ? 'rgba(248, 113, 113, 0.45)' : '#fca5a5',
      text: isDark ? '#fef2f2' : '#7f1d1d',
      subText: isDark ? '#fecaca' : '#991b1b',
    };
  }
  if (changePercent > -2.5) {
    return {
      background: isDark ? '#991b1b' : '#dc2626',
      border: isDark ? '#f87171' : '#b91c1c',
      text: '#ffffff',
      subText: 'rgba(255, 255, 255, 0.88)',
    };
  }

  return {
    background: isDark ? '#7f1d1d' : '#b91c1c',
    border: isDark ? '#ef4444' : '#991b1b',
    text: '#ffffff',
    subText: 'rgba(255, 255, 255, 0.88)',
  };
}
