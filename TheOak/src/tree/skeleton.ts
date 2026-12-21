import { Vector3 } from 'three';
import { TREE } from '../config';
import { terrainHeight } from '../scene/terrain-height';
import { between, createRng, noise3, type Rng } from './random';

/**
 * The bare structure of the oak: a graph of connected nodes. No meshes here.
 *
 *  1. A trunk and a handful of heavy, wandering limbs are laid out by hand-tuned rules.
 *  2. Finer branches compete for open space inside the crown (space colonisation), which is what
 *     gives an oak its uneven, never-quite-repeating spacing.
 *  3. Short zig-zag twigs finish every tip.
 *  4. Thickness is worked out from the tips inwards, so every limb is as thick as what it carries.
 */
export interface BranchNode {
  position: Vector3;
  parent: number;
  children: number[];
  radius: number;
  /** How far the breeze can move this node, in metres. Continuous along the graph. */
  flex: number;
  kind: 'trunk' | 'limb' | 'branch' | 'twig';
}

export interface Root {
  points: Vector3[];
  radii: number[];
}

export interface Skeleton {
  nodes: BranchNode[];
  roots: Root[];
  /** Directions (radians) in which the trunk base swells towards its roots. */
  rootAngles: number[];
}

const UP = new Vector3(0, 1, 0);

/** Distance from the crown centre to its lumpy outer surface, in the direction of `d`. */
export function crownExtent(d: Vector3): number {
  const { radius, up, down, irregularity } = TREE.crown;
  const vertical = d.y > 0 ? up : down;
  const ellipsoid = 1 / Math.sqrt((d.x * d.x + d.z * d.z) / (radius * radius) + (d.y * d.y) / (vertical * vertical));
  const lumps = noise3(d.x * 1.7 + 11, d.y * 1.7 + 5, d.z * 1.7 + 23) * 0.75 + noise3(d.x * 4, d.y * 4 + 40, d.z * 4) * 0.4;
  return ellipsoid * (1 + irregularity * lumps);
}

const crownCenter = new Vector3(0, TREE.crown.centerY, 0);

/** 0 at the crown centre, 1 on its surface. */
export function crownDepth(p: Vector3): number {
  const d = p.clone().sub(crownCenter);
  const length = d.length();
  return length < 1e-4 ? 0 : length / crownExtent(d.divideScalar(length));
}

export function growSkeleton(): Skeleton {
  const rng = createRng(TREE.seed);
  const nodes: BranchNode[] = [];
  const add = (position: Vector3, parent: number, kind: BranchNode['kind']) => {
    const index = nodes.push({ position, parent, children: [], radius: 0, flex: 0, kind }) - 1;
    if (parent >= 0) nodes[parent].children.push(index);
    return index;
  };

  growTrunkAndLimbs(rng, nodes, add);
  colonise(rng, nodes, add);
  addTwigs(rng, nodes, add);
  relax(nodes);
  setThickness(nodes);
  setFlex(nodes);
  return { nodes, ...growRoots(rng) };
}

type Add = (position: Vector3, parent: number, kind: BranchNode['kind']) => number;

function growTrunkAndLimbs(rng: Rng, nodes: BranchNode[], add: Add) {
  const { trunk, limbs, branching } = TREE;
  const step = branching.step;

  // Trunk, continuing upwards as a leader that gives way to the limbs around it.
  const leader: number[] = [];
  let parent = -1;
  for (let y = -0.4; y < trunk.height + 4.6; y += step) {
    const t = Math.max(0, y) / trunk.height;
    const bend = trunk.lean * (0.35 + 0.65 * t) * Math.min(1, t * 1.5);
    const p = new Vector3(noise3(y * 0.42, 1.5, 0) * bend * 1.6 + t * trunk.lean * 0.5, y, noise3(y * 0.42, 8.5, 4) * bend * 1.6 - t * trunk.lean * 0.25);
    parent = add(p, parent, y < trunk.height - 0.1 ? 'trunk' : 'limb');
    if (y >= trunk.height - 0.25) leader.push(parent);
  }

  // Limbs. Low ones reach out almost level; high ones climb.
  let azimuth = between(rng, 0, Math.PI * 2);
  for (let i = 0; i < limbs.count; i++) {
    const rank = i / (limbs.count - 1);
    azimuth += 2.4 + between(rng, -0.3, 0.3);
    const from = leader[Math.min(leader.length - 1, Math.floor((rank * 0.92 + between(rng, -0.05, 0.05)) * (leader.length - 1)))] ?? leader[0];
    const reach = (8.2 - 3.6 * rank) * between(rng, 0.78, 1.05);
    const lift = 0.42 + rank * 0.6;
    const settle = 0.04 + rank * 0.85 + between(rng, -0.12, 0.16);
    extendLimb(from, azimuth, reach, lift, settle, i * 17.3, 0);
  }

  function extendLimb(from: number, heading0: number, length: number, lift: number, settle: number, wanderSeed: number, order: number) {
    let index = from;
    const p = nodes[from].position.clone();
    let side = rng() < 0.5 ? -1 : 1;
    let nextFork = length * between(rng, 0.22, 0.38);
    for (let s = 0; s < length; s += step) {
      const t = s / length;
      const wander = limbs.gnarl * (0.35 + 0.65 * t);
      const heading = heading0 + noise3(s * 0.55, wanderSeed, 0) * wander * 1.5;
      // Leave the trunk upwards, level off under their own weight, then turn up to the light.
      const elevation = lift + (settle - lift) * Math.min(1, t * 2.4) + 0.5 * t * t + noise3(s * 0.7, wanderSeed, 7) * wander * 0.85;
      p.x += Math.cos(heading) * Math.cos(elevation) * step;
      p.y += Math.sin(elevation) * step;
      p.z += Math.sin(heading) * Math.cos(elevation) * step;
      if (t > 0.3 && crownDepth(p) > 0.86) break;
      index = add(p.clone(), index, 'limb');
      // Heavy limbs divide unevenly, first to one side and then the other.
      if (order < 2 && s > nextFork && t < 0.8) {
        const tilt = between(rng, -0.3, 0.55);
        const remaining = (length - s) * between(rng, 0.55, 0.9);
        if (remaining > 1) extendLimb(index, heading + side * between(rng, 0.5, 1.05), remaining, elevation + tilt, elevation + tilt * 0.6, wanderSeed + s * 5.1 + 3, order + 1);
        side = -side;
        nextFork = s + length * between(rng, 0.16, 0.34);
      }
    }
  }
}

/** Space colonisation (after Runions et al., 2007). */
function colonise(rng: Rng, nodes: BranchNode[], add: Add) {
  const { attractors: count, influence, clearance, step } = TREE.branching;
  const { radius, up, down, centerY } = TREE.crown;

  const targets: Vector3[] = [];
  while (targets.length < count) {
    const p = new Vector3(between(rng, -1.4, 1.4) * radius, centerY + between(rng, -down * 1.35, up * 1.35), between(rng, -1.4, 1.4) * radius);
    const depth = crownDepth(p);
    // Favour the outside of the crown, and leave a few pockets of open air.
    if (depth > 1 || rng() > 0.18 + depth * depth) continue;
    if (noise3(p.x * 0.42, p.y * 0.5, p.z * 0.42) < -0.42) continue;
    // Nothing sprouts in the clear space around the trunk.
    if (p.y < 5 && Math.hypot(p.x, p.z) < 3.4 - (p.y - 3) * 0.6) continue;
    targets.push(p);
  }

  const nearest = new Int32Array(count).fill(-1);
  const distance = new Float32Array(count).fill(Infinity);
  const alive = new Uint8Array(count).fill(1);
  const consider = (from: number) => {
    for (let n = from; n < nodes.length; n++) {
      if (nodes[n].kind === 'trunk') continue;
      const p = nodes[n].position;
      for (let a = 0; a < count; a++) {
        if (!alive[a]) continue;
        const d = p.distanceToSquared(targets[a]);
        if (d < distance[a]) {
          distance[a] = d;
          nearest[a] = n;
          if (d < clearance * clearance) alive[a] = 0;
        }
      }
    }
  };
  consider(0);

  const pull = new Map<number, Vector3>();
  const d = new Vector3();
  for (let round = 0; round < 90 && nodes.length < 20000; round++) {
    pull.clear();
    for (let a = 0; a < count; a++) {
      if (!alive[a] || distance[a] > influence * influence) continue;
      d.copy(targets[a]).sub(nodes[nearest[a]].position).normalize();
      const sum = pull.get(nearest[a]);
      if (sum) sum.add(d);
      else pull.set(nearest[a], d.clone());
    }
    const before = nodes.length;
    for (const [n, direction] of pull) {
      const node = nodes[n];
      if (node.children.length > 3 || direction.lengthSq() < 1e-6) continue;
      direction.normalize();
      const inherited = node.position.clone().sub(nodes[Math.max(0, node.parent)].position).normalize();
      // Some momentum keeps wood from kinking; some noise keeps it from looking drawn with a ruler.
      direction.addScaledVector(inherited, node.kind === 'limb' ? 0.25 : 0.75);
      direction.x += between(rng, -0.32, 0.32);
      direction.y += between(rng, -0.2, 0.32);
      direction.z += between(rng, -0.32, 0.32);
      direction.normalize();
      // A branch may curve and fork, but never doubles back on itself.
      const least = node.children.length ? 0.2 : 0.72;
      const along = direction.dot(inherited);
      if (along < least) {
        direction.addScaledVector(inherited, -along);
        if (direction.lengthSq() < 1e-6) continue;
        direction.normalize().multiplyScalar(Math.sqrt(1 - least * least)).addScaledVector(inherited, least);
      }
      const crowded = node.children.some((c) => nodes[c].position.clone().sub(node.position).normalize().dot(direction) > 0.93);
      if (crowded) continue;
      add(node.position.clone().addScaledVector(direction, step * between(rng, 0.8, 1.2)), n, 'branch');
    }
    if (nodes.length === before) break;
    consider(before);
  }
}

function addTwigs(rng: Rng, nodes: BranchNode[], add: Add) {
  const count = nodes.length;
  const d = new Vector3();
  for (let n = 0; n < count; n++) {
    const node = nodes[n];
    if (node.kind !== 'branch') continue;
    const tip = node.children.length === 0;
    const shoots = tip ? 2 + Math.floor(rng() * 2) : rng() < 0.3 ? 1 : 0;
    for (let s = 0; s < shoots; s++) {
      d.copy(node.position).sub(nodes[node.parent].position).normalize();
      const spread = tip ? 0.65 : 1.2;
      let index = n;
      const p = node.position.clone();
      const length = between(rng, 0.1, 0.21);
      for (let k = 0; k < 2 + Math.floor(rng() * 2); k++) {
        const loose = k === 0 ? spread : 0.45;
        d.x += between(rng, -loose, loose);
        d.y += between(rng, -loose, loose) + 0.12;
        d.z += between(rng, -loose, loose);
        d.normalize();
        p.addScaledVector(d, length);
        index = add(p.clone(), index, 'twig');
      }
    }
  }
}

/** Ease out the stair-stepping left by growing in fixed increments. Shared nodes keep forks joined. */
function relax(nodes: BranchNode[]) {
  for (let pass = 0; pass < 3; pass++) {
    const next = nodes.map((node) => {
      if (node.parent < 0 || node.children.length === 0 || node.kind === 'trunk' || node.kind === 'twig') return node.position;
      const middle = new Vector3();
      for (const c of node.children) middle.add(nodes[c].position);
      middle.divideScalar(node.children.length).add(nodes[node.parent].position).multiplyScalar(0.5);
      return node.position.clone().lerp(middle, node.kind === 'limb' ? 0.12 : 0.34);
    });
    nodes.forEach((node, i) => (node.position = next[i]));
  }
}

/** Da Vinci's rule: a limb's cross-section carries the sum of everything beyond it. */
function setThickness(nodes: BranchNode[]) {
  const power = 2.15;
  const load = new Float64Array(nodes.length);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const { children, parent, position } = nodes[i];
    if (children.length === 0) load[i] = 1;
    // Wood also thickens steadily between forks, so no stretch is a plain cylinder.
    if (parent >= 0) load[parent] += load[i] + position.distanceTo(nodes[parent].position) * (0.9 + load[i] * 0.035);
  }
  const chest = nodes.findIndex((n) => n.position.y > 1.3);
  const reference = load[chest] ** (1 / power);
  for (let i = 0; i < nodes.length; i++) {
    const share = load[i] ** (1 / power) / reference;
    nodes[i].radius = 0.0045 + TREE.trunk.radius * share ** TREE.branching.taper;
  }
  // Soften the step at each fork.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = nodes.length - 1; i > 0; i--) {
      const { children, parent } = nodes[i];
      if (parent < 0 || children.length === 0) continue;
      const main = mainChild(nodes, i);
      nodes[i].radius = nodes[i].radius * 0.5 + (Math.min(nodes[parent].radius, nodes[i].radius * 1.6) + nodes[main].radius) * 0.25;
    }
  }
}

function setFlex(nodes: BranchNode[]) {
  nodes.forEach((node, i) => {
    if (i === 0 || node.kind === 'trunk') return;
    const parent = nodes[node.parent];
    const give = 0.0011 / (node.radius + 0.012) ** 0.85;
    node.flex = Math.min(0.2, parent.flex + node.position.distanceTo(parent.position) * give * 1.5);
  });
}

/** The child that carries on as the same branch: thickest, with a preference for going straight. */
export function mainChild(nodes: BranchNode[], i: number): number {
  const node = nodes[i];
  let best = node.children[0];
  let bestScore = -Infinity;
  const inbound = node.parent >= 0 ? node.position.clone().sub(nodes[node.parent].position).normalize() : UP;
  for (const c of node.children) {
    const straight = nodes[c].position.clone().sub(node.position).normalize().dot(inbound);
    const score = nodes[c].radius * (1 + 0.35 * straight);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

function growRoots(rng: Rng): { roots: Root[]; rootAngles: number[] } {
  const { count, reach } = TREE.roots;
  const roots: Root[] = [];
  const rootAngles: number[] = [];
  const grow = (start: Vector3, angle: number, length: number, radius: number, seed: number, first: boolean) => {
    const points: Vector3[] = [];
    const radii: number[] = [];
    const p = start.clone();
    const step = 0.2;
    for (let s = 0; s <= length; s += step) {
      const t = s / length;
      const r = radius * (1 - t) ** 1.25 + 0.018;
      const ground = terrainHeight(p.x, p.z);
      // Slope down out of the trunk, ride the surface with a few dips, then slip under the grass.
      const buried = ground + r * (0.62 - 1.5 * t * t) + noise3(s * 0.9, seed, 2) * 0.07 * t - 0.16 * t ** 3;
      const y = first ? buried + (start.y - ground) * Math.exp(-s * 2.1) : buried + (start.y - buried) * Math.exp(-s * 4);
      points.push(new Vector3(p.x, y, p.z));
      radii.push(r);
      const heading = angle + noise3(s * 0.75, seed, 0) * 0.95 * Math.min(1, s);
      p.x += Math.cos(heading) * step;
      p.z += Math.sin(heading) * step;
      if (first && s > length * 0.32 && s <= length * 0.32 + step && rng() < 0.75) {
        const side = rng() < 0.5 ? -1 : 1;
        grow(points[points.length - 1], heading + side * between(rng, 0.45, 0.8), length * between(rng, 0.4, 0.6), r * 0.72, seed + 50, false);
      }
    }
    roots.push({ points, radii });
  };
  for (let i = 0; i < count; i++) {
    const angle = ((i + between(rng, -0.33, 0.33)) / count) * Math.PI * 2;
    rootAngles.push(angle);
    const start = new Vector3(Math.cos(angle) * 0.35, 0.85, Math.sin(angle) * 0.35);
    grow(start, angle, reach * between(rng, 0.6, 1.1), between(rng, 0.24, 0.4), i * 9.7, true);
  }
  return { roots, rootAngles };
}
