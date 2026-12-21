import { Color, DataTexture, LinearMipmapLinearFilter, Mesh, MeshDepthMaterial, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, type BufferGeometry, type WebGLProgramParametersWithUniforms } from 'three';
import { windGlsl, windUniforms } from '../scene/wind';
import { createRng } from './random';

/** Oak bark: long plates split by dark fissures, drawn into a tileable height field. */
function barkTextures() {
  const w = 256, h = 512;
  const rng = createRng(77);
  const cells = Array.from({ length: 95 }, () => [rng(), rng(), 0.75 + rng() * 0.5]);
  const height = new Float32Array(w * h);
  const wave = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = y / h;
      const u = x / w + 0.018 * Math.sin(v * 12.566 + wave[0]) + 0.01 * Math.sin(v * 37.7 + wave[1] + Math.sin((x / w) * 6.283) * 2);
      let first = 9, second = 9;
      for (const [cx, cy, weight] of cells) {
        let dx = Math.abs(u - cx); dx = Math.min(dx % 1, 1 - (dx % 1));
        let dy = Math.abs(v - cy); dy = Math.min(dy, 1 - dy);
        // Stretched along the trunk, so the cracks run upwards.
        const d = Math.hypot(dx * 3.4, dy) * weight;
        if (d < first) { second = first; first = d; } else if (d < second) second = d;
      }
      const edge = Math.min(1, (second - first) * 13);
      height[y * w + x] = edge ** 0.6 * (0.82 + 0.18 * Math.sin(u * 125.66 + Math.sin(v * 25.13 + wave[2]) * 1.6)) + rng() * 0.07;
    }
  }
  const make = (paint: (value: number, out: Uint8Array, i: number) => void, srgb: boolean) => {
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) paint(height[i], data, i * 4);
    const texture = new DataTexture(data, w, h, RGBAFormat);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = 1006;
    texture.anisotropy = 4;
    if (srgb) texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  };
  return {
    map: make((v, out, i) => {
      const t = Math.min(1, v);
      out[i] = 92 + 150 * t; out[i + 1] = 84 + 150 * t; out[i + 2] = 78 + 145 * t; out[i + 3] = 255;
    }, true),
    bump: make((v, out, i) => {
      out[i] = out[i + 1] = out[i + 2] = Math.min(255, v * 235); out[i + 3] = 255;
    }, false),
  };
}

export function createWood(geometry: BufferGeometry) {
  const { map, bump } = barkTextures();
  const tint = new Color();
  const material = new MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 5, roughness: 0.95, metalness: 0, color: tint });
  const sway = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aFlex;\nvarying vec3 vTree;\n${windGlsl}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTree = position;\ntransformed += windAt(position, aFlex);');
  };
  material.onBeforeCompile = (shader) => {
    sway(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUpward;').replace('vTree = position;', 'vTree = position; vUpward = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTree;\nvarying vec3 vUpward;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // Moss and lichen gather on the shaded side, on top of roots and low limbs.
        float patchy = sin(vTree.x * 3.1 + sin(vTree.y * 2.3) * 1.4) * sin(vTree.z * 2.7 + sin(vTree.y * 1.9 + vTree.x) * 1.3);
        float shade = clamp(-vUpward.z * 0.45 - vUpward.x * 0.3 + vUpward.y * 0.75, 0.0, 1.0);
        float moss = smoothstep(0.25, 0.95, shade + patchy * 0.35) * (1.0 - smoothstep(1.0, 6.0, vTree.y)) * 0.55;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.2, 0.06) * (0.5 + diffuseColor.r), moss);
        // Damp and shadow where the wood meets the ground.
        diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(-0.25, 0.9, vTree.y));`,
      );
  };
  const depth = new MeshDepthMaterial();
  depth.onBeforeCompile = sway;
  const mesh = new Mesh(geometry, material);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, tint: material.color };
}
