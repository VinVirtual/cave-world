<p align="center"><img src="docs/hall.jpg" width="960" height="540" alt="A waterfall drops into a dark pool in a tall cave. Blue and violet crystals light the wet rock and are mirrored in the water. A lantern lights a stone pillar and the path on the right."></p>

# cave-world

[![test](https://github.com/VinVirtual/cave-world/actions/workflows/test.yml/badge.svg)](https://github.com/VinVirtual/cave-world/actions/workflows/test.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Grow an underground world in code for [three.js](https://threejs.org) and walk, fly or ride through it. There are no models or textures to download: a few lines of JSON become the whole cave.

It is one ES module with three.js as its only dependency, packaged as a [Claude Code](https://claude.com/claude-code) skill (`SKILL.md` tells the assistant how to use it). It works by hand too.

Watch the example: [`examples/lantern-deep/lantern-deep.mp4`](examples/lantern-deep/lantern-deep.mp4), 30 seconds, silent. It was drawn from this [plan](examples/lantern-deep/plan.json).

```js
import { createCave } from './cave-world/index.js'

const cave = await createCave({ seed: 'moth', size: 'medium', mood: 'lantern' })
scene.add(cave)

// every frame
cave.update(seconds)
cave.ride(camera, progress)      // 0 to 1 along the route

// any time
cave.setMood('crystal')
```

## What you get

- **Rock with real shape**: displaced walls with ledges, chiselled blocks, pillars and terraces, textured from three sides in the shader, so there are no seams and nothing stretches.
- **Things to find**: stalactites and stalagmites, glowing crystals, giant mushrooms, a rope bridge over a chasm, a waterfall with mist, pools, skylights, lanterns and drifting motes.
- **Light with depth**: every lamp and crystal throws soft shadows on the rock and glows in the haze. This is worked out once, while the cave is built, so forty lamps cost the same as one.
- **Three moods**: warm lantern, cold crystal and deep green. They change light, fog and colour at once, without a rebuild.
- **Ride, walk or fly**: a camera rail that turns to look at the sights, a walker that climbs small steps and stops at edges, and a flying camera. Keyboard, mouse and touch. The camera cannot leave the cave.
- **Placement rules**: nothing stands on the trail, nothing hangs low over it, and items on the same layer do not overlap.
- **Same seed, same cave**, to the last byte. Phone and desktop get the same items in the same places.
- **Good manners**: it stops in hidden tabs and off screen, holds still for people who ask for reduced motion, lowers its resolution when frames are slow, can be built in a worker, and frees everything on `dispose()`.

<p align="center"><img src="docs/moods.jpg" width="960" height="180" alt="The same waterfall hall three times: in the lantern mood with blue and violet crystals and a warm lamp, in the colder crystal mood, and in the deep green mood"></p>

<p align="center"><img src="docs/grove.jpg" width="960" height="540" alt="A wide chamber with a giant mushroom glowing pale green, a tall blue crystal cluster, stalactites, and a lantern on the path between them"></p>

## How it works

1. **Plan**: the JSON is checked. Every chamber must be reachable, tunnels must not be too steep or cross, and every problem is listed in plain words.
2. **Layout and field**: chambers, tunnels and layered noise become one function that says how much open room there is at any point. The trail is carved last, so rock never blocks it.
3. **Placement**: items are chosen from that function, clear of the trail and of each other.
4. **Mesh**: the function is sampled on a grid, floating rock is removed, and a mesh is wrapped round what is left.
5. **Light**: soft-shadowed light is stored on the mesh, and in a small 3D texture for the haze.
6. **Draw**: a handful of shaders multiply the stored light by the mood's colours.

More in [`references/how-it-works.md`](references/how-it-works.md).

## Measured

The example cave, 24 views along the ride, drawn by headless Chrome. Raw numbers: [`docs/measured.json`](docs/measured.json).

| | Desktop tier | Phone tier |
|---|---|---|
| Picture | 1280x720 | 585x1266 (390x844 at 1.5) |
| Triangles in the cave, and the budget | 377,892 of 520,000 | 149,470 of 190,000 |
| Draw calls, middle and worst view, and the budget | 15 and 48 of 90 | 12 and 23 of 60 |
| Triangles drawn, middle and worst view | 218,353 and 591,417 | 63,911 and 104,304 |
| Geometry sent to the graphics card | 12.4 MB | 5.7 MB |
| Time to build, one run in Node on this machine | 2.6 s | 0.9 s |

On desktop the pool is a real mirror, so views of it draw the scene twice. The worst view counts both passes.

The module's source is 161 KB, 52 KB compressed with gzip, plus three.js and a plan of about 1 KB. Everything else is made on the visitor's device while the page loads.

## Limits

- **Not tested on a real phone.** The phone budget is a design target, measured in a phone-sized window of desktop Chrome. Try it on real phones before you rely on it.
- **No frame rate is claimed.** The measurements were drawn by the processor, not a graphics card. The haze is the heaviest part: it reads a 3D texture 5 times (phone) or 10 times (desktop) for each pixel.
- **One floor per point of the map.** Tunnels cannot pass over or under each other. No ladders, swimming, climbing or falling.
- **The light is stored.** Lamps cannot move, and items do not cast shadows on the rock, apart from a soft dark ring at their feet. Only the visitor's torch is live, and it has no shadow.
- **The cave has its own materials.** three.js lights do not light it, and it does not light your models. Add a light near them.
- **Detail stops at the cell size** (0.36 m or 0.58 m). Finer relief is in the shader, so outlines close to the camera are smooth.
- Collision treats items as upright cylinders. A flying camera collides with rock, not with items.
- The mirror in a pool is for the desktop tier and one pool at a time. Phones get a soft reflection of the light.
- WebGL 2 with `WebGLRenderer` only, not `WebGPURenderer`. Browser checks pass on Linux in Chrome, with three.js 0.170 and 0.188. Not tested in Safari or Firefox.

## Install

```bash
git clone https://github.com/VinVirtual/cave-world ~/.claude/skills/cave-world
npm install --prefix ~/.claude/skills/cave-world
~/.claude/skills/cave-world/check_env.sh
```

| Needed | Why | Licence |
|---|---|---|
| Node.js 20 or newer | the scripts | MIT |
| three.js 0.170 or newer | your page and the example | MIT |
| playwright-core and Chrome or Chromium | stills, film, measuring, browser checks | Apache-2.0; Chrome is freeware, Chromium BSD-3-Clause and others |
| ffmpeg | only for `film` | LGPL or GPL, depending on the build |

## Quick start

```bash
C=~/.claude/skills/cave-world/cave-world
$C new my-cave --seed moth          # a folder with the module, three.js and a page
$C serve my-cave                    # open the address it prints

$C plan moth --out plan.json        # a plan to edit
$C validate plan.json               # problems, or triangles against the budget
$C still --dir my-cave --u 0.3 --out look.png
$C measure --dir my-cave
```

Or ask Claude: "Make a crystal cave people can walk through behind my landing page."

- [`references/plan.md`](references/plan.md): every field of the plan, and how to compose a good cave
- [`references/api.md`](references/api.md): every call, option and budget

## Tests

```bash
./cave-world test     # 80 unit tests, no browser needed
./cave-world smoke    # 7 checks in Chrome: shaders, worker, walking, flying, moods, pausing, disposal
```

The unit tests cover plan checks, connected chambers, trail clearance, floor continuity, spacing, seeded builds that match byte for byte, triangle budgets, collision under random walks and wild flights, the rail, controls, disposal and the file server. GitHub runs the unit tests and the budget check. The browser checks are run by hand.

## Safety

A plan is only numbers, choices and names. It is checked field by field, with limits on counts and sizes, and the example page shows names as text, never as HTML. `serve` listens on 127.0.0.1 only and does not follow links out of its folder.

## Licence

MIT, see [`LICENSE`](LICENSE). Everything in the pictures is made by this code. See [`ASSETS.md`](ASSETS.md).
