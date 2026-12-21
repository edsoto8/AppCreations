import { noise3 } from '../tree/random';

/** Height of the grassy rise. The tree stands on its crest at x = z = 0. */
export function terrainHeight(x: number, z: number): number {
  const r2 = x * x + z * z;
  const rise = 2.1 * Math.exp(-r2 / 420);
  const away = 1 - Math.exp(-r2 / 260);
  const roll = noise3(x * 0.035, 3.7, z * 0.035) * 1.1 + noise3(x * 0.11, 9.1, z * 0.11) * 0.22;
  return rise + roll * away - 2.1;
}
