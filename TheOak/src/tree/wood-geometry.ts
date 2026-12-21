import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { TREE } from '../config';
import { noise3 } from './random';
import { mainChild, type Skeleton } from './skeleton';

interface Strand {
  points: Vector3[];
  radii: number[];
  flex: number[];
  /** A point before the start, so a side branch curves out of its parent instead of jutting. */
  before?: Vector3;
  trunk?: boolean;
}

/** Sweeps bark around the skeleton. `detail` scales the number of sides (1 = desktop). */
export function buildWood(skeleton: Skeleton, detail: number): BufferGeometry {
  const strands = [...branchStrands(skeleton), ...skeleton.roots.map((r) => ({ ...r, flex: r.points.map(() => 0) }))];
  const out = { position: [] as number[], normal: [] as number[], uv: [] as number[], flex: [] as number[], index: [] as number[] };
  for (const strand of strands) sweep(strand, skeleton.rootAngles, detail, out);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(out.position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(out.normal), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(out.uv), 2));
  geometry.setAttribute('aFlex', new BufferAttribute(new Float32Array(out.flex), 1));
  geometry.setIndex(out.index);
  return geometry;
}

/** Cuts the graph into continuous strands. Each side strand begins at the centre of its parent. */
export function branchStrands({ nodes }: Skeleton): Strand[] {
  const strands: Strand[] = [];
  const pending: { fork: number; first: number }[] = [{ fork: -1, first: 0 }];
  while (pending.length) {
    const { fork, first } = pending.pop()!;
    const strand: Strand = { points: [], radii: [], flex: [], trunk: fork < 0 };
    if (fork >= 0) {
      const parent = nodes[fork];
      strand.points.push(parent.position);
      strand.radii.push(Math.min(parent.radius * 0.92, nodes[first].radius * 1.55));
      strand.flex.push(parent.flex);
      strand.before = parent.parent >= 0 ? nodes[parent.parent].position : undefined;
    }
    for (let i = first; ; ) {
      const node = nodes[i];
      strand.points.push(node.position);
      strand.radii.push(node.radius);
      strand.flex.push(node.flex);
      if (!node.children.length) break;
      const next = mainChild(nodes, i);
      for (const c of node.children) if (c !== next) pending.push({ fork: i, first: c });
      i = next;
    }
    strands.push(strand);
  }
  return strands;
}

function sidesFor(radius: number, detail: number): number {
  if (radius > 0.5) return Math.round(44 * Math.max(0.6, detail));
  if (radius > 0.15) return Math.round(14 * Math.max(0.6, detail));
  if (radius > 0.06) return Math.round(9 * Math.max(0.65, detail));
  return radius > 0.018 ? 5 : 3;
}

function catmull(a: number, b: number, c: number, d: number, t: number): number {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}

function sweep(strand: Strand, rootAngles: number[], detail: number, out: Record<'position' | 'normal' | 'uv' | 'flex' | 'index', number[]>) {
  const { points, radii, flex } = strand;
  const thickest = Math.max(...radii);
  const sides = sidesFor(thickest, detail);
  const cuts = strand.trunk ? 3 : thickest > 0.06 ? 2 : 1;

  // Resample along a smooth curve.
  const centers: Vector3[] = [];
  const widths: number[] = [];
  const flexes: number[] = [];
  const last = points.length - 1;
  for (let i = 0; i < last; i++) {
    const p0 = points[i - 1] ?? strand.before ?? points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] ?? p2;
    for (let k = 0; k < cuts; k++) {
      const t = k / cuts;
      centers.push(new Vector3(catmull(p0.x, p1.x, p2.x, p3.x, t), catmull(p0.y, p1.y, p2.y, p3.y, t), catmull(p0.z, p1.z, p2.z, p3.z, t)));
      widths.push(radii[i] + (radii[i + 1] - radii[i]) * t);
      flexes.push(flex[i] + (flex[i + 1] - flex[i]) * t);
    }
  }
  // Finish in a point rather than a sawn-off end.
  centers.push(points[last]);
  widths.push(radii[last] * 0.25);
  flexes.push(flex[last]);

  const rings = centers.length;
  const base = out.position.length / 3;
  const tangent = new Vector3(), side = new Vector3(), up = new Vector3(), dir = new Vector3(), p = new Vector3();
  const ring: Vector3[][] = [];
  // Bark tiles roughly every 1.1 m around and along.
  const around = Math.max(1, Math.round((thickest * Math.PI * 2) / 1.1));
  let along = 0;

  for (let i = 0; i < rings; i++) {
    tangent.copy(centers[Math.min(rings - 1, i + 1)]).sub(centers[Math.max(0, i - 1)]).normalize();
    if (i === 0) side.set(1, 0, 0).addScaledVector(tangent, -tangent.x).lengthSq() < 0.05 && side.set(0, 0, 1);
    side.addScaledVector(tangent, -side.dot(tangent)).normalize();
    up.crossVectors(side, tangent);
    if (i) along += centers[i].distanceTo(centers[i - 1]);
    const row: Vector3[] = [];
    for (let s = 0; s <= sides; s++) {
      const a = ((s % sides) / sides) * Math.PI * 2;
      dir.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      let r = widths[i];
      if (r > 0.05) {
        p.copy(centers[i]).addScaledVector(dir, r);
        r *= 1 + 0.11 * noise3(p.x * 1.6, p.y * 1.1, p.z * 1.6) + 0.05 * noise3(p.x * 5, p.y * 2.2, p.z * 5);
      }
      if (strand.trunk) r *= trunkSwell(centers[i].y, Math.atan2(dir.z, dir.x), rootAngles);
      p.copy(centers[i]).addScaledVector(dir, r);
      row.push(p.clone());
      out.position.push(p.x, p.y, p.z);
      out.uv.push((s / sides) * around, along / 1.1);
      out.flex.push(flexes[i]);
    }
    ring.push(row);
  }

  // Normals from the finished surface, wrapping across the seam.
  const du = new Vector3(), dv = new Vector3();
  for (let i = 0; i < rings; i++) {
    for (let s = 0; s <= sides; s++) {
      const k = s % sides;
      du.copy(ring[i][(k + 1) % sides]).sub(ring[i][(k + sides - 1) % sides]);
      dv.copy(ring[Math.min(rings - 1, i + 1)][k]).sub(ring[Math.max(0, i - 1)][k]);
      du.cross(dv).normalize();
      dir.copy(ring[i][k]).sub(centers[i]);
      if (du.lengthSq() < 0.5) du.copy(dir).normalize();
      if (du.dot(dir) < 0) du.negate();
      out.normal.push(du.x, du.y, du.z);
    }
  }
  const stride = sides + 1;
  for (let i = 0; i < rings - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const a = base + i * stride + s, b = a + stride;
      out.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

/** The trunk spreads at its foot, most of all in line with each root. */
function trunkSwell(y: number, angle: number, rootAngles: number[]): number {
  const h = Math.max(0, y + 0.1);
  let buttress = 0;
  for (const root of rootAngles) buttress = Math.max(buttress, Math.max(0, Math.cos(angle - root)) ** 7);
  const flare = TREE.trunk.flare;
  const fluting = 0.05 * Math.exp(-h * 0.35) * Math.cos(angle * 5 + y * 0.7);
  return 1 + flare * 0.34 * Math.exp(-h * 1.25) + flare * 0.85 * buttress * Math.exp(-h * 1.7) + fluting;
}
