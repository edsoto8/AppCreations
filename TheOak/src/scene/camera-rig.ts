import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { CAMERA, TREE } from '../config';
import { terrainHeight } from './terrain-height';

const { clamp, lerp, smoothstep, degToRad } = MathUtils;

/** The camera body never comes closer to the crown's centre than this. */
export const KEEP_OUT = TREE.crown.radius * 1.5;
const EYE_HEIGHT = 1.15;
/** What the opening view must contain, roots to crown, with air around it. */
const FRAME = { halfWidth: TREE.crown.radius * 1.33, halfHeight: 9, y: 5.7 };

interface View {
  azimuth: number;
  elevation: number;
  /** Apparent distance. Below KEEP_OUT the lens narrows instead of the camera moving in. */
  distance: number;
}

/**
 * Orbit camera for one tree: drag or arrow keys to orbit, wheel, pinch or +/- to zoom.
 * It cannot pass below the ground or into the crown.
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(36, 1, 0.5, 900);
  /** Turn off for reduced motion: moves land at once instead of gliding. */
  glide = true;
  onInteract: (pointer: string) => void = () => {};

  private home: View = { azimuth: 0, elevation: 0, distance: 30 };
  private goal: View = { ...this.home };
  private view: View = { ...this.home };
  private baseFov = 36;
  private pointers = new Map<number, { x: number; y: number }>();
  private spin = 0;
  private dirty = true;
  private look = new Vector3();
  private middle = { x: 0, z: 0 };

  constructor(private element: HTMLElement) {
    element.addEventListener('pointerdown', this.down);
    element.addEventListener('pointermove', this.move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) element.addEventListener(type, this.up);
    element.addEventListener('wheel', this.wheel, { passive: false });
    element.addEventListener('keydown', this.key);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Orbit around the middle of the crown, which is rarely straight above the trunk. */
  centerOn(points: Vector3[]) {
    const x = points.map((p) => p.x), z = points.map((p) => p.z);
    const mid = (v: number[]) => (v.reduce((a, b) => Math.min(a, b)) + v.reduce((a, b) => Math.max(a, b))) / 2;
    this.middle = { x: mid(x), z: mid(z) };
    this.dirty = true;
  }

  resize(width: number, height: number) {
    const aspect = width / height;
    // A narrow phone gets a wider lens, so the tree fits without retreating to the horizon.
    this.baseFov = lerp(54, 34, smoothstep(aspect, 0.45, 1.5));
    const half = Math.tan(degToRad(this.baseFov / 2));
    // Space for the control bar.
    const usable = clamp(1 - 90 / height, 0.7, 1);
    const distance = Math.max(FRAME.halfWidth / (half * aspect), FRAME.halfHeight / (half * usable)) + 2;
    const ratio = distance / this.home.distance;
    this.home = { azimuth: degToRad(CAMERA.azimuth), elevation: degToRad(CAMERA.elevation), distance };
    if (this.camera.userData.ready) {
      this.goal.distance *= ratio;
      this.view.distance *= ratio;
    } else {
      this.goal = { ...this.home };
      this.view = { ...this.home };
      this.camera.userData.ready = true;
    }
    this.camera.aspect = aspect;
    this.dirty = true;
  }

  reset() {
    this.spin = 0;
    // Take the short way round.
    const turns = Math.round((this.goal.azimuth - this.home.azimuth) / (Math.PI * 2));
    this.view.azimuth -= turns * Math.PI * 2;
    this.goal = { ...this.home };
    this.dirty = true;
  }

  /** Distance from the camera to the tree, for haze. */
  get distance() {
    return Math.hypot(this.camera.position.x, this.camera.position.z);
  }

  /** Current view, rounded; used by tests and the state readout. */
  get state() {
    return { ...this.view, position: this.camera.position.toArray(), fov: this.camera.fov };
  }

  /** Returns true while the view is changing. */
  update(seconds: number): boolean {
    if (this.spin && !this.pointers.size) {
      this.goal.azimuth += this.spin * seconds;
      this.spin *= Math.exp(-seconds * 4.5);
      if (Math.abs(this.spin) < 0.004) this.spin = 0;
    }
    const ease = this.glide ? 1 - Math.exp(-seconds * 7.5) : 1;
    let change = 0;
    for (const k of ['azimuth', 'elevation', 'distance'] as const) {
      const step = this.goal[k] - this.view[k];
      change += Math.abs(step) / (k === 'distance' ? this.home.distance : 1);
      this.view[k] = Math.abs(step) < 1e-5 ? this.goal[k] : this.view[k] + step * ease;
    }
    const moving = change > 1e-4 || this.dirty || this.spin !== 0;
    if (moving) this.place();
    this.dirty = false;
    return moving;
  }

  private place() {
    const { azimuth, elevation, distance } = this.view;
    const low = degToRad(CAMERA.minElevation), high = degToRad(CAMERA.maxElevation);
    // Zoomed in, looking up or down the tree follows the height of the orbit: roots, limbs, crown.
    const close = 1 - smoothstep(distance, KEEP_OUT * 0.55, Math.max(KEEP_OUT * 1.6, this.home.distance * 0.9));
    const rise = clamp((elevation - low) / ((high - low) * 0.7), 0, 1);
    // Up close to the roots, aim at the trunk itself.
    const lean = 1 - close * (1 - rise);
    this.look.set(this.middle.x * lean, lerp(FRAME.y - 0.35, lerp(1.3, 9.2, rise), close), this.middle.z * lean);

    const body = Math.max(distance, KEEP_OUT);
    const p = this.camera.position;
    p.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(body).add(this.look);
    // Outside the crown...
    const cy = TREE.crown.centerY;
    const { x: mx, z: mz } = this.middle;
    const gap = Math.hypot(p.x - mx, p.y - cy, p.z - mz);
    if (gap < KEEP_OUT) {
      const push = KEEP_OUT / gap;
      p.set(mx + (p.x - mx) * push, cy + (p.y - cy) * push, mz + (p.z - mz) * push);
    }
    // ...and above the grass.
    p.y = Math.max(p.y, terrainHeight(p.x, p.z) + EYE_HEIGHT);

    const narrow = Math.min(1, distance / KEEP_OUT);
    this.camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(degToRad(this.baseFov / 2)) * narrow));
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);
    this.camera.updateMatrixWorld();
  }

  private orbit(dx: number, dy: number) {
    this.goal.azimuth -= dx;
    this.goal.elevation = clamp(this.goal.elevation + dy, degToRad(CAMERA.minElevation), degToRad(CAMERA.maxElevation));
  }

  private zoom(factor: number) {
    this.goal.distance = clamp(this.goal.distance * factor, KEEP_OUT * 0.38, this.home.distance * 1.45);
  }

  /** Slower turning when zoomed in, so close views stay controllable. */
  private get pace() {
    return 0.0055 * clamp(this.goal.distance / KEEP_OUT, 0.4, 1);
  }

  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.spin = 0;
    try {
      this.element.setPointerCapture(e.pointerId);
    } catch {
      // The pointer has already gone.
    }
    this.element.classList.add('grabbing');
  };

  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const spread = () => {
      const [a, b] = [...this.pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const pair = this.pointers.size === 2;
    const before = pair ? spread() : 0;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pair) {
      const after = spread();
      if (before > 0 && after > 0) this.zoom(before / after);
      this.orbit(dx * this.pace * 0.5, dy * this.pace * 0.35);
      this.spin = 0;
    } else if (this.pointers.size === 1) {
      this.orbit(dx * this.pace, dy * this.pace * 0.75);
      if (this.glide) this.spin = clamp(-dx * this.pace * 22, -1.6, 1.6);
    }
    if (Math.abs(dx) + Math.abs(dy) > 0) this.onInteract(e.pointerType);
  };

  private up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (!this.pointers.size) this.element.classList.remove('grabbing');
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    const amount = clamp(e.deltaY * lines, -240, 240) * (e.ctrlKey ? 0.009 : 0.0013);
    this.zoom(Math.exp(amount));
    this.onInteract('mouse');
  };

  private key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const turn = 0.14;
    switch (e.key) {
      case 'ArrowLeft': this.orbit(turn, 0); break;
      case 'ArrowRight': this.orbit(-turn, 0); break;
      case 'ArrowUp': this.orbit(0, turn * 0.6); break;
      case 'ArrowDown': this.orbit(0, -turn * 0.6); break;
      case '+': case '=': this.zoom(0.86); break;
      case '-': case '_': this.zoom(1 / 0.86); break;
      case 'Home': case '0': this.reset(); break;
      default: return;
    }
    e.preventDefault();
    this.onInteract('keyboard');
  };
}
