# API

`three` is a peer dependency (0.170 or newer, `WebGLRenderer`). `src/build.js` and `src/plan.js` do not import it.

## createCave(plan, options) → Promise\<Cave\>

| Option | Default | |
|---|---|---|
| `tier` | a guess | `'desktop'` or `'phone'` |
| `worker` | false | build off the main thread. The module files must be served as they are; a bundler must understand `new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })` |
| `onProgress(fraction, step)` | | for a progress bar |
| `signal` | | an `AbortSignal` to cancel |

A bad plan rejects with `PlanError`, whose `problems` is a list of sentences.

## Cave (a `THREE.Group`)

| | |
|---|---|
| `update(seconds)` | call once a frame |
| `ride(camera, u)` | puts the camera on the rail, `u` from 0 to 1. `rail.length` is in metres |
| `setMood(name, amount = 1)` | an amount under 1 blends towards the mood. Call it each frame for a slow change |
| `setTorch(position, power = 3)` | the visitor's own lamp, or `null` |
| `setReducedMotion(on)` | stops flicker, drift and pulse; slows the water |
| `space` | collision and floor, below |
| `stats()` | triangles, items, lights, voxel size |
| `dispose()` | frees every geometry, material, texture and render target, and leaves the scene |

Set `renderer.toneMapping = THREE.ACESFilmicToneMapping` and an exposure of about 1.35. The materials give off linear light and expect it.

The cave has its own light, worked out while it is built. three.js lights in your scene do not light it, and its lamps do not light your objects. To light a character, add a three.js light near it, or read `cave.data.lights`.

## space

| | |
|---|---|
| `room(x, y, z)` | metres to the nearest wall, roughly; negative inside rock |
| `floorHeight(x, z)` | height of the floor where a person can stand, or `null` |
| `groundAt(x, z)` | `{ y, surface: 'rock' \| 'bridge' \| 'water', depth }` or `null` |
| `walk(feet, dx, dz)` | the new `{ x, y, z, surface }`. Slides along walls, climbs up to 0.55 m, refuses drops over 0.75 m and water over 0.45 m |
| `fly(from, dx, dy, dz, radius)` | the new position, never inside rock |
| `pushInside(point, radius)`, `rescue(point)` | get a point out of the rock, or back to the rail |
| `clearView(a, b)` | true when no rock is between two `[x, y, z]` points |

`walk` needs a start that is standable: use `cave.data.start`, or a point where `floorHeight` is not `null`.

## CaveControls(cave, camera, element, { mode, onMode })

Modes `ride`, `walk`, `fly`; `setMode(mode)`, `update(dt)`, `dispose()`. Keys: W A S D or arrows, E and Q for up and down, Shift to hurry. Touch: the left part of the picture moves, the rest looks. `stick` holds the thumb position, so a page can draw it. The element needs `tabindex="0"` and `touch-action: none`.

## startLoop({ renderer, cave, frame, resize, adaptive })

Runs `frame(dt, clock)`. Stops in hidden tabs and off screen, follows the system's reduced-motion setting, and lowers the pixel ratio when frames take longer than about 25 ms. Returns `{ running, ratio, stop() }`.

## buildCave(plan, { tier, onProgress, pause })

The plain-data half: works in Node, a worker or a page. `new Cave(data)` turns the result into three.js objects. The data can be cloned or sent between threads (`transferables(data)`).

## Budgets

| | desktop | phone |
|---|---|---|
| Mesh cell | 0.36 m | 0.58 m |
| Rock from the grid, triangles | 330,000 | 120,000 |
| Items, triangles | 190,000 | 70,000 |
| Draw calls in one view | 90 | 60 |
| Haze steps for each pixel | 10 | 5 |
| Pool | real mirror, half size | soft reflection of the light |
| Motes | 1,100 | 320 |
| Highest pixel ratio | 2 | 1.5 |

A cave that would pass a triangle budget is built again with a coarser cell. Draw calls are measured, not enforced.
