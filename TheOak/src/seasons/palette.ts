import { Color } from 'three';

/**
 * Everything that changes with the season. Edit freely: any value here is blended smoothly.
 * Colours are CSS hex. Sky colours are shown as written; the rest are lit by the sun.
 */
export type SeasonName = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASON_NAMES: SeasonName[] = ['spring', 'summer', 'autumn', 'winter'];

interface SeasonSource {
  /** Three leaf colours that mix across the crown. */
  leafA: string; leafB: string; leafC: string;
  /** Share of leaf clusters on the tree, 0 to 1, and their size. */
  leafDensity: number; leafSize: number;
  /** Leaves lying on the grass, 0 to 1, and leaves drifting down per second. */
  litter: number; falling: number;
  /** Tint over the bark. */
  bark: string;
  grassA: string; grassB: string; grassTip: string; grassHeight: number;
  /** Tree lines on the horizon. */
  distance: string;
  skyTop: string; skyLow: string; cloud: string; cloudAmount: number;
  sun: string; sunPower: number; /** degrees */ sunHeight: number;
  ambientSky: string; ambientGround: string; ambientPower: number;
}

export const SEASONS: Record<SeasonName, SeasonSource> = {
  spring: {
    leafA: '#8fae3c', leafB: '#a9c24e', leafC: '#c3cf6a', leafDensity: 0.7, leafSize: 0.8,
    litter: 0, falling: 0,
    bark: '#a89883',
    grassA: '#66824a', grassB: '#879c5a', grassTip: '#b4c56c', grassHeight: 0.85,
    distance: '#7d9468',
    skyTop: '#5f93b8', skyLow: '#e6e4d2', cloud: '#fbf6ea', cloudAmount: 0.55,
    sun: '#fff0cf', sunPower: 3.5, sunHeight: 40,
    ambientSky: '#c9dcec', ambientGround: '#7c8450', ambientPower: 1.35,
  },
  summer: {
    leafA: '#4a6630', leafB: '#637f38', leafC: '#8a9a48', leafDensity: 1, leafSize: 1,
    litter: 0, falling: 0,
    bark: '#9c8c78',
    grassA: '#68784a', grassB: '#8d8c5a', grassTip: '#c2b36e', grassHeight: 1.1,
    distance: '#5f7a54',
    skyTop: '#4c86b4', skyLow: '#eedfbf', cloud: '#fff6e2', cloudAmount: 0.42,
    sun: '#ffe2ae', sunPower: 4, sunHeight: 38,
    ambientSky: '#bfd6ea', ambientGround: '#6d7440', ambientPower: 1.25,
  },
  autumn: {
    leafA: '#8a4310', leafB: '#bf7510', leafC: '#d6a01c', leafDensity: 0.8, leafSize: 0.95,
    litter: 1, falling: 1.1,
    bark: '#998772',
    grassA: '#726e45', grassB: '#94835a', grassTip: '#c2ab78', grassHeight: 0.95,
    distance: '#94724a',
    skyTop: '#6a8ca4', skyLow: '#f0d3a4', cloud: '#fbe6c6', cloudAmount: 0.62,
    sun: '#ffcf8e', sunPower: 4, sunHeight: 30,
    ambientSky: '#c9d0d8', ambientGround: '#86683c', ambientPower: 1.2,
  },
  winter: {
    leafA: '#6b4a2c', leafB: '#7d5a36', leafC: '#8a6a44', leafDensity: 0, leafSize: 0.7,
    litter: 0.22, falling: 0,
    bark: '#958a7e',
    grassA: '#8c8f7c', grassB: '#a9a896', grassTip: '#e2e1d8', grassHeight: 0.6,
    distance: '#8c8d8c',
    skyTop: '#7f9bb0', skyLow: '#e9e1d8', cloud: '#f2ede8', cloudAmount: 0.75,
    sun: '#ffe6c8', sunPower: 3, sunHeight: 26,
    ambientSky: '#cfd9e4', ambientGround: '#8f8a80', ambientPower: 1.35,
  },
};

type Resolved<T> = { [K in keyof T]: T[K] extends string ? Color : number };
export type SeasonState = Resolved<SeasonSource>;

export function resolveSeason(name: SeasonName): SeasonState {
  return Object.fromEntries(Object.entries(SEASONS[name]).map(([k, v]) => [k, typeof v === 'string' ? new Color(v) : v])) as unknown as SeasonState;
}
