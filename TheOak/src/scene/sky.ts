import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { windUniforms } from './wind';

/** A painted sky: deep overhead, warm at the horizon, with slow high cloud. */
export function createSky() {
  const uniforms = {
    uTop: { value: new Color() }, uLow: { value: new Color() }, uCloud: { value: new Color() },
    uCloudAmount: { value: 0.5 }, uSun: { value: new Vector3() }, uSunColor: { value: new Color() },
    uTime: windUniforms.uTime,
  };
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uTop, uLow, uCloud, uSun, uSunColor;
      uniform float uCloudAmount, uTime;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return v; }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec3 color = mix(uLow, uTop, pow(smoothstep(0.0, 0.27, up), 0.9));
        float glow = max(dot(d, uSun), 0.0);
        color = mix(color, uSunColor, pow(glow, 5.0) * 0.2 + pow(glow, 60.0) * 0.35);
        vec2 p = d.xz / (up + 0.16) * vec2(0.8, 1.25) + uTime * 0.0035;
        float c = smoothstep(0.72 - uCloudAmount * 0.3, 1.05, fbm(p + fbm(p * 1.7) * 0.6));
        color = mix(color, uCloud, c * smoothstep(0.02, 0.16, up) * 0.85);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h(gl_FragCoord.xy) - 0.5) / 255.0;
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(1, 48, 32), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}
