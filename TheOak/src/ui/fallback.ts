import { SEASONS, type SeasonName } from '../seasons/palette';
import { noise3 } from '../tree/random';
import type { Skeleton } from '../tree/skeleton';

const NOTES: Record<SeasonName, string> = {
  spring: 'Spring: fresh, light-green leaves are opening, and the branches still show between them.',
  summer: 'Summer: the canopy is full and deep green, broad enough to shade the whole rise.',
  autumn: 'Autumn: the crown has turned amber and russet, and leaves gather in the grass.',
  winter: 'Winter: the branches are bare, from the heavy lower limbs to the finest twigs.',
};

/** WebGL needs a real probe: some browsers expose the API and still refuse a context. */
export function webglAvailable(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** Draws the same oak flat, for browsers without WebGL. */
export class Fallback {
  private canvas = document.getElementById('drawing') as HTMLCanvasElement;

  constructor(private skeleton: Skeleton, private season: SeasonName) {
    document.getElementById('fallback')!.hidden = false;
    window.addEventListener('resize', () => this.draw());
    this.show(season);
  }

  show(season: SeasonName) {
    this.season = season;
    document.getElementById('season-note')!.textContent = NOTES[season];
    this.draw();
  }

  private draw() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.canvas.width = w * ratio;
    this.canvas.height = h * ratio;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const s = SEASONS[this.season];
    const scale = Math.min(w / 21, h / 15.5);
    ctx.scale(ratio, ratio);
    ctx.translate(w / 2, h - scale * 1.5);
    ctx.scale(scale, -scale);
    ctx.fillStyle = s.grassB;
    ctx.beginPath();
    ctx.ellipse(0, -0.35, 9.5, 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    const { nodes, roots } = this.skeleton;
    ctx.strokeStyle = s.bark;
    ctx.lineCap = 'round';
    for (const { points, radii } of roots) {
      for (let i = 1; i < points.length; i++) {
        ctx.lineWidth = radii[i] * 1.6;
        ctx.beginPath();
        ctx.moveTo(points[i - 1].x, points[i - 1].y);
        ctx.lineTo(points[i].x, points[i].y);
        ctx.stroke();
      }
    }
    for (const node of nodes) {
      ctx.lineCap = node.position.y < 0.7 ? 'butt' : 'round';
      if (node.parent < 0 || node.position.y < 0) continue;
      const from = nodes[node.parent].position;
      ctx.lineWidth = Math.max(0.02, node.radius * 2 * (1 + 0.6 * Math.exp(-node.position.y * 1.6)));
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(node.position.x, node.position.y);
      ctx.stroke();
    }
    const colors = [s.leafA, s.leafB, s.leafC];
    nodes.forEach(({ kind, position: p }, i) => {
      if (kind !== 'twig' || ((i * 0.618) % 1) > s.leafDensity * 0.75) return;
      ctx.fillStyle = colors[Math.min(2, Math.max(0, Math.floor(1.5 + noise3(p.x, p.y, p.z) * 1.6 + ((i * 0.377) % 1) - 0.5)))];
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 0.15, 0.09, i, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}
