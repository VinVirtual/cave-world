// Placement: where everything stands. Two rules hold for every item: its footprint stays clear of the trails, and footprints
// on the same layer never overlap. Items are chosen from the exact field, not the mesh, so a phone and a desktop get the same cave.
import { createNoise, createRandom, clamp, mix, smoothstep } from './random.js'
import { TRAIL, poolDepth } from './layout.js'

export const CLEARANCE = 0.35      // free space between the edge of the trail and any item, in metres
export const GAP = 0.25            // free space between two items
export const HANGING_ROOM = 7      // anything lower than this above the trail must stand beside it, not over it

/** Keeps circles apart. Layers are independent: a stalactite may hang over a mushroom. */
export class Spacing {
  constructor(cell = 6) { this.cell = cell; this.map = new Map() }
  key(layer, i, k) { return `${layer}/${i}/${k}` }
  free(layer, x, z, r) {
    const n = Math.ceil((r + 5) / this.cell), ci = Math.floor(x / this.cell), ck = Math.floor(z / this.cell)
    for (let i = ci - n; i <= ci + n; i++) for (let k = ck - n; k <= ck + n; k++) for (const o of this.map.get(this.key(layer, i, k)) ?? []) if (Math.hypot(o.x - x, o.z - z) < o.r + r + GAP) return false
    return true
  }
  add(layer, x, z, r) { const key = this.key(layer, Math.floor(x / this.cell), Math.floor(z / this.cell)); this.map.set(key, [...(this.map.get(key) ?? []), { x, z, r }]) }
}

export function placeFeatures(field) {
  const { layout } = field, { plan, rooms } = layout, spacing = new Spacing(), items = [], lights = [], patch = createNoise(`patch/${plan.seed}`)
  const rngFor = (name) => createRandom(`place/${plan.seed}/${name}`)

  const onSlot = (x, z, r) => layout.slots.some((s) => { const dx = x - s.x, dz = z - s.z; return Math.abs(dx * s.along[0] + dz * s.along[1]) < s.half + r + 1.3 && Math.abs(dx * s.side[0] + dz * s.side[1]) < s.length + r })
  const inPool = (x, z, r) => layout.pools.some((b) => poolDepth(b, () => 0, x, z) > -(r + 0.5) / b.radius)
  const openSkylight = (x, z, r) => layout.skylights.some((s) => Math.hypot(x - s.x, z - s.z) < s.radius + r + 1)

  /** The one gate every item passes through. Returns the item, or null when it does not fit. */
  function put(kind, x, z, r, { layer = 'floor', y, low = -Infinity, ...rest }) {
    const col = field.column(x, z), above = low - col.base
    if (col.trail < r + TRAIL.halfWidth + CLEARANCE && above < HANGING_ROOM) return null
    if (!spacing.free(layer, x, z, r)) return null
    const item = { kind, x, y, z, r, layer, low: Number.isFinite(low) ? low : y, ...rest }
    spacing.add(layer, x, z, r)
    items.push(item)
    return item
  }
  /** A spot on the floor that is reasonably level across the footprint. */
  function ground(x, z, r, { water = false, tilt = 0.9 } = {}) {
    if (onSlot(x, z, r) || (!water && inPool(x, z, r))) return null
    const span = field.span(x, z)
    if (!span || span.roof - span.floor < 1.6) return null
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = field.column(x + dx * r, z + dz * r)
      if (Math.abs(c.floor - span.floor) > Math.max(0.35, r * tilt)) return null
    }
    return span
  }
  const spotIn = (room, random, reach = 0.95) => { const a = random.range(0, Math.PI * 2), d = Math.sqrt(random.next()) * room.radius * reach; return [room.x + Math.cos(a) * d, room.z + Math.sin(a) * d] }
  const times = (n, random) => Math.floor(n) + (random.chance(n % 1) ? 1 : 0)
  const light = (kind, x, y, z, power, range) => { if (field.room(x, y, z) > 0.05) lights.push({ kind, x, y, z, power, range }) }

  // Pillars first: they change the shape of the rock.
  for (const room of rooms) {
    const random = rngFor(`pillar/${room.id}`), want = times(plan.features.pillars * room.pillars * clamp((room.radius - 7) / 3, 0, 3), random)
    for (let n = 0, tries = 0; n < want && tries < 40; tries++) {
      const [x, z] = spotIn(room, random, 0.78), radius = random.range(0.55, 1.15) * clamp(room.radius / 11, 0.7, 1.4), r = radius * 1.9
      if (openSkylight(x, z, r + 1)) continue
      const span = ground(x, z, radius, { tilt: 1.5 })
      if (!span || span.roof - span.floor < 4) continue
      if (put('pillar', x, z, r, { y: span.floor, high: span.roof, radius })) { spacing.add('roof', x, z, r); field.addPillar({ x, z, low: span.floor, high: span.roof, radius }); n++ }
    }
  }

  // Bridges.
  for (const s of layout.slots) {
    const [a, b] = layout.byId.get(s.room).anchors, reach = s.half + 0.75, y = field.column(a[0], a[1]).base
    const from = { x: s.x - s.along[0] * reach, z: s.z - s.along[1] * reach }, to = { x: s.x + s.along[0] * reach, z: s.z + s.along[1] * reach }
    items.push({ kind: 'bridge', x: s.x, z: s.z, y: s.floor + 0.12, low: s.floor - 1, r: reach, layer: 'bridge', from, to, width: 1.7, sag: clamp(s.half * 0.12, 0.25, 0.6), lanterns: plan.features.lanterns > 0, y0: y, ends: [a, b] })
    if (plan.features.lanterns > 0) for (const [p, side] of [[from, 1], [to, -1]]) light(0, p.x + s.side[0] * 1.95 * side, s.floor + 2.0, p.z + s.side[1] * 1.95 * side, 6.5, 13)
    // Something glows at the bottom, so the drop reads as deep.
    const random = rngFor(`slot/${s.room}`)
    for (let i = -2; i <= 2; i++) {
      const v = (i / 2.6) * s.length * 0.8, x = s.x + s.side[0] * v, z = s.z + s.side[1] * v, low = field.cast(x, s.floor - 1.5, z, 0, -1, 0, 30)
      if (low === null || low < 1.5) continue
      const size = random.range(1.1, 1.9), y0 = s.floor - 1.5 - low
      items.push({ kind: 'crystals', x, y: y0 - 0.15, z, r: size, low: y0, layer: 'deep', size, axis: [0, 1, 0], turn: random.next(), seed: random.int(0, 1e6) })
      light(1, x, y0 + size * 1.5 + 0.4, z, 10 * size, 18)
    }
    // And crystals grow out of its walls.
    for (let n = 0; n < Math.round(7 * plan.features.crystals); n++) {
      const v = random.range(-0.62, 0.62) * s.length, x = s.x + s.side[0] * v, z = s.z + s.side[1] * v, y = s.floor - random.range(0.2, 0.62) * s.depth, way = n % 2 ? 1 : -1
      const far = Math.abs(v) < 2 ? null : field.cast(x, y, z, s.along[0] * way, 0, s.along[1] * way, s.half + 4)
      if (far === null || far < 1) continue
      const at = [x + s.along[0] * way * far, y, z + s.along[1] * way * far], nrm = field.normal(...at), axis = [nrm[0], nrm[1] + 0.9, nrm[2]], l = Math.hypot(...axis), size = random.range(0.55, 1.15)
      if (!spacing.free('deep', at[0], at[2], size)) continue
      spacing.add('deep', at[0], at[2], size)
      items.push({ kind: 'crystals', x: at[0], y, z: at[2], r: size, low: y - size, layer: 'deep', size, axis: axis.map((c) => c / l), turn: random.next(), seed: random.int(0, 1e6) })
      light(1, at[0] + nrm[0] * 1.2, y + 0.8, at[2] + nrm[2] * 1.2, 5 * size, 9)
    }
  }

  // Lanterns: along the trails, on alternating sides, and a few far off to give scale.
  if (plan.features.lanterns > 0) {
    const every = 10.5 / clamp(plan.features.lanterns, 0.3, 2), random = rngFor('lantern')
    let sideNow = 1
    for (const t of layout.trails) {
      if (t.kind !== 'tunnel') continue
      for (let i = Math.round(every * 0.6); i < t.points.length - 4; i += Math.round(every * 2)) {
        for (const nudge of [0, 2, -2, 4, -4]) {
          const j = clamp(i + nudge, 1, t.points.length - 2), p = t.points[j], q = t.points[j + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1
          const done = [sideNow, -sideNow].some((side) => {
            const x = p[0] - (dz / l) * side * 1.98, z = p[1] + (dx / l) * side * 1.98
            if (items.some((o) => o.kind === 'lantern' && Math.hypot(o.x - x, o.z - z) < every * 0.6)) return false
            const span = ground(x, z, 0.2)
            if (!span || span.roof - span.floor < 2.5 || field.room(x, span.floor + 1.9, z) < 0.25) return false
            const face = Math.atan2(p[1] - z, p[0] - x)
            if (!put('lantern', x, z, 0.24, { y: span.floor, turn: face })) return false
            light(0, x + Math.cos(face) * 0.42, span.floor + 1.82, z + Math.sin(face) * 0.42, 6.5, 14)
            return true
          })
          if (done) { sideNow = -sideNow; break }
        }
      }
    }
    for (const room of rooms) for (let n = 0, tries = 0; n < clamp((room.radius - 7) / 3.2, 0, 3) * plan.features.lanterns && tries < 30; tries++) {
      const [x, z] = spotIn(room, random, 0.9), span = ground(x, z, 0.3)
      if (!span || field.column(x, z).trail < 4 || field.room(x, span.floor + 1.9, z) < 0.3 || items.some((o) => o.kind === 'lantern' && Math.hypot(o.x - x, o.z - z) < 7)) continue
      const face = random.range(0, Math.PI * 2)
      if (put('lantern', x, z, 0.24, { y: span.floor, turn: face })) { n++; light(0, x + Math.cos(face) * 0.42, span.floor + 1.82, z + Math.sin(face) * 0.42, 6.5, 14) }
    }
  }

  // Skylights: daylight, a mound of rock below, and mushrooms or moss around it.
  for (const s of layout.skylights) lights.push({ kind: 3, x: s.x, y: s.top - 0.6, z: s.z, power: 1, range: s.top - s.bottom + 6, beam: s.radius })

  // Crystals: clusters growing out of the walls, floor and roof.
  for (const room of rooms) {
    const random = rngFor(`crystal/${room.id}`), amount = plan.features.crystals * room.crystals, want = times(amount * room.radius * 0.95, random)
    for (let n = 0, tries = 0; n < want && tries < want * 9; tries++) {
      const hero = n < Math.max(1, want * 0.16), size = hero ? random.range(1.5, 2.3) * clamp(room.radius / 12, 0.55, 1.25) : random.range(0.35, 1.0), high = !hero && random.chance(0.34)
      const [cx, cz] = spotIn(room, random, 0.6), start = field.span(cx, cz)
      if (!start) continue
      const y0 = high ? mix(start.floor, start.roof, random.range(0.45, 0.85)) : start.floor + 0.9, a = random.range(0, Math.PI * 2), up = high ? random.range(0, 0.9) : random.range(-0.1, 0.12), c = Math.cos(up)
      const d = [Math.cos(a) * c, Math.sin(up), Math.sin(a) * c], far = field.cast(cx, y0, cz, ...d, 34)
      if (far === null || far < 1.5) continue
      let x = cx + d[0] * far, y = y0 + d[1] * far, z = cz + d[2] * far
      const nrm = field.normal(x, y, z), lean = high ? 0.12 : 0.75
      const axis = [nrm[0], nrm[1] + lean, nrm[2]], l = Math.hypot(...axis) || 1
      const low = y - (high ? size * 2 : 0.3)
      const tip = [x + (axis[0] / l) * size * 2, z + (axis[2] / l) * size * 2]
      if (!high && field.column(...tip).trail < TRAIL.halfWidth + CLEARANCE) continue // it would lean over the trail
      if (onSlot(x, z, high ? 0 : size) || (!high && inPool(x, z, -0.4))) continue
      if (!put('crystals', x, z, size * 0.95, { layer: high ? 'roof' : 'floor', y, low, size, axis: axis.map((v) => v / l), turn: random.next(), seed: random.int(0, 1e6) })) continue
      n++
      light(1, x + nrm[0] * (0.5 + size * 0.9), y + nrm[1] * (0.5 + size * 0.9) + size * 0.5, z + nrm[2] * (0.5 + size * 0.9), 5.5 * size ** 1.25 + 0.8, 5 + size * 6)
    }
  }

  // Giant mushrooms, in groves.
  for (const room of rooms) {
    const random = rngFor(`mushroom/${room.id}`), amount = plan.features.mushrooms * room.mushrooms, groves = times(amount * room.radius * 0.24, random)
    for (let g = 0, tries = 0; g < groves && tries < groves * 14; tries++) {
      const [x, z] = spotIn(room, random, 0.92), tall = clamp(random.range(0.22, 0.52) * room.height, 1.4, 6.5), span = ground(x, z, 0.5)
      if (!span) continue
      const height = Math.min(tall, (span.roof - span.floor) * 0.72), cap = height * random.range(0.36, 0.5)
      if (height < 1.3 || field.room(x, span.floor + height * 0.9, z) < cap * 0.5 || openSkylight(x, z, cap - 1)) continue
      if (!put('mushroom', x, z, cap, { y: span.floor - 0.12, height, cap, turn: random.range(0, 6.283), seed: random.int(0, 1e6), tint: random.next() })) continue
      g++
      const a = random.range(0, 6.283)
      light(2, x + Math.cos(a) * cap * 0.4, span.floor + height * 0.66, z + Math.sin(a) * cap * 0.4, 2.4 * height ** 1.1, 4 + height * 2.4)
      for (let s = 0; s < 9; s++) {
        const b = random.range(0, 6.283), h = random.range(0.18, 0.42) * Math.min(height, 3.5), c = h * random.range(0.34, 0.5), far = cap * random.range(0.35, 1) + c + (random.chance(0.5) ? cap * 0.6 : 0.3), sx = x + Math.cos(b) * far, sz = z + Math.sin(b) * far, low = ground(sx, sz, 0.3)
        if (!low || field.room(sx, low.floor + h * 0.8, sz) < c * 0.5) continue
        // Young ones may stand under a big cap: they live on their own layer, but still respect the trail and stones.
        if (!spacing.free('young', sx, sz, c)) continue
        const placed = put('mushroom', sx, sz, c, { layer: 'young', y: low.floor - 0.06, height: h, cap: c, turn: b, seed: random.int(0, 1e6), tint: random.next() })
        if (placed && h > 0.8) light(2, sx, low.floor + h * 0.6, sz, 1.2 * h, 4.5)
      }
    }
  }

  // Stalagmites and stalactites. They crowd together in patches, as they do where water seeps.
  for (const room of rooms) {
    const random = rngFor(`drip/${room.id}`), want = Math.round(plan.features.stalactites * room.radius ** 2 * 0.95)
    for (let n = 0; n < want; n++) {
      const [x, z] = spotIn(room, random, 1), crowd = patch(x * 0.21, 0.5, z * 0.21)
      if (crowd < random.range(-0.55, 0.3) || openSkylight(x, z, 0.8)) continue
      const span = field.span(x, z)
      if (!span) continue
      const space = span.roof - span.floor, big = random.next() ** 2.6, length = clamp(mix(0.35, 0.58 * space, big) * smoothstep(-0.7, 0.5, crowd) + 0.25, 0.25, space * 0.62), r = clamp(length * random.range(0.085, 0.15) + 0.05, 0.07, 0.75)
      const drip = put('stalactite', x, z, r, { layer: 'roof', y: span.roof + r * 0.9, low: span.roof - length, length: length + r * 0.9, seed: random.int(0, 1e6) })
      if (!drip || length < 0.9 || !random.chance(0.6)) continue
      const h = clamp(length * random.range(0.25, 0.7), 0.3, space - length - 0.7), base = clamp(h * random.range(0.17, 0.27) + 0.1, 0.14, 0.9)
      if (h > 0.3 && ground(x, z, base)) put('stalagmite', x, z, base * 1.15, { y: span.floor - 0.15, length: h + 0.15, radius: base, seed: random.int(0, 1e6) })
    }
  }

  // Boulders and gravel.
  for (const room of rooms) {
    const random = rngFor(`boulder/${room.id}`), want = Math.round(plan.features.boulders * room.radius * 5.5)
    for (let n = 0; n < want; n++) {
      const size = mix(0.12, 1.25, random.next() ** 4.5), [x, z] = spotIn(room, random, 1)
      const span = ground(x, z, size, { water: size > 0.5 && random.chance(0.4), tilt: 1.4 })
      if (!span || span.roof - span.floor < size * 2) continue
      put('boulder', x, z, size, { y: span.floor + size * 0.12, size, seed: random.int(0, 1e6) })
    }
  }
  return { items, lights }
}

/** Upright cylinders that a walker cannot pass through. */
export function solidsOf(items) {
  const out = []
  for (const i of items) {
    if (i.kind === 'lantern') out.push({ x: i.x, z: i.z, r: 0.14, low: i.y - 0.5, high: i.y + 2.2 })
    else if (i.kind === 'mushroom' && i.height > 0.6) out.push({ x: i.x, z: i.z, r: i.cap * 0.27, low: i.y - 0.5, high: i.y + i.height })
    else if (i.kind === 'stalagmite') out.push({ x: i.x, z: i.z, r: i.radius * 0.85, low: i.y - 0.5, high: i.y + i.length })
    else if (i.kind === 'boulder' && i.size > 0.3) out.push({ x: i.x, z: i.z, r: i.size * 0.85, low: i.y - 1, high: i.y + i.size * 0.8 })
    else if (i.kind === 'crystals' && i.layer === 'floor') out.push({ x: i.x + i.axis[0] * i.size * 0.5, z: i.z + i.axis[2] * i.size * 0.5, r: i.size * 0.75, low: i.y - 1, high: i.y + i.size * 2 })
  }
  return out
}
