import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from 'three';
import { between, createRng, type Rng } from './random';

/** Traces one round-lobed oak leaf, stem at the origin, growing along -y (up on a canvas). */
function oakLeaf(ctx: CanvasRenderingContext2D, length: number, light: number, rng: Rng) {
  const lobes = 3.6 + rng() * 0.9;
  const outline = (side: number) => {
    const points: [number, number][] = [];
    for (let i = 0; i <= 44; i++) {
      const t = i / 44;
      const envelope = Math.sin(Math.PI * t ** 1.35) ** 0.75 * 0.33 + 0.012;
      const lobe = 0.52 + 0.48 * Math.abs(Math.sin(Math.PI * (t * lobes + (side > 0 ? 0.12 : 0)))) ** 0.7;
      points.push([side * envelope * lobe * length, -t * length]);
    }
    return points;
  };
  const path = [...outline(-1), ...outline(1).reverse()];
  const grey = (v: number) => `rgb(${v},${v},${v})`;
  ctx.fillStyle = grey(light);
  ctx.beginPath();
  path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.fill();
  // One half a shade darker, as if folded along the midrib.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = grey(light * 0.84);
  ctx.fillRect(0, -length * 1.1, length, length * 1.2);
  ctx.strokeStyle = grey(Math.min(255, light * 1.14));
  ctx.lineWidth = Math.max(1, length * 0.018);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -length);
  for (let v = 0.2; v < 0.85; v += 0.16) {
    for (const side of [-1, 1]) {
      ctx.moveTo(0, -v * length);
      ctx.lineTo(side * length * 0.26, -(v + 0.13) * length);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function toTexture(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const { width, height } = canvas;
  const source = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((height - 1 - y) * width + x) * 4, to = (y * width + x) * 4;
      // Transparent pixels keep a mid tone, or mipmaps would give every leaf a black rim.
      const value = source[from + 3] > 8 ? source[from] : 190;
      data[to] = data[to + 1] = data[to + 2] = value;
      data[to + 3] = source[from + 3];
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function paint(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  draw(ctx);
  return toTexture(canvas, ctx);
}

/** A spray of leaves on a short twig, used on each leaf card. */
export function clusterTexture() {
  const rng = createRng(303);
  const size = 512;
  return paint(size, (ctx) => {
    ctx.strokeStyle = 'rgb(120,120,120)';
    ctx.lineWidth = 4;
    const stem = (t: number): [number, number] => [size * (0.5 + 0.05 * Math.sin(t * 4)), size * (1 - t * 0.8)];
    ctx.beginPath();
    for (let t = 0; t <= 1; t += 0.1) ctx.lineTo(...stem(t));
    ctx.stroke();
    const leaves = 46;
    for (let i = 0; i < leaves; i++) {
      const t = i / (leaves - 1);
      const [x, y] = stem(0.1 + t * 0.9);
      ctx.save();
      const side = i % 2 ? 1 : -1;
      const angle = side * between(rng, 0.3, 1.7) * (1.05 - t * 0.7);
      // Most leaves sit out on short side shoots, which leaves see-through gaps between them.
      const shoot = size * between(rng, 0, 0.27) * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.8));
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -shoot);
      ctx.stroke();
      ctx.translate(0, -shoot);
      ctx.rotate(between(rng, -0.6, 0.6));
      ctx.scale(between(rng, 0.75, 1.1), 1);
      oakLeaf(ctx, size * between(rng, 0.13, 0.19), between(rng, 160, 235), rng);
      ctx.restore();
    }
  });
}

export function singleLeafTexture() {
  const rng = createRng(12);
  return paint(128, (ctx) => {
    ctx.translate(64, 122);
    ctx.scale(1.15, 1);
    oakLeaf(ctx, 114, 215, rng);
  });
}
