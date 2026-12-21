import { CustomToneMapping, Color, DirectionalLight, Fog, HemisphereLight, MathUtils, PCFShadowMap, Scene, ShaderChunk, Vector3, WebGLRenderer } from 'three';
import type { SeasonState } from '../seasons/palette';
import { createWood } from '../tree/bark';
import { createFoliage } from '../tree/foliage';
import { singleLeafTexture } from '../tree/leaf-textures';
import type { Skeleton } from '../tree/skeleton';
import { buildWood } from '../tree/wood-geometry';
import type { CameraRig } from './camera-rig';
import { FallingLeaves } from './falling-leaves';
import { createDistance, createGrass, createLitter, createTerrain, groundUniforms } from './ground';
import type { Quality } from './quality';
import { createSky } from './sky';
import { advanceWind } from './wind';

// AgX rolls highlights off gently but drains colour; put some of the richness back.
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = pow( AgXToneMapping( color ), vec3( 1.1 ) );
    return max( mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 1.24 ), 0.0 );
  }`,
);

/** Where the sun stands, seen from the opening view: ahead and to the left. */
const SUN_AZIMUTH = MathUtils.degToRad(-42);

/** Everything on the canvas: builds the scene, applies a season, draws a frame. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly falling: FallingLeaves;
  private scene = new Scene();
  private fog = new Fog('#ffffff', 40, 300);
  private sun = new DirectionalLight('#ffffff', 3);
  private ambient = new HemisphereLight('#ffffff', '#888888', 1);
  private sky = createSky();
  private distance = createDistance();
  private wood;
  private foliage;
  private frame = 0;
  private pixelRatio: number;
  private slow = 0;

  constructor(canvas: HTMLCanvasElement, private rig: CameraRig, skeleton: Skeleton, private quality: Quality) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.wood = createWood(buildWood(skeleton, quality.woodDetail));
    this.foliage = createFoliage(skeleton, quality);
    const leaf = singleLeafTexture();
    this.falling = new FallingLeaves(leaf, this.foliage.perches);

    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(quality.shadowMap);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 13, bottom: -13, near: 5, far: 95 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 2.2;
    sun.shadow.intensity = 0.9;
    sun.target.position.set(0, 4.5, 0);

    this.scene.fog = this.fog;
    this.scene.add(this.sky.mesh, ...this.distance.lines, createTerrain(), createGrass(quality), createLitter(quality, leaf), this.wood.mesh, this.foliage.mesh, this.falling.mesh, sun, sun.target, this.ambient);
  }

  resize(width: number, height: number) {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
  }

  applySeason(s: SeasonState) {
    const height = MathUtils.degToRad(s.sunHeight);
    const toSun = new Vector3(Math.sin(SUN_AZIMUTH) * Math.cos(height), Math.sin(height), Math.cos(SUN_AZIMUTH) * Math.cos(height));
    this.sun.position.copy(this.sun.target.position).addScaledVector(toSun, 45);
    this.sun.color.copy(s.sun);
    this.sun.intensity = s.sunPower;
    this.ambient.color.copy(s.ambientSky);
    this.ambient.groundColor.copy(s.ambientGround);
    this.ambient.intensity = s.ambientPower;

    const sky = this.sky.uniforms;
    sky.uTop.value.copy(s.skyTop);
    sky.uLow.value.copy(s.skyLow);
    sky.uCloud.value.copy(s.cloud);
    sky.uCloudAmount.value = s.cloudAmount;
    sky.uSun.value.copy(toSun);
    sky.uSunColor.value.copy(s.sun);
    this.fog.color.copy(s.skyLow);
    this.distance.tint(s.distance);

    this.wood.tint.copy(s.bark);
    const leaf = this.foliage.uniforms;
    for (const u of [leaf, groundUniforms]) {
      u.uLeafA.value.copy(s.leafA);
      u.uLeafB.value.copy(s.leafB);
      u.uLeafC.value.copy(s.leafC);
    }
    leaf.uDensity.value = s.leafDensity;
    leaf.uSize.value = s.leafSize;
    leaf.uSun.value.copy(toSun);
    leaf.uSunColor.value.copy(s.sun).multiplyScalar(s.sunPower * 0.4);
    this.foliage.mesh.visible = s.leafDensity > 0.001;
    this.falling.tint([s.leafA, s.leafB, s.leafC]);

    groundUniforms.uGrassA.value.copy(s.grassA);
    groundUniforms.uGrassB.value.copy(s.grassB);
    groundUniforms.uGrassTip.value.copy(s.grassTip);
    groundUniforms.uGrassHeight.value = s.grassHeight;
    groundUniforms.uLitter.value = s.litter;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Move the breeze on. Not called while motion is paused. */
  breathe(seconds: number, fallingPerSecond: number) {
    advanceWind(seconds);
    this.falling.update(seconds, fallingPerSecond);
    if (this.frame % this.quality.shadowEvery === 0) this.renderer.shadowMap.needsUpdate = true;
  }

  draw() {
    this.frame++;
    // Haze starts behind the tree however far back the camera stands.
    this.fog.near = this.rig.distance + 12;
    this.fog.far = this.rig.distance + 390;
    this.renderer.render(this.scene, this.rig.camera);
  }

  /** Steps resolution down on devices that can't keep up. Returns true if it changed. */
  watchSpeed(seconds: number): boolean {
    this.slow = this.slow * 0.95 + (seconds > 0.03 ? 0.05 : 0);
    if (this.slow < 0.8 || this.pixelRatio <= 1) return false;
    this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
    this.slow = 0;
    return true;
  }

  get background() {
    return new Color().copy(this.fog.color);
  }
}
