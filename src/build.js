// Builds everything that needs no graphics: checked plan in, plain arrays out. It runs the same in a page, a worker and Node.
import { validatePlan } from './plan.js'
import { createLayout, poolDepth } from './layout.js'
import { createField } from './field.js'
import { finishMesh, keepOneCave, sampleField, surfaceNets } from './mesher.js'
import { placeFeatures, solidsOf } from './placement.js'
import { bakeLight, lightVolume, roomSampler } from './light.js'
import { Soup, addBoulder, addBridge, addCrystals, addLantern, addMushroom, addSpike, waterfallShape } from './props.js'
import { createSpace, poolReach } from './space.js'
import { planRail, settleRail } from './rail.js'
import { TIERS } from './tiers.js'
import { clamp, createNoise, smoothstep } from './random.js'

const append = (list, more) => { const out = new list.constructor(list.length + more.length); out.set(list); out.set(more, list.length); return out }

/** Cuts one big mesh into square pieces, so the ones behind the camera are not drawn. */
export function splitMesh(mesh, size) {
  const { positions, indices } = mesh, parts = new Map()
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, key = `${Math.floor(positions[a] / size)}/${Math.floor(positions[a + 2] / size)}`
    parts.has(key) ? parts.get(key).push(t) : parts.set(key, [t])
  }
  const widths = { positions: 3, normals: 3, amounts: 4, warm: 4, glow: 4, tints: 4, emits: 4 }
  return [...parts.values()].map((triangles) => {
    const seen = new Map(), order = [], index = new Uint32Array(triangles.length * 3)
    triangles.forEach((t, n) => { for (let c = 0; c < 3; c++) { const v = indices[t + c]; let id = seen.get(v); if (id === undefined) { id = order.length; seen.set(v, id); order.push(v) } index[n * 3 + c] = id } })
    const out = { indices: order.length < 65536 ? Uint16Array.from(index) : index }
    for (const [name, w] of Object.entries(widths)) if (mesh[name]) { out[name] = new mesh[name].constructor(order.length * w); order.forEach((v, i) => { for (let k = 0; k < w; k++) out[name][i * w + k] = mesh[name][v * w + k] }) }
    return out
  })
}

const soupMesh = (soup) => ({ positions: new Float32Array(soup.positions), normals: new Float32Array(soup.normals), tints: new Float32Array(soup.tints), emits: new Float32Array(soup.emits), indices: new Uint32Array(soup.indices) })

/**
 * Builds a cave. `pause(fraction, step)` is awaited now and then, so a page can draw a progress bar and stay alive.
 * Everything in the result is plain data and can be sent from a worker.
 */
export async function buildCave(input, { tier = 'desktop', onProgress = () => {}, pause = async () => {} } = {}) {
  if (!Object.hasOwn(TIERS, tier)) throw new Error(`tier must be one of ${Object.keys(TIERS).join(', ')}`)
  const limits = TIERS[tier], plan = validatePlan(input), layout = createLayout(plan), field = createField(layout)
  const step = (name, from, to) => async (f) => { onProgress(from + (to - from) * clamp(f, 0, 1), name); await pause() }
  await step('placing', 0, 0.05)(1)
  const { items, lights } = placeFeatures(field)

  // Sample, and take a coarser grid if the cave is too big for the budget.
  const rough = planRail(layout), open = rough[Math.min(4, rough.length - 1)]
  let voxel = limits.voxel, grid, rock
  for (let attempt = 0; ; attempt++) {
    grid = await sampleField(field, voxel, step('carving', 0.05, 0.4))
    keepOneCave(grid, open)
    rock = finishMesh(surfaceNets(grid))
    const over = Math.max(grid.data.length / limits.cells, rock.indices.length / 3 / limits.rockTriangles)
    if (over <= 1 || attempt === 4) break
    voxel *= Math.max(1.06, Math.sqrt(over) * 1.03)
  }

  const shapes = shapeProps(items, limits)
  const contacts = contactShade(items), wobble = createNoise(`wet/${plan.seed}`), floorCell = (x, z) => Math.round((x - grid.min[0]) / grid.voxel) + grid.nx * Math.round((z - grid.min[2]) / grid.voxel)
  const falls = layout.pools.filter((p) => p.fall)
  const wetness = (x, y, z, ny) => {
    let w = 0.24 + 0.34 * wobble(x * 0.13, y * 0.1, z * 0.13)
    w = Math.max(w, (grid.wet[floorCell(x, z)] ?? 0) * smoothstep(2.4, 0.2, Math.abs(y - (grid.floors[floorCell(x, z)] ?? y))))
    for (const p of falls) w = Math.max(w, 1.1 - Math.hypot(x - p.fall.x, z - p.fall.z) / 5.5)
    // Feet keep the trail dry and dusty.
    return ny > 0.4 ? w * smoothstep(0.7, 2.4, grid.trails[floorCell(x, z)] ?? 9) : w
  }
  const volume = await lightVolume(grid, lights, limits.volume, step('lighting the air', 0.4, 0.6))
  const start = rock.positions.length / 3
  const solid = { positions: append(rock.positions, new Float32Array(shapes.stone.positions)), normals: append(rock.normals, new Float32Array(shapes.stone.normals)), indices: append(rock.indices, Uint32Array.from(shapes.stone.indices, (i) => i + start)) }
  Object.assign(solid, await bakeLight(solid, { grid, lights, volume, contacts, wetness }, step('lighting the rock', 0.6, 0.92)))
  const props = soupMesh(shapes.props), crystals = soupMesh(shapes.crystals)
  Object.assign(props, await bakeLight(props, { grid, lights, volume }, step('lighting the props', 0.92, 0.98)))

  const pools = layout.pools.map((b) => ({ x: b.x, z: b.z, level: b.level, radius: b.radius, reach: poolReach(b), fall: b.fall, surface: poolSurface(b, grid, limits.detail) }))
  const bridges = items.filter((i) => i.kind === 'bridge'), solids = solidsOf(items)
  const space = createSpace({ grid, bridges, pools, solids, rail: { points: rough } }), rail = settleRail(rough, space)
  const { wet, trails, evaluated, ...kept } = grid
  const data = {
    plan, tier, voxel, grid: kept, rail, bridges, pools, solids, items, lights,
    halos: [...shapes.lamps.map((p) => ({ kind: 0, at: p, size: 1.5 })), ...items.filter((i) => i.kind === 'crystals').map((i) => ({ kind: 1, at: [0, 1, 2].map((k) => [i.x, i.y, i.z][k] + i.axis[k] * i.size * 0.9), size: i.size * 3.4 })), ...items.filter((i) => i.kind === 'mushroom' && i.height > 1.3).map((i) => ({ kind: 2, at: [i.x, i.y + i.height * 0.74, i.z], size: i.cap * 3.2 }))],
    skylights: layout.skylights.map((s) => ({ x: s.x, z: s.z, radius: s.radius, top: s.top - 0.2, bottom: layout.floorAt(s.x, s.z) })),
    sights: sightsOf(layout, items), volume: { size: volume.size, min: volume.min, span: volume.span, texels: volume.texels },
    rock: splitMesh(solid, limits.chunk), props: splitMesh(props, limits.chunk), crystals: splitMesh(crystals, limits.chunk),
    falls: falls.map((p) => ({ ...soupMesh(waterfallShape(p.fall, p.level, limits.detail)), fall: p.fall, level: p.level })),
    start: startPoint(space, rail),
  }
  data.stats = { rockTriangles: rock.indices.length / 3, propTriangles: (shapes.stone.indices.length + props.indices.length + crystals.indices.length) / 3, items: items.length, lights: lights.length, chunks: data.rock.length, voxel, gridCells: grid.data.length, evaluated }
  onProgress(1, 'done')
  return data
}

/** Makes the item shapes, with less detail when they would pass the triangle budget. */
function shapeProps(items, limits) {
  for (let detail = limits.detail; ; detail *= 0.8) {
    const stone = new Soup(), props = new Soup(), crystals = new Soup(), lamps = []
    for (const i of items) {
      if (i.kind === 'stalactite' || i.kind === 'stalagmite') addSpike(stone, i, detail, i.kind === 'stalactite')
      else if (i.kind === 'boulder') addBoulder(stone, i, detail)
      else if (i.kind === 'crystals') addCrystals(crystals, i, detail)
      else if (i.kind === 'mushroom') addMushroom(props, i, detail)
      else if (i.kind === 'lantern') lamps.push(addLantern(props, i.x, i.y, i.z, i.turn))
      else if (i.kind === 'bridge') lamps.push(...addBridge(props, i))
    }
    if (stone.triangles + props.triangles + crystals.triangles <= limits.propTriangles || detail < 0.2) return { stone, props, crystals, lamps }
  }
}

/** Soft dark rings where items meet the ground. */
function contactShade(items) {
  const cell = 3, map = new Map(), feet = items.filter((i) => ['mushroom', 'stalagmite', 'boulder', 'lantern'].includes(i.kind)).map((i) => ({ x: i.x, y: i.y, z: i.z, r: i.kind === 'mushroom' ? i.cap * 0.3 : i.kind === 'lantern' ? 0.12 : i.radius ?? i.size })).filter((f) => f.r > 0.1)
  for (const f of feet) for (let i = Math.floor((f.x - f.r * 2) / cell); i <= Math.floor((f.x + f.r * 2) / cell); i++) for (let k = Math.floor((f.z - f.r * 2) / cell); k <= Math.floor((f.z + f.r * 2) / cell); k++) { const key = i * 4096 + k; map.has(key) ? map.get(key).push(f) : map.set(key, [f]) }
  return (x, y, z) => { let s = 1; for (const f of map.get(Math.floor(x / cell) * 4096 + Math.floor(z / cell)) ?? []) if (Math.abs(y - f.y) < f.r + 0.4) s *= 0.45 + 0.55 * smoothstep(f.r * 0.8, f.r * 2, Math.hypot(x - f.x, z - f.z)); return s }
}

/** The water surface: a grid of small squares wherever the pool bed is below the water level. */
function poolSurface(basin, grid, detail) {
  const step = grid.voxel * (detail < 1 ? 2 : 1.5), reach = poolReach(basin) + 1.5, n = Math.ceil((reach * 2) / step), room = roomSampler(grid), positions = [], index = new Map(), indices = []
  const wet = (x, z) => room(x, basin.level, z) > -grid.voxel * 1.6 && poolDepth(basin, () => 0, x, z) > -0.45
  const id = (i, k) => { const key = i * 4096 + k; if (!index.has(key)) { index.set(key, positions.length / 3); positions.push(basin.x - reach + i * step, basin.level, basin.z - reach + k * step) } return index.get(key) }
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
    if (![[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => wet(basin.x - reach + (i + a) * step, basin.z - reach + (k + b) * step))) continue
    const a = id(i, k), b = id(i + 1, k), c = id(i + 1, k + 1), d = id(i, k + 1)
    indices.push(a, d, b, b, d, c)
  }
  // Depth under each corner, for colour and the soft edge.
  const depths = new Float32Array(positions.length / 3)
  for (let v = 0; v < depths.length; v++) { let y = basin.level; const x = positions[v * 3], z = positions[v * 3 + 2]; if (room(x, y, z) <= 0) { depths[v] = Math.max(-0.4, room(x, y, z)); continue } while (room(x, y, z) > 0 && basin.level - y < 3) y -= 0.1; depths[v] = basin.level - y }
  return { positions: new Float32Array(positions), depths, indices: new Uint32Array(indices) }
}

function sightsOf(layout, items) {
  const out = []
  for (const b of layout.pools) if (b.fall) out.push({ kind: 'waterfall', at: [b.fall.x - b.fall.out[0] * 1.2, b.level + (b.fall.top - b.level) * 0.42, b.fall.z - b.fall.out[1] * 1.2], weight: 0.8, range: 40, wide: true })
  for (const s of layout.skylights) out.push({ kind: 'skylight', at: [s.x, s.bottom + (s.top - s.bottom) * 0.35, s.z], weight: 0.42, range: 40 })
  for (const s of layout.slots) out.push({ kind: 'chasm', at: [s.x + s.side[0] * s.length * 0.4, s.floor - s.depth * 0.55, s.z + s.side[1] * s.length * 0.4], weight: 0.42, range: 20 })
  for (const i of items) if (i.kind === 'crystals' && i.size > 1.3 && i.layer !== 'deep') out.push({ kind: 'crystals', at: [i.x + i.axis[0] * 2, i.y + i.axis[1] * 2, i.z + i.axis[2] * 2], weight: 0.26, range: 20 })
  for (const i of items) if (i.kind === 'mushroom' && i.height > 3) out.push({ kind: 'mushroom', at: [i.x, i.y + i.height * 0.7, i.z], weight: 0.2, range: 20 })
  return out
}

function startPoint(space, rail) {
  for (let i = Math.min(4, rail.length - 1); i < rail.length; i++) { const y = space.floorHeight(rail[i][0], rail[i][2]); if (y !== null) return { x: rail[i][0], y, z: rail[i][2], toward: rail[Math.min(rail.length - 1, i + 10)] } }
  throw new Error('This cave has nowhere to stand. Please report the plan')
}

/** The parts of a finished cave that can be moved, not copied, out of a worker. */
export function transferables(data) {
  const found = new Set(), visit = (v) => { if (ArrayBuffer.isView(v)) found.add(v.buffer); else if (Array.isArray(v)) { if (typeof v[0] === 'object') v.forEach(visit) } else if (v && typeof v === 'object') Object.values(v).forEach(visit) }
  visit(data)
  return [...found]
}
