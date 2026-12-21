import './ui/style.css';
import { CameraRig } from './scene/camera-rig';
import { chooseQuality } from './scene/quality';
import { Stage } from './scene/stage';
import { SEASON_NAMES, type SeasonName } from './seasons/palette';
import { SeasonTransition } from './seasons/transition';
import { growSkeleton } from './tree/skeleton';
import { Controls } from './ui/controls';
import { Fallback, webglAvailable } from './ui/fallback';

const OPENING_SEASON: SeasonName = 'summer';

/** A link ending in #autumn opens in autumn. */
function seasonFromLink(): SeasonName | undefined {
  return SEASON_NAMES.find((s) => s === location.hash.slice(1));
}

function rememberInLink(season: SeasonName) {
  try {
    history.replaceState(null, '', `#${season}`);
  } catch {
    // Some embedded frames refuse; the page works without it.
  }
}

function start() {
  const season = seasonFromLink() ?? OPENING_SEASON;
  const loading = document.getElementById('loading')!;
  const canvas = document.getElementById('view') as HTMLCanvasElement;

  const showDrawing = () => {
    canvas.hidden = true;
    const drawing = new Fallback(growSkeleton(), season);
    const controls = new Controls(season, { season: (s) => (drawing.show(s), rememberInLink(s)), motion() {}, reset() {} });
    controls.hide('hint', 'actions', 'loading');
  };
  if (!webglAvailable()) return showDrawing();

  const rig = new CameraRig(canvas);
  let stage: Stage;
  try {
    const skeleton = growSkeleton();
    rig.centerOn(skeleton.nodes.map((n) => n.position));
    stage = new Stage(canvas, rig, skeleton, chooseQuality());
  } catch (error) {
    console.error(error);
    return showDrawing();
  }

  const transition = new SeasonTransition(season);
  const controls = new Controls(season, {
    season(name) {
      transition.go(name, controls.reducedMotion);
      if (controls.reducedMotion) stage.falling.clear();
      stage.applySeason(transition.state);
      rememberInLink(name);
      stale = true;
    },
    motion() {
      stale = true;
    },
    reset: () => rig.reset(),
  });
  rig.onInteract = () => controls.dismissHint();
  window.addEventListener('hashchange', () => {
    const wanted = seasonFromLink();
    if (wanted) controls.setSeason(wanted);
  });

  let stale = true;
  const resize = () => {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    stage.resize(clientWidth, clientHeight);
    rig.resize(clientWidth, clientHeight);
    stale = true;
  };
  const sizeWatcher = new ResizeObserver(resize);
  sizeWatcher.observe(canvas);
  resize();
  stage.applySeason(transition.state);
  canvas.addEventListener('webglcontextrestored', () => (stage.applySeason(transition.state), (stale = true)));

  let last = performance.now();
  const frame = (now: number) => {
    const raw = (now - last) / 1000;
    const seconds = Math.min(0.05, raw);
    last = now;
    rig.glide = !controls.reducedMotion;
    const moved = rig.update(seconds);
    const turning = transition.update(Math.min(0.25, raw));
    if (turning) stage.applySeason(transition.state);
    if (controls.playing) stage.breathe(seconds, transition.state.falling);
    // With motion paused and nothing changing, leave the last frame up and save the battery.
    if (moved || turning || controls.playing || stale) {
      stale = false;
      stage.draw();
      if (raw < 0.5 && stage.watchSpeed(raw)) resize();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    frame(now);
    canvas.classList.add('ready');
    loading.hidden = true;
  });

  if (import.meta.env.DEV) Object.assign(window, { oak: { rig, stage, transition, controls } });
}

// Let the first words paint before the tree takes the main thread.
requestAnimationFrame(() => setTimeout(start, 0));
