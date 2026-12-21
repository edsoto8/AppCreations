/** Budgets by device class. Structure never changes with quality; only detail does. */
export interface Quality {
  name: 'low' | 'medium' | 'high';
  maxPixelRatio: number;
  leafClusters: number;
  /** Fewer clusters are drawn larger, so the crown keeps its fullness. */
  leafScale: number;
  grassTufts: number;
  litter: number;
  shadowMap: number;
  /** Redraw moving shadows every n frames. */
  shadowEvery: number;
  woodDetail: number;
}

const TIERS: Record<Quality['name'], Quality> = {
  low: { name: 'low', maxPixelRatio: 1.5, leafClusters: 9500, leafScale: 1.38, grassTufts: 9000, litter: 900, shadowMap: 1024, shadowEvery: 4, woodDetail: 0.6 },
  medium: { name: 'medium', maxPixelRatio: 1.75, leafClusters: 15000, leafScale: 1.18, grassTufts: 18000, litter: 1700, shadowMap: 1536, shadowEvery: 3, woodDetail: 0.8 },
  high: { name: 'high', maxPixelRatio: 2, leafClusters: 23000, leafScale: 1, grassTufts: 42000, litter: 2800, shadowMap: 2048, shadowEvery: 2, woodDetail: 1 },
};

export function chooseQuality(): Quality {
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  if (shortSide < 520 || cores <= 2) return TIERS.low;
  if (touch || shortSide < 760 || cores <= 4) return TIERS.medium;
  return TIERS.high;
}
