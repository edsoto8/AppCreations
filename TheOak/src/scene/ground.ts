import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, type Material, type Texture } from 'three';
import { TREE } from '../config';
import { rotateGlsl } from '../tree/foliage';
import { between, createRng, noise3 } from '../tree/random';
import type { Quality } from './quality';
import { terrainHeight } from './terrain-height';
import { windGlsl, windUniforms } from './wind';

const groundUniforms = {
  uGrassA: { value: new Color() }, uGrassB: { value: new Color() }, uGrassTip: { value: new Color() },
  uGrassHeight: { value: 1 }, uLitter: { value: 0 },
  uLeafA: { value: new Color() }, uLeafB: { value: new Color() }, uLeafC: { value: new Color() },
};

/** One function colours both the soil and the blades, so grass fades into ground without a seam. */
const meadowGlsl = /* glsl */ `
uniform vec3 uGrassA, uGrassB, uGrassTip;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
vec3 meadow(vec2 p) {
  float n = vnoise(p * 0.16) * 0.6 + vnoise(p * 0.55 + 7.0) * 0.4;
  return mix(uGrassA, uGrassB, smoothstep(0.25, 0.75, n)) * (0.88 + 0.24 * vnoise(p * 0.07 + 31.0));
}
`;

const upright = (count: number) => new BufferAttribute(new Float32Array(count * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3);

export function createTerrain() {
  // Rings that widen with distance: fine at the roots, coarse on the horizon.
  const rings = 110, spokes = 128;
  const position: number[] = [], index: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const radius = (r / rings) ** 2.4 * 420;
    for (let s = 0; s <= spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      position.push(x, terrainHeight(x, z), z);
      if (r < rings && s < spokes) {
        const i = r * (spokes + 1) + s, j = i + spokes + 1;
        index.push(i, i + 1, j, i + 1, j + 1, j);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, groundUniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGround;\nuniform float uLitter;\nuniform vec3 uLeafA, uLeafB;\n${meadowGlsl}`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 g = vGround.xz;
        float r = length(g);
        float fine = vnoise(g * 5.0) * 0.5 + vnoise(g * 17.0) * 0.5;
        float close = 1.0 - smoothstep(20.0, 60.0, r);
        diffuseColor.rgb = mix(meadow(g), mix(uGrassA, uGrassB, 0.55), smoothstep(30.0, 110.0, r) * 0.75) * mix(1.0, 0.62 + 0.55 * fine, close);
        // Bare earth and old leaf mould around the roots.
        float worn = 1.0 - smoothstep(1.6, 5.2, r + (vnoise(g * 0.9) - 0.5) * 3.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.115, 0.065) * (0.6 + 0.8 * fine), worn * 0.62);
        float fallen = uLitter * (1.0 - smoothstep(4.0, 12.5, r)) * smoothstep(0.42, 0.75, fine);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(uLeafA, uLeafB, vnoise(g * 9.0)) * 0.8, fallen * 0.6);`);
  };
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function createGrass(quality: Quality) {
  const rng = createRng(TREE.seed + 2);
  // One tuft: a few crossed, leaning blades.
  const position: number[] = [], index: number[] = [];
  const blades = quality.name === 'low' ? 5 : 6;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + rng();
    const ox = between(rng, -0.17, 0.17), oz = between(rng, -0.17, 0.17), h = between(rng, 0.55, 1);
    const w = 0.026, lean = between(rng, 0.08, 0.3);
    const cx = Math.cos(a), cz = Math.sin(a), n = position.length / 3;
    const at = (side: number, y: number, bend: number) => position.push(ox + cx * side - cz * bend, y * h, oz + cz * side + cx * bend);
    at(-w, 0, 0); at(w, 0, 0); at(-w * 0.7, 0.55, lean * 0.3); at(w * 0.7, 0.55, lean * 0.3); at(0, 1, lean);
    index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4);
  }
  const count = quality.grassTufts;
  const tuft = new Float32Array(count * 4), look = new Float32Array(count * 2);
  for (let i = 0; i < count; ) {
    const radius = 36 * rng() ** 0.62;
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    // Sparse in the shade by the trunk, thick in the open.
    if (radius < 1.5 || rng() > 0.25 + (radius - 1.5) / 6) continue;
    const clump = 0.75 + noise3(x * 0.3, 2, z * 0.3) * 0.4;
    const edge = 1 - Math.max(0, (radius - 26) / 10) * 0.75;
    tuft.set([x, terrainHeight(x, z) - 0.02, z, between(rng, 0.24, 0.52) * clump * edge * Math.min(1, 0.45 + radius / 11)], i * 4);
    look.set([rng() * Math.PI * 2, rng()], i * 2);
    i++;
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', upright(position.length / 3));
  geometry.setIndex(index);
  geometry.setAttribute('aTuft', new InstancedBufferAttribute(tuft, 4));
  geometry.setAttribute('aLook', new InstancedBufferAttribute(look, 2));
  geometry.instanceCount = count;
  const material = new MeshLambertMaterial({ side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, groundUniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aTuft; attribute vec2 aLook;\nuniform float uGrassHeight;\nvarying vec3 vBlade;\n${windGlsl}${meadowGlsl}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', /* glsl */ `
        float c = cos(aLook.x), s = sin(aLook.x);
        vec3 transformed = vec3(position.x * c - position.z * s, position.y * aTuft.w * uGrassHeight, position.x * s + position.z * c);
        transformed += aTuft.xyz + windAt(aTuft.xyz, position.y * position.y * 0.055);
        vBlade = mix(meadow(aTuft.xz) * 0.72, mix(meadow(aTuft.xz), uGrassTip, 0.35 + 0.5 * aLook.y), position.y * position.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBlade;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;');
  };
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Fallen leaves lying in the grass, thickest under the crown. */
export function createLitter(quality: Quality, map: Texture) {
  const rng = createRng(TREE.seed + 3);
  const count = quality.litter;
  const place = new Float32Array(count * 4), look = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const radius = 1.2 + 12 * rng() ** 0.85, a = rng() * Math.PI * 2;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    place.set([x, terrainHeight(x, z) + between(rng, 0.03, 0.13), z, between(rng, 0.16, 0.27)], i * 4);
    look.set([rng() * Math.PI * 2, rng(), between(rng, -0.45, 0.45), rng()], i * 4);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5]), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  geometry.setAttribute('normal', upright(4));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.setAttribute('aPlace', new InstancedBufferAttribute(place, 4));
  geometry.setAttribute('aLook', new InstancedBufferAttribute(look, 4));
  geometry.instanceCount = count;
  const material = new MeshLambertMaterial({ map, alphaTest: 0.4, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, groundUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aPlace; attribute vec4 aLook;\nuniform float uLitter;\nuniform vec3 uLeafA, uLeafB, uLeafC;\nvarying vec3 vLeaf;\n${rotateGlsl}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', /* glsl */ `
        float c = cos(aLook.x), s = sin(aLook.x);
        vec3 transformed = position * aPlace.w * smoothstep(0.0, 0.15, uLitter * 1.15 - aLook.y);
        transformed.y = transformed.x * aLook.z + transformed.z * (aLook.w - 0.5) * 0.7;
        transformed = vec3(transformed.x * c - transformed.z * s, transformed.y, transformed.x * s + transformed.z * c) + aPlace.xyz;
        vLeaf = mix(mix(uLeafA, uLeafB, aLook.w), uLeafC, step(0.75, aLook.y) * 0.7) * 1.25;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vLeaf;');
  };
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Hedgerows and low woodland on the horizon, softened by haze. */
export function createDistance() {
  const lines = [
    { radius: 150, height: 5, seed: 3 },
    { radius: 235, height: 11, seed: 41 },
    { radius: 340, height: 20, seed: 87 },
  ].map(({ radius, height, seed }) => {
    // Overlapping round crowns along a gently rolling line.
    const rng = createRng(seed);
    const steps = 2400;
    const top = new Float32Array(steps + 1);
    const wood = (a: number) => noise3(Math.cos(a) * 2.6 + seed, 1, Math.sin(a) * 2.6);
    for (let i = 0; i < steps; i++) top[i] = height * 0.22 * (1 + wood((i / steps) * Math.PI * 2));
    for (let n = 0; n < 1500; n++) {
      const at = rng() * steps;
      const size = height * between(rng, 0.16, 0.5) * (0.75 + 0.5 * wood((at / steps) * Math.PI * 2));
      const half = (size * between(rng, 0.5, 0.95) * steps) / (radius * Math.PI * 2);
      const base = height * 0.2;
      for (let i = Math.ceil(at - half); i <= at + half; i++) {
        const k = (i + steps) % steps;
        top[k] = Math.max(top[k], base + size * Math.sqrt(Math.max(0, 1 - ((i - at) / half) ** 2)));
      }
    }
    top[steps] = top[0];
    const position: number[] = [], index: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      position.push(x, -8, z, x, top[i] - 1.5 + height * 0.035 * noise3(i * 0.9, seed, 0), z);
      if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setIndex(index);
    return new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide, toneMapped: false }));
  });
  return { lines, tint: (c: Color) => lines.forEach((l) => (l.material as Material & { color: Color }).color.copy(c)) };
}

export { groundUniforms };
