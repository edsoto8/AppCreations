# The Oak

A mature oak on a quiet grassy rise, in 3D. Orbit it, zoom in on the bark, and take it through spring,
summer, autumn and winter. The tree is grown in code from a fixed seed, so it has the same shape on every
visit and in every season. There are no models, images or outside requests.

## Technology

TypeScript, Vite and Three.js. The build folds everything, fonts included, into one `dist/index.html`.

## Run it

Run these from this `TheOak/` folder (Node 22 or newer):

```bash
npm install
npm run dev        # development server, http://localhost:5173
npm run build      # type-check, then build dist/index.html
npm run preview    # serve the build, http://localhost:4173
npm test           # structure and season tests
```

## Controls

| Action | Mouse | Touch | Keyboard (scene focused) |
|---|---|---|---|
| Orbit | Drag | Drag | Arrow keys |
| Zoom | Scroll | Pinch | `+` and `-` |
| Reset view | Button | Button | `Home`, or the button |

If the system asks for reduced motion, the breeze starts paused and seasons and camera moves change at
once. **Play motion** turns the breeze on. Ending the address with `#spring`, `#summer`, `#autumn` or
`#winter` opens in that season.

## Adjust it

| To change | Edit |
|---|---|
| Tree shape | `TREE` in `src/config.ts`: `seed`, `crown`, `trunk`, `limbs`, `branching`, `roots` |
| Seasonal colours, leaf density, light | `SEASONS` in `src/seasons/palette.ts` |
| Wind | `WIND.strength` and `WIND.speed` in `src/config.ts` |
| Opening view | `CAMERA` in `src/config.ts` |
| Leaf counts and shadow quality by device | `src/scene/quality.ts` |
| Opening season | `OPENING_SEASON` in `src/main.ts` |
