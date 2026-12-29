---
name: cave-world
description: Grow a seeded underground world in code for three.js that visitors walk, fly or ride through, with no models or textures to download. A small JSON plan (seed, chambers, tunnels, mood, features) becomes rock walls with ledges and terraces, stalactites, glowing crystals, giant mushrooms, rope bridges over chasms, a waterfall with mist, mirror pools, lanterns, skylights and drifting motes, with volumetric haze, baked soft shadows, collision, a walkable floor, a camera rail, touch controls, and phone and desktop budgets. Use when the user wants a cave, cavern, grotto, mine, tunnel, dungeon, crystal cave, mushroom grove or any underground scene in the browser; a procedural or seeded 3D environment; an explorable background or level for a site or game; a cave flythrough video; or says a procedural cave looks like grey noise, is too dark, too heavy for phones, or lets the camera go through walls.
---

# cave-world

Plan → layout → field → placement → mesh → light → three.js group. `S=~/.claude/skills/cave-world` below.

```
$S/cave-world            command line (check, new, plan, validate, serve, still, film, measure, smoke, test)
$S/src/index.js          the module           $S/references/api.md           every call and option
$S/src/plan.js           plan checks          $S/references/plan.md          every plan field, and how to compose one
$S/examples/lantern-deep a finished page      $S/references/how-it-works.md  stages, and where to change things
```

## Workflow

1. **Check**: `$S/check_env.sh`. three.js is needed. Chrome and ffmpeg are only for pictures, film and measuring. Missing packages: `npm install --prefix $S`.
2. **Ask what it is for**, if it is not clear: a page people explore, a background behind text, a game level, or a video. That sets the size and the mode.
3. **Draw a plan.** Quick: `$S/cave-world plan moth --size medium --out plan.json`, try a few seeds. Composed: write the chambers yourself, following `references/plan.md`. For a page that must impress, compose it: one sight for each chamber, narrow before wide, warm next to cold.
4. **Validate**: `$S/cave-world validate plan.json`. It lists every problem in plain words, then prints triangles against the budget for both tiers.
5. **Make the page.**
   - New: `$S/cave-world new my-cave --plan plan.json`. The folder holds three.js, the module and a page with ride, walk and fly. Serve it with `$S/cave-world serve my-cave`.
   - Existing project: copy `src/` in, for example as `cave-world/`, install `three`, and use the code below.
6. **Look at it.** `$S/cave-world still --dir my-cave --u 0.2 --out .scratch/a.png`, at five or more places along the ride and in each mood you use. Read the pictures. Then fix the plan, not the shader: see "When it looks poor".
7. **Measure**: `$S/cave-world measure --dir my-cave`. Tell the user the numbers and which machine drew them. Without a graphics card, frame times say nothing about their visitors' devices.
8. **Test on a real phone** before calling it done, or say that nobody has.

## In your own scene

```js
import * as THREE from 'three'
import { createCave, CaveControls, startLoop } from './cave-world/index.js'

const canvas = document.querySelector('canvas')            // tabindex="0", touch-action: none
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.35
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 220)

const plan = await (await fetch('plan.json')).json()
const cave = await createCave(plan, { worker: true, onProgress: (f, step) => showProgress(f, step) })
scene.add(cave)

const controls = new CaveControls(cave, camera, canvas, { mode: 'ride' })   // or 'walk', 'fly'
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix() }
const loop = startLoop({ renderer, cave, resize, frame: (dt) => { controls.update(dt); renderer.render(scene, camera) } })
addEventListener('resize', resize)
// leaving the page: loop.stop(); controls.dispose(); cave.dispose()
```

- **Scroll-driven ride**: skip the controls and call `cave.ride(camera, progress)` with the scroll progress from 0 to 1.
- **A character**: move it with `cave.space.walk(feet, dx, dz)`, starting from `cave.data.start`. Light it with a three.js light of its own.
- **Slow mood change**: call `cave.setMood('crystal', 1 - Math.exp(-dt * 2))` each frame for a few seconds.
- **React**: create in an effect, pass an `AbortSignal`, dispose in the clean-up.

## Rules

- Keep the ride as the first view for visitors who only watch, and always offer it: not everyone can use the keys.
- Keep `startLoop`, or do what it does: pause when hidden, follow reduced motion, lower the resolution when slow.
- Build with `worker: true` on pages with other things on them. A desktop cave takes seconds.
- Never move the camera without `space.walk`, `space.fly` or the rail. That is what keeps it inside.
- Put text over the cave only on a solid or shaded panel. The light behind it changes.
- Do not promise a frame rate you did not measure on that device.

## When it looks poor

| You see | Do this |
|---|---|
| Too dark | more `lanterns`, crystals of 0.6 or more in the dark chamber, exposure up to 1.6, or a torch |
| Flat, one colour | alternate chambers: lanterns only, then crystals; or add a skylight |
| No sense of size | taller chamber (14 or more), narrow tunnel before it, `terraces` 3. Chambers wider than 7 m get far-off lanterns by themselves |
| Washed out | lower the exposure; fewer crystals in small rooms |
| Empty | `stalactites` 1.5, `pillars` 1.5, mushrooms in one chamber only |
| The ride misses the sight | set `route` so the ride passes through; the camera turns to waterfalls, skylights and big crystals by itself |

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| `The cave plan has N problems` | each line says what and where. Usual ones: chambers closer than 4 m, a tunnel steeper than 0.34, crossing tunnels |
| Black picture | no WebGL 2, or the camera was not placed: call `cave.ride(camera, 0)` |
| Colours look harsh and clipped | tone mapping is off. Set `ACESFilmicToneMapping` |
| `The cave worker could not start` | the page is opened from `file://`, or the bundler does not handle module workers. Serve it, or use `worker: false` |
| My model is black in the cave | cave light does not reach other materials. Add a light near the model |
| Slow on a phone | pass `tier: 'phone'`, a smaller plan, and check that `startLoop` is used |
| Two different caves for one seed | the plan differs. Sizes, features and order of chambers count too |

## Limits

One floor level per point of the map (no tunnel over another). No ladders, swimming or falling. Nothing breaks or moves apart from water, light and motes. WebGL 2 only. The rest is in the README.
