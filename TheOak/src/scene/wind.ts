import { WIND } from '../config';

/** Shared by wood, leaves and shadows so everything attached stays attached. */
export const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: WIND.strength as number },
};

export const windGlsl = /* glsl */ `
uniform float uTime;
uniform float uWind;
vec3 windAt(vec3 p, float flex) {
  float gust = 0.5 + 0.5 * sin(dot(p.xz, vec2(0.21, 0.13)) - uTime * 0.7 + sin(uTime * 0.23) * 2.0);
  vec3 sway = vec3(
    sin(uTime * 1.15 + p.x * 0.55 + p.y * 0.35),
    0.45 * sin(uTime * 1.6 + p.z * 0.7 + p.x * 0.3),
    cos(uTime * 0.95 + p.z * 0.5 + p.y * 0.3));
  return (sway * (0.35 + 0.65 * gust) + vec3(0.8, -0.1, 0.4) * gust) * flex * uWind;
}
`;

export function advanceWind(seconds: number) {
  windUniforms.uTime.value += seconds * WIND.speed;
}
