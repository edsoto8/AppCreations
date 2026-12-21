import { describe, expect, it } from 'vitest';
import { resolveSeason, SEASON_NAMES } from '../src/seasons/palette';
import { SeasonTransition } from '../src/seasons/transition';

describe('season transition', () => {
  it('lands exactly on every season', () => {
    const t = new SeasonTransition('summer');
    for (const name of SEASON_NAMES) {
      t.go(name);
      while (t.update(0.1));
      expect(t.state).toEqual(resolveSeason(name));
    }
  });

  it('continues from the current blend when interrupted', () => {
    const t = new SeasonTransition('summer');
    t.go('winter');
    for (let i = 0; i < 16; i++) t.update(0.1);
    const halfway = t.state.leafDensity;
    expect(halfway).toBeGreaterThan(0.2);
    expect(halfway).toBeLessThan(0.8);
    t.go('spring');
    t.update(0.001);
    expect(t.state.leafDensity).toBeCloseTo(halfway, 2);
  });

  it('can change at once', () => {
    const t = new SeasonTransition('summer');
    t.go('winter', true);
    expect(t.state.leafDensity).toBe(0);
    expect(t.update(0.1)).toBe(false);
  });
});
