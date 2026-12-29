# The plan

A plan is a small JSON object. Distances are metres. `at` is `[x, z]` seen from above. Unknown fields are errors, and every problem is listed at once.

```json
{
  "name": "Two rooms",
  "seed": "amber-19",
  "mood": "lantern",
  "chambers": [
    { "id": "door", "at": [0, 0], "radius": 7, "height": 7 },
    { "id": "hall", "at": [34, 6], "radius": 16, "height": 16, "floor": -2.5, "waterfall": true }
  ],
  "tunnels": [{ "from": "door", "to": "hall", "width": 3.4, "height": 3.8, "bend": 0.5 }],
  "features": { "crystals": 1.2, "mushrooms": 0.5 }
}
```

The shortest plan is `{ "seed": "moth", "size": "medium" }`. The chambers are then drawn from the seed: 3 for `small`, 5 for `medium`, 9 for `large`.

## Top level

| Field | Default | Notes |
|---|---|---|
| `seed` | 1 | number or text. Same plan and seed, same cave |
| `mood` | `lantern` | `lantern`, `crystal` or `deepgreen`. Can be changed later without a rebuild |
| `chambers` | drawn from the seed | 1 to 24 |
| `tunnels` | none | up to 60 |
| `route` | longest walk without repeats | list of chamber ids joined by tunnels. The ride follows it. A chamber may appear twice |
| `features` | all 1 | amounts from 0 to 2: `stalactites`, `crystals`, `mushrooms`, `lanterns`, `boulders`, `pillars`, `motes` |
| `name` | "Cave" | text for your page |

## Chamber

| Field | Default | Range |
|---|---|---|
| `id` | `c1`, `c2`... | letters, digits, `-`, `_` |
| `at` | needed | each number -150 to 150 |
| `radius` | 9 | 4 to 24 |
| `height` | 0.9 of the radius | 4 to 24 |
| `floor` | 0 | -40 to 40 |
| `terraces` | a fifth of the height | 0 to 6: how high the shelves climb away from the trail |
| `pool` | false | needs a radius of 7 |
| `waterfall` | false | adds a pool. Needs a height of 6 |
| `chasm` | false | `true` or `{ "width": 5 to 12, "depth": 4 to 14 }`. Adds a rope bridge on the trail |
| `skylight` | false | a shaft with daylight |
| `crystals`, `mushrooms`, `pillars` | 0.5, 0.35, 1 | 0 to 2, multiplied by the amount in `features` |

A chamber can have a chasm or a pool, not both.

## Tunnel

`from`, `to`, `width` (2.4 to 8, default 3.6), `height` (2.6 to 8, default 3.8), `bend` (0 straight to 1, default 0.4).

## Rules that keep a cave walkable

- Every chamber must be reachable from the first one.
- At least 4 m of rock between two chambers.
- A tunnel may rise at most 0.34 m for each metre between the chamber walls.
- Tunnels cannot cross, pass over each other, or run through a third chamber. The floor is one height per point of the map.

## Composing a good one

- **Start narrow, then open up.** A 7 m room and a low tunnel make a 16 m hall feel huge.
- **One sight per chamber.** Waterfall, chasm, skylight, grove. Leave quiet tunnels between them.
- **Mix warm and cold.** Lanterns stand on the trail, crystals off it. Cut `crystals` to 0.1 in one chamber and raise it in the next.
- **Drop the floor.** 2 to 3 m between chambers gives views down into the next room.
- **Keep it small.** Five chambers are about 150 m of trail. Bigger caves get a coarser mesh to stay in budget.
