import { Color } from 'three';
import { resolveSeason, type SeasonName, type SeasonState } from './palette';

const DURATION = 3.2;

/** Blends from whatever is on screen now to the chosen season, so it can be interrupted freely. */
export class SeasonTransition {
  readonly state: SeasonState;
  private from: SeasonState;
  private to: SeasonState;
  private progress = 1;

  constructor(public season: SeasonName) {
    this.state = resolveSeason(season);
    this.from = resolveSeason(season);
    this.to = resolveSeason(season);
  }

  go(season: SeasonName, instant = false) {
    if (season === this.season) {
      if (instant) this.progress = 1;
      return;
    }
    this.season = season;
    for (const key of keys(this.state)) copy(this.from, this.state, key);
    this.to = resolveSeason(season);
    this.progress = 0;
    if (instant) this.update(DURATION);
  }

  /** Returns true while colours are changing. */
  update(seconds: number): boolean {
    if (this.progress >= 1) return false;
    this.progress = Math.min(1, this.progress + seconds / DURATION);
    if (this.progress === 1) {
      for (const key of keys(this.state)) copy(this.state, this.to, key);
      return true;
    }
    const t = this.progress * this.progress * (3 - 2 * this.progress);
    for (const key of keys(this.state)) {
      const a = this.from[key], b = this.to[key];
      if (a instanceof Color) (this.state[key] as Color).lerpColors(a, b as Color, t);
      else (this.state as unknown as Record<string, number>)[key] = a + ((b as number) - a) * t;
    }
    return true;
  }
}

const keys = (state: SeasonState) => Object.keys(state) as (keyof SeasonState)[];

function copy(into: SeasonState, source: SeasonState, key: keyof SeasonState) {
  const value = source[key];
  if (value instanceof Color) (into[key] as Color).copy(value);
  else (into as unknown as Record<string, number>)[key] = value;
}
