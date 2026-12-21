import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshDepthMaterial, MeshLambertMaterial, Quaternion, Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { TREE } from '../config';
import type { Quality } from '../scene/quality';
import { windGlsl, windUniforms } from '../scene/wind';
import { clusterTexture } from './leaf-textures';
import { between, createRng, noise3 } from './random';
import { crownDepth, type Skeleton } from './skeleton';

export const rotateGlsl = /* glsl */ `
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;

/** A slightly cupped card, stem end at the origin. */
function card() {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0.1, 0, 0, 0, 0.5, 0, 0.1, -0.5, 1, -0.06, 0, 1, -0.16, 0.5, 1, -0.06]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0.2, 0, 1, 0, 0, 1, -0.2, 0, 1, 0.2, 0.15, 1, 0, 0.15, 1, -0.2, 0.15, 1]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 0.5, 0, 1, 0, 0, 1, 0.5, 1, 1, 1]), 2));
  g.setIndex([0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4]);
  return g;
}

/** Finds the middle of the nearest clump of foliage, for soft rounded shading. */
function billowCenters(points: Vector3[]) {
  const size = 2.1;
  const cells = new Map<string, { sum: Vector3; n: number }>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (const p of points) {
    const k = key(Math.floor(p.x / size), Math.floor(p.y / size), Math.floor(p.z / size));
    const cell = cells.get(k) ?? { sum: new Vector3(), n: 0 };
    cell.sum.add(p);
    cell.n++;
    cells.set(k, cell);
  }
  return (p: Vector3) => {
    const center = new Vector3(), c = new Vector3();
    let total = 0;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const cell = cells.get(key(Math.floor(p.x / size) + x, Math.floor(p.y / size) + y, Math.floor(p.z / size) + z));
      if (!cell) continue;
      c.copy(cell.sum).divideScalar(cell.n);
      const weight = cell.n * Math.exp(-c.distanceToSquared(p) * 0.9);
      center.addScaledVector(c, weight);
      total += weight;
    }
    return total > 0 ? center.divideScalar(total) : p.clone();
  };
}

export function createFoliage({ nodes }: Skeleton, quality: Quality) {
  const rng = createRng(TREE.seed + 1);
  // Leaves grow only on the finest wood.
  const fine = nodes.map((_, i) => i).filter((i) => nodes[i].kind === 'twig' || (nodes[i].kind === 'branch' && nodes[i].radius < 0.013));
  // Leave open pockets, so the crown breaks into billows with light between them.
  const anchors = fine.filter((i) => {
    const p = nodes[i].position;
    const inside = 1 - Math.min(1, crownDepth(p) / 0.7);
    return noise3(p.x * 0.62 + 9, p.y * 0.85, p.z * 0.62) + rng() * 0.3 > 0.02 + inside * 0.5;
  });
  const billows = billowCenters(anchors.map((i) => nodes[i].position));
  for (let i = anchors.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [anchors[i], anchors[j]] = [anchors[j], anchors[i]];
  }

  const count = quality.leafClusters;
  const swell = new Float32Array(count * 3);
  const place = new Float32Array(count * 4), turn = new Float32Array(count * 4), data = new Float32Array(count * 4);
  const out = new Vector3(), along = new Vector3(), face = new Vector3(), side = new Vector3();
  const q = new Quaternion(), roll = new Quaternion();
  const center = new Vector3(0, TREE.crown.centerY - 1, 0);
  const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

  for (let i = 0; i < count; i++) {
    const node = nodes[anchors[i % anchors.length]];
    const p = node.position;
    out.copy(p).sub(center).normalize();
    along.copy(p).sub(nodes[node.parent].position).normalize().addScaledVector(out, 0.7);
    along.x += between(rng, -0.8, 0.8);
    along.y += between(rng, -0.7, 0.55);
    along.z += between(rng, -0.8, 0.8);
    along.normalize();
    // Stand the card along the twig, then turn its face mostly to the sky.
    q.setFromUnitVectors(Y, along);
    face.copy(Z).applyQuaternion(q);
    side.copy(out).add(Y).addScaledVector(along, -along.dot(out) - along.y).normalize();
    const angle = Math.atan2(side.dot(new Vector3().crossVectors(along, face)), side.dot(face)) + between(rng, -1.25, 1.25);
    q.premultiply(roll.setFromAxisAngle(along, angle));
    const depth = Math.min(1.1, crownDepth(p));
    const billow = billows(p);
    const puff = p.clone().sub(billow);
    const lift = Math.min(1, puff.length() / 1.1);
    puff.normalize().multiplyScalar(0.85 * lift).addScaledVector(out, 0.6);
    puff.y += 0.12;
    puff.normalize();
    swell.set([puff.x, puff.y, puff.z], i * 3);
    place.set([p.x, p.y, p.z, between(rng, 0.6, 1.08) * quality.leafScale], i * 4);
    turn.set([q.x, q.y, q.z, q.w], i * 4);
    // Colour drifts in broad patches as well as leaf by leaf.
    const hue = Math.min(1, Math.max(0, 0.5 + noise3(p.x * 0.33, p.y * 0.4, p.z * 0.33) * 0.55 + between(rng, -0.33, 0.33)));
    const open = 0.3 + 0.7 * Math.min(1, depth) ** 1.8 * (0.6 + 0.4 * lift * (0.5 + 0.5 * puff.y)) * (0.75 + 0.25 * Math.min(1, Math.max(0, (p.y - 3) / 7)));
    data.set([rng(), hue, node.flex, open], i * 4);
  }

  const geometry = new InstancedBufferGeometry();
  geometry.index = card().index;
  geometry.attributes = card().attributes;
  geometry.setAttribute('aPlace', new InstancedBufferAttribute(place, 4));
  geometry.setAttribute('aTurn', new InstancedBufferAttribute(turn, 4));
  geometry.setAttribute('aData', new InstancedBufferAttribute(data, 4));
  geometry.setAttribute('aSwell', new InstancedBufferAttribute(swell, 3));
  geometry.instanceCount = count;

  const uniforms = {
    uLeafA: { value: new Color() }, uLeafB: { value: new Color() }, uLeafC: { value: new Color() },
    uDensity: { value: 1 }, uSize: { value: 1 }, uSun: { value: new Vector3(0, 1, 0) }, uSunColor: { value: new Color() },
    ...windUniforms,
  };
  const head = /* glsl */ `
    attribute vec4 aPlace; attribute vec4 aTurn; attribute vec4 aData;
    uniform float uDensity, uSize;
    ${windGlsl}${rotateGlsl}
    vec3 leafPoint(vec3 p) {
      // Each cluster has its own moment to open or let go.
      float open = smoothstep(0.0, 0.16, uDensity * 1.16 - aData.x);
      vec3 q = p * aPlace.w * uSize * open;
      float phase = aData.x * 40.0;
      q.z += (sin(uTime * 2.3 + phase) * 0.5 + sin(uTime * 3.7 + phase * 1.7) * 0.25) * 0.085 * uWind * p.y * p.y * open;
      q.x += sin(uTime * 1.9 + phase * 1.3) * 0.04 * uWind * p.y * open;
      return aPlace.xyz + turn(aTurn, q) + windAt(aPlace.xyz, aData.z);
    }`;
  const map = clusterTexture();
  const material = new MeshLambertMaterial({ map, alphaTest: 0.36, side: DoubleSide, alphaToCoverage: true });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${head}\nattribute vec3 aSwell;\nuniform vec3 uLeafA, uLeafB, uLeafC;\nvarying vec3 vLeaf;\nvarying float vOpen;`)
      // Lighting follows the billow a card belongs to more than the card itself, so the crown reads as soft masses.
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        vec3 own = turn(aTurn, normal);
        own *= sign(dot(own, aSwell) + 0.0001);
        vec3 objectNormal = normalize(mix(own, aSwell, 0.68));`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = leafPoint(position);
        vLeaf = mix(mix(uLeafA, uLeafB, smoothstep(0.05, 0.55, aData.y)), uLeafC, smoothstep(0.55, 1.0, aData.y)) * (0.86 + 0.28 * fract(aData.x * 91.7));
        vOpen = aData.w;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;\nvarying float vOpen;\nuniform vec3 uSun, uSunColor;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vLeaf * 1.4;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        // Sun glowing through thin leaves when you look towards it.
        vec3 sunView = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
        float through = pow(max(dot(-normalize(vViewPosition), sunView), 0.0), 2.0);
        totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (through * 0.55 + 0.05) * vOpen * vOpen;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vOpen;\nreflectedLight.directDiffuse *= mix(0.55, 1.0, vOpen);');
  };
  const depth = new MeshDepthMaterial({ map, alphaTest: 0.4, side: DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <begin_vertex>', 'vec3 transformed = leafPoint(position);');
  };

  const mesh = new Mesh(geometry, material);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  /** Places leaves can fall from. */
  const perches = anchors.slice(0, 400).map((i) => nodes[i].position);
  return { mesh, uniforms, perches };
}
