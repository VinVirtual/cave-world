// Layout: turns a checked plan into curves and floor heights. Trails run through every tunnel and chamber; the walkable
// floor, the carved corridor and the placement rules are all measured from them.
import { clamp, createNoise, createRandom, mix, smoothMax, smoothstep } from './random.js'

export const TRAIL = Object.freeze({ halfWidth: 1.35, headroom: 2.7, reach: 16 })
const STEP = 0.5
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s]
const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }
const gapBetween = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Points every `step` metres along a smooth curve through the given points. */
export function smoothCurve(points, step = STEP) {
  const dense = []
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)]
    const d = Math.max(1e-6, gapBetween(p1, p2)), pieces = Math.max(2, Math.ceil((d / step) * 3))
    const before = Math.max(1e-6, gapBetween(p0, p1)), after = Math.max(1e-6, gapBetween(p2, p3))
    const m1 = [0, 1].map((k) => (i === 0 ? p2[k] - p1[k] : ((p1[k] - p0[k]) / before + (p2[k] - p1[k]) / d) * 0.5 * d))
    const m2 = [0, 1].map((k) => (i === points.length - 2 ? p2[k] - p1[k] : ((p2[k] - p1[k]) / d + (p3[k] - p2[k]) / after) * 0.5 * d))
    for (let s = 0; s < pieces; s++) {
      const t = s / pieces, t2 = t * t, t3 = t2 * t
      dense.push([0, 1].map((k) => (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1[k] + (3 * t2 - 2 * t3) * p2[k] + (t3 - t2) * m2[k]))
    }
  }
  dense.push(points.at(-1))
  return resample(dense, step)
}

export function resample(points, step = STEP) {
  const lengths = [0]
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + gapBetween(points[i], points[i - 1]))
  const total = lengths.at(-1), count = Math.max(1, Math.round(total / step)), out = []
  let j = 1
  for (let i = 0; i <= count; i++) {
    const at = (total * i) / count
    while (j < points.length - 1 && lengths[j] < at) j++
    const t = clamp((at - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1), 0, 1)
    out.push(points[0].map((_, k) => mix(points[j - 1][k], points[j][k], t)))
  }
  return out
}

export function createLayout(plan) {
  const random = createRandom(`layout/${plan.seed}`), wobble = createNoise(`floor/${plan.seed}`)
  const rooms = plan.chambers.map((c) => ({ ...c, x: c.at[0], z: c.at[1] })), byId = new Map(rooms.map((r) => [r.id, r]))
  for (const room of rooms) setHub(room, plan, byId, random.fork(`hub/${room.id}`))

  const trails = []
  for (const tunnel of plan.tunnels) trails.push(tunnelTrail(tunnel, byId, rooms, random.fork(`${tunnel.from}/${tunnel.to}`)))
  for (const room of rooms) if (room.slot) trails.push({ kind: 'bridge', room: room.id, points: resample(room.anchors), floors: null, width: 3, height: 3.6 })
  for (const t of trails) t.floors ??= t.points.map(() => byId.get(t.room).floor)
  const railPoints = routeLine(plan.route, byId, trails)
  const line = railPoints.length > 1 ? soften(resample(railPoints), 4) : null
  if (line) trails.push({ kind: 'rail', points: line, floors: null, width: 0, height: 0 })
  // A dead-end room still needs a trail to stand on.
  if (!trails.length) { const r = rooms[0]; trails.push({ kind: 'hub', points: [add(r.hub, r.along, -r.radius * 0.45), add(r.hub, r.along, r.radius * 0.45)], floors: [r.floor, r.floor], width: 3, height: 3 }) }
  for (const t of trails) t.box = boxOf(t.points)
  const layout = { plan, rooms, byId, trails, line, pools: rooms.map((r) => r.basin).filter(Boolean), slots: rooms.map((r) => r.slot).filter(Boolean), skylights: rooms.map((r) => r.shaft).filter(Boolean) }
  layout.column = (x, z) => column(layout, wobble, x, z)
  layout.floorAt = (x, z) => layout.column(x, z).floor
  for (const t of trails) t.floors ??= t.points.map((p) => layout.column(p[0], p[1]).base)
  return layout
}

function setHub(room, plan, byId, random) {
  const doors = plan.tunnels.filter((t) => t.from === room.id || t.to === room.id).map((t) => { const o = byId.get(t.from === room.id ? t.to : t.from); return unit(sub(o.at, room.at)) })
  const at = plan.route.indexOf(room.id), toward = (id) => (id === undefined ? null : unit(sub(byId.get(id).at, room.at)))
  const back = toward(plan.route[at - 1]) ?? doors[0] ?? [-1, 0], on = (at >= 0 ? toward(plan.route[at + 1]) : null) ?? doors.find((d) => d !== doors[0]) ?? [-back[0], -back[1]]
  let along = sub(on, back)
  along = Math.hypot(...along) < 0.35 ? [-back[1], back[0]] : unit(along)
  room.along = along
  const side = [-along[1], along[0]]
  // Keep the pool on the side with fewer doors, and move the trail to the other side.
  const lean = doors.reduce((sum, d) => sum + d[0] * side[0] + d[1] * side[1], 0), sign = Math.abs(lean) < 0.15 ? (random.chance(0.5) ? 1 : -1) : -Math.sign(lean)
  room.hub = [...room.at]
  if (room.pool) {
    room.hub = add(room.at, side, -sign * room.radius * 0.34)
    const radius = room.radius * 0.46, centre = add(room.at, side, sign * room.radius * 0.30)
    room.basin = { room: room.id, x: centre[0], z: centre[1], radius, level: room.floor - 0.22, depth: 1.5, out: [side[0] * sign, side[1] * sign], fall: null }
    if (room.waterfall) {
      const land = add(room.at, side, sign * room.radius * 0.76)
      room.basin.fall = { x: land[0], z: land[1], out: room.basin.out, top: room.floor + room.height * 0.72, bottom: room.basin.level, width: clamp(room.radius * 0.14, 1.1, 2.4) }
    }
  }
  room.anchors = null
  if (room.chasm) {
    const reach = room.chasm.width / 2 + 2.2
    room.slot = { room: room.id, x: room.x, z: room.z, along, side, floor: room.floor, half: room.chasm.width / 2, depth: room.chasm.depth, length: room.radius * 1.02 }
    room.anchors = [add(room.at, along, -reach), add(room.at, along, reach)]
  }
  if (room.skylight) {
    const off = room.pool ? add(room.at, side, sign * room.radius * 0.12) : add(add(room.at, side, sign * room.radius * 0.36), along, room.radius * 0.12)
    room.shaft = { room: room.id, x: off[0], z: off[1], radius: clamp(room.radius * 0.17, 1.2, 2.6), bottom: room.floor, top: room.floor + room.height + 6 }
  }
}

const hubToward = (room, d) => (room.anchors ? room.anchors[(d[0] * room.along[0] + d[1] * room.along[1]) >= 0 ? 1 : 0] : room.hub)

function tunnelTrail(tunnel, byId, rooms, random) {
  const a = byId.get(tunnel.from), b = byId.get(tunnel.to), dir = unit(sub(b.at, a.at)), side = [-dir[1], dir[0]]
  const exit = add(a.at, dir, a.radius + 1), enter = add(b.at, dir, -b.radius - 1), length = gapBetween(exit, enter)
  const swing = random.chance(0.5) ? 1 : -1, sway = [random.range(0.6, 1), random.range(-1, 0.4)]
  let points
  for (let bend = tunnel.bend; ; bend = bend < 0.05 ? 0 : bend / 2) {
    const wide = Math.min(length * 0.34, 9) * bend * swing
    const middle = length > 6 ? [add(add(exit, dir, length * 0.33), side, wide * sway[0]), add(add(exit, dir, length * 0.67), side, wide * sway[1])] : []
    points = smoothCurve([hubToward(a, dir), exit, ...middle, enter, hubToward(b, [-dir[0], -dir[1]])])
    if (bend === 0 || rooms.every((r) => r === a || r === b || points.every((p) => gapBetween(p, r.at) > r.radius + tunnel.width / 2 + 2))) break
  }
  const start = points.findIndex((p) => gapBetween(p, a.at) > a.radius), end = points.findLastIndex((p) => gapBetween(p, b.at) > b.radius)
  const floors = points.map((_, i) => mix(a.floor, b.floor, smoothstep(start, Math.max(start + 1, end), i)))
  return { kind: 'tunnel', from: a.id, to: b.id, points, floors, width: tunnel.width, height: tunnel.height }
}

function routeLine(route, byId, trails) {
  const out = []
  for (let i = 1; i < route.length; i++) {
    const t = trails.find((x) => x.kind === 'tunnel' && ((x.from === route[i - 1] && x.to === route[i]) || (x.to === route[i - 1] && x.from === route[i])))
    out.push(...(t.from === route[i - 1] ? t.points : [...t.points].reverse()))
  }
  // Run on into the last chamber, so the ride does not stop at its door.
  const last = byId.get(route.at(-1))
  if (out.length && last.anchors) { const far = last.anchors.reduce((p, q) => (gapBetween(p, out.at(-1)) > gapBetween(q, out.at(-1)) ? p : q)); out.push(far) }
  return out
}

/** Rounds corners with a moving average that keeps both ends in place. */
export function soften(points, passes) {
  let out = points
  for (let n = 0; n < passes; n++) out = out.map((p, i) => (i === 0 || i === out.length - 1 ? p : p.map((v, k) => (out[i - 1][k] + v * 2 + out[i + 1][k]) / 4)))
  return out
}
const boxOf = (points) => [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))]

function nearest(trail, x, z, within) {
  const [x0, z0, x1, z1] = trail.box
  if (x < x0 - within || x > x1 + within || z < z0 - within || z > z1 + within) return null
  const p = trail.points
  let best = within * within, floor = 0, found = false
  for (let i = 1; i < p.length; i++) {
    const ax = p[i - 1][0], az = p[i - 1][1], dx = p[i][0] - ax, dz = p[i][1] - az
    if (Math.abs(x - ax) > within + 1 || Math.abs(z - az) > within + 1) continue
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez
    if (d < best) { best = d; found = true; if (trail.floors) floor = trail.floors[i - 1] + (trail.floors[i] - trail.floors[i - 1]) * t }
  }
  return found ? { distance: Math.sqrt(best), floor } : null
}

/** Everything the field needs to know about one vertical line through the cave. */
function column(layout, wobble, x, z) {
  let sum = 0, weights = 0, trail = TRAIL.reach, rise = 0, steps = 1, water = null, wet = 0
  const tunnels = [], rooms = []
  for (const room of layout.rooms) {
    const d = Math.hypot(x - room.x, z - room.z)
    if (d > room.radius + 14) continue
    const w = 1 / (Math.max(0, d - room.radius * 0.85) + 0.4) ** 3
    sum += w * room.floor; weights += w
    rooms.push(room)
    // The number of shelves belongs to the chamber, only their height fades out. Chambers are far enough apart not to mix.
    const here = room.terraces * (1 - smoothstep(room.radius * 0.95, room.radius * 1.2, d))
    if (here > rise) { rise = here; steps = Math.max(1, Math.round(room.terraces / 0.75)) }
  }
  for (const t of layout.trails) {
    const near = nearest(t, x, z, TRAIL.reach)
    if (!near) continue
    trail = Math.min(trail, near.distance)
    if (t.kind === 'rail') continue
    const w = 1 / (Math.max(0, near.distance - t.width / 2) + 0.4) ** 3
    sum += w * near.floor; weights += w
    if (t.kind === 'tunnel') tunnels.push({ distance: near.distance, floor: near.floor, width: t.width, height: t.height })
  }
  const base = weights ? sum / weights : 0
  // Terraces: flat shelves joined by short risers, climbing away from the trail.
  const off = smoothstep(TRAIL.halfWidth + 0.4, 8, trail)
  let shelf = 0
  if (rise > 0 && off > 0) {
    const q = clamp(off + 0.16 * wobble(x * 0.16, 3.1, z * 0.16), 0, 1) * steps
    shelf = (Math.floor(q) + smoothstep(0.66, 1, q - Math.floor(q))) * (rise / steps) * smoothstep(0, 0.12, off)
  }
  let sink = 0
  for (const basin of layout.pools) {
    const m = poolDepth(basin, wobble, x, z)
    if (m <= -1) continue
    shelf *= 1 - smoothstep(-1, 0, m)
    const depth = smoothstep(0, 0.3, m) * smoothstep(TRAIL.halfWidth, TRAIL.halfWidth + 1.3, trail)
    sink = Math.max(sink, depth * basin.depth); wet = Math.max(wet, smoothstep(-1, 0.1, m))
    if (depth > 0) water = basin
  }
  const rough = 0.03 + 0.2 * smoothstep(1.4, 4.5, trail)
  const floor = base + shelf - sink + rough * (wobble(x * 0.42, 9.7, z * 0.42) + 0.5 * wobble(x * 1.1, 2.3, z * 1.1))
  return { x, z, base, floor, trail, tunnels, rooms, water, wet }
}

/** Positive inside a pool, zero at its rim, -1 or less well outside. One unit is about the pool's radius. */
export function poolDepth(basin, wobble, x, z) {
  const reach = basin.radius * 1.9 + 3
  if (Math.abs(x - basin.x) > reach + basin.radius && !basin.fall) return -1
  let d = 1 - Math.hypot(x - basin.x, z - basin.z) / basin.radius
  if (basin.fall) d = smoothMax(d, (2.6 - Math.hypot(x - basin.fall.x, z - basin.fall.z)) / basin.radius, 0.3)
  return d < -1.3 ? -1 : d + 0.13 * wobble(x * 0.33, 5.5, z * 0.33)
}
