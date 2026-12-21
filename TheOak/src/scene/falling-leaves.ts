import { Color, DoubleSide, Euler, InstancedMesh, Matrix4, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3, type Texture } from 'three';
import { createRng } from '../tree/random';
import { terrainHeight } from './terrain-height';

interface Leaf { active: boolean; age: number; rest: number; p: Vector3; phase: number; speed: number; size: number }

/** The occasional leaf letting go. Runs on the motion clock, so Pause holds leaves in mid-air. */
export class FallingLeaves {
  readonly mesh: InstancedMesh;
  private leaves: Leaf[];
  private rng = createRng(5);
  private wait = 0.6;
  private matrix = new Matrix4();
  private q = new Quaternion();
  private e = new Euler();
  private s = new Vector3();

  constructor(map: Texture, private perches: Vector3[], count = 26) {
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), new MeshLambertMaterial({ map, alphaTest: 0.4, side: DoubleSide }), count);
    this.mesh.frustumCulled = false;
    this.leaves = Array.from({ length: count }, () => ({ active: false, age: 0, rest: 0, p: new Vector3(), phase: 0, speed: 1, size: 0.2 }));
    this.write();
  }

  tint(colors: Color[]) {
    const c = new Color();
    this.leaves.forEach((_, i) => this.mesh.setColorAt(i, c.copy(colors[i % colors.length]).multiplyScalar(1.5)));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  get airborne() {
    return this.leaves.filter((l) => l.active).length;
  }

  clear() {
    for (const leaf of this.leaves) leaf.active = false;
    this.write();
  }

  update(seconds: number, perSecond: number) {
    const rng = this.rng;
    this.wait -= seconds;
    if (perSecond > 0.35 && this.wait <= 0) {
      this.wait = (0.35 + rng() * 1.5) / perSecond;
      const leaf = this.leaves.find((l) => !l.active);
      if (leaf) {
        leaf.p.copy(this.perches[Math.floor(rng() * this.perches.length)]);
        Object.assign(leaf, { active: true, age: 0, rest: 0, phase: rng() * 6.28, speed: 0.75 + rng() * 0.5, size: 0.19 + rng() * 0.1 });
      }
    }
    for (const leaf of this.leaves) {
      if (!leaf.active) continue;
      const floor = terrainHeight(leaf.p.x, leaf.p.z) + 0.07;
      if (leaf.p.y > floor) {
        leaf.age += seconds;
        const t = leaf.age * 1.9 + leaf.phase;
        leaf.p.x += (Math.sin(t) * 0.75 + 0.32) * seconds;
        leaf.p.z += (Math.cos(t * 0.8) * 0.6 + 0.16) * seconds;
        leaf.p.y = Math.max(floor, leaf.p.y - leaf.speed * (0.75 + 0.45 * Math.cos(t * 2)) * seconds);
      } else if ((leaf.rest += seconds) > 6) leaf.active = false;
    }
    this.write();
  }

  private write() {
    this.leaves.forEach((leaf, i) => {
      const size = leaf.active ? leaf.size * Math.min(1, leaf.age * 3) * Math.min(1, 6 - leaf.rest) : 0;
      const t = leaf.age * 1.9 + leaf.phase;
      const landed = leaf.rest > 0 ? 0.15 : 1;
      this.e.set(-Math.PI / 2 + Math.sin(t) * 0.8 * landed, Math.cos(t * 0.8) * 0.7 * landed, t * 0.6);
      this.mesh.setMatrixAt(i, this.matrix.compose(leaf.p, this.q.setFromEuler(this.e), this.s.setScalar(Math.max(0, size))));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
