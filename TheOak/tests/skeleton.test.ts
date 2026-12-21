import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TREE } from '../src/config';
import { KEEP_OUT } from '../src/scene/camera-rig';
import { branchStrands, buildWood } from '../src/tree/wood-geometry';
import { growSkeleton } from '../src/tree/skeleton';

const tree = growSkeleton();

describe('oak skeleton', () => {
  it('grows the same tree every time', () => {
    const again = growSkeleton();
    expect(again.nodes.length).toBe(tree.nodes.length);
    expect(again.nodes.map((n) => [n.position.toArray(), n.radius])).toEqual(tree.nodes.map((n) => [n.position.toArray(), n.radius]));
    expect(again.roots).toEqual(tree.roots);
  });

  it('is one connected tree with no stray pieces', () => {
    tree.nodes.forEach((n, i) => {
      if (i === 0) return;
      expect(n.parent).toBeGreaterThanOrEqual(0);
      expect(n.parent).toBeLessThan(i);
      expect(n.position.distanceTo(tree.nodes[n.parent].position)).toBeLessThan(0.7);
    });
  });

  it('never gets thicker away from the trunk by more than bark noise', () => {
    for (const n of tree.nodes) if (n.parent >= 0) expect(n.radius).toBeLessThanOrEqual(tree.nodes[n.parent].radius * 1.05);
  });

  it('starts every side branch inside its parent and tapers to a fine tip', () => {
    const forks = new Set(tree.nodes.map((n) => n.position));
    for (const s of branchStrands(tree)) {
      expect(forks.has(s.points[0])).toBe(true);
      expect(s.radii.at(-1)).toBeLessThan(0.012);
    }
  });

  it('faces its bark outwards, so the sun lights the right side', () => {
    const { position, normal } = buildWood(tree, 0.6).attributes;
    const index = buildWood(tree, 0.6).index!;
    let agree = 0;
    const v = (k: number) => new Vector3().fromBufferAttribute(position, index.getX(k));
    for (let i = 0; i < index.count; i += 3) {
      const face = v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i)));
      if (face.dot(new Vector3().fromBufferAttribute(normal, index.getX(i))) >= 0) agree++;
    }
    expect(agree / (index.count / 3)).toBeGreaterThan(0.97);
  });

  it('keeps every branch clear of the closest camera position', () => {
    const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
    const x = mid(tree.nodes.map((n) => n.position.x)), z = mid(tree.nodes.map((n) => n.position.z));
    const furthest = Math.max(...tree.nodes.map(({ position: p }) => Math.hypot(p.x - x, p.y - TREE.crown.centerY, p.z - z)));
    // One metre of leaves beyond the last twig, and the near clipping plane.
    expect(furthest + 1.5).toBeLessThan(KEEP_OUT);
  });

  it('keeps the trunk still and lets twigs move', () => {
    expect(tree.nodes.filter((n) => n.kind === 'trunk').every((n) => n.flex === 0)).toBe(true);
    expect(Math.max(...tree.nodes.map((n) => n.flex))).toBeGreaterThan(0.05);
  });
});
