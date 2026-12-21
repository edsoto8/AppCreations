# CLAUDE.md

Guidance for working in `TheOak/`. Commands and the "where to adjust" table are in `README.md`.

## Structure

- `src/config.ts`: tree, wind and camera settings
- `src/tree/`: seeded random, `skeleton.ts` (branch graph, no meshes), `wood-geometry.ts`, bark, foliage
- `src/scene/`: `stage.ts` (renderer, lights, frame), camera rig, ground, sky, wind, falling leaves, quality tiers
- `src/seasons/`: `palette.ts` (data) and `transition.ts` (blending)
- `src/ui/`: controls and the no-WebGL drawing

## Rules

- Never use `Math.random()` for anything that shapes the tree; use `createRng`. Quality tiers may change
  detail but not the skeleton.
- Wood, leaves and their shadow materials share `windAt()` in `scene/wind.ts`. Move one and you must move
  all, or leaves come off their twigs.
- Materials extend Three.js shaders by replacing `#include` chunks, so recheck them after a Three.js upgrade.
  Geometry without a `normal` attribute is flat-shaded and breaks those replacements.
- The build must stay a single file with no outside requests.
- `window.oak` exposes the running scene in development only.
