// The field: for any point, how much room there is. Positive is open air, negative is rock, zero is the wall.
// Chambers and tunnels are simple shapes; layered noise turns them into rock; the trail corridor is carved last,
// so there is always space to walk. Mesh, collision and placement all read this one function.
import { clamp, createFacets, createNoise, mix, smoothMax, smoothMin, smoothstep } from './random.js'
import { TRAIL } from './layout.js'

export const RELIEF = 3.4 // the most the noise can move a wall, in metres

export function createField(layout) {
  const seed = layout.plan.seed, big = createNoise(`big/${seed}`), mid = createNoise(`mid/${seed}`), small = createNoise(`small/${seed}`), blocks = createFacets(`blocks/${seed}`)
  const pillars = []

  /** The plain shape before any noise. */
  function shape(col, y) {
    let room = -20
    for (const r of col.rooms) {
      const top = r.height * 0.74, cy = r.floor + r.height * 0.26, dx = (col.x - r.x) / r.radius, dz = (col.z - r.z) / r.radius, dy = (y - cy) / top
      const k0 = Math.sqrt(dx * dx + dy * dy + dz * dz), gx = dx / r.radius, gz = dz / r.radius, gy = dy / top, k1 = Math.sqrt(gx * gx + gy * gy + gz * gz)
      const d = k1 < 1e-6 ? Math.min(r.radius, top) : (k0 * (1 - k0)) / k1
      room = smoothMax(room, d, 1.5)
    }
    for (const t of col.tunnels) {
      const rx = t.width / 2 + 0.5, ry = t.height * 0.58, u = t.distance / rx, v = (y - t.floor - t.height * 0.45) / ry
      room = smoothMax(room, (1 - Math.sqrt(u * u + v * v)) * Math.min(rx, ry), 1.8)
    }
    return room
  }

  function openings(col, y) {
    let room = -20
    for (const s of layout.skylights) {
      const d = Math.hypot(col.x - s.x, col.z - s.z)
      if (d < s.radius + 4 && y > s.bottom + 2) room = Math.max(room, Math.min(s.radius + 0.5 * mid(col.x * 0.5, y * 0.35, col.z * 0.5) + 0.06 * (y - s.top) - d, s.top + 1.2 - y))
    }
    for (const b of layout.pools) if (b.fall) {
      const f = b.fall, dx = col.x - f.x, dz = col.z - f.z, d = Math.hypot(dx, dz)
      if (d > 8) continue
      // The niche the water falls through, and the spring it comes out of.
      room = Math.max(room, Math.min(f.width * 0.5 + 0.75 - d + 0.3 * mid(col.x * 0.6, y * 0.3, col.z * 0.6), f.top + 1.1 - y, y - b.level + b.depth))
      const out = clamp(dx * f.out[0] + dz * f.out[1], 0, 5), ex = dx - f.out[0] * out, ez = dz - f.out[1] * out, ey = y - f.top - 0.25 - out * 0.12
      room = Math.max(room, 0.95 + f.width * 0.22 - Math.hypot(ex, ez * 1, ey * 1.25))
    }
    return room
  }

  function slotRoom(col, y) {
    let room = -20
    for (const s of layout.slots) {
      const dx = col.x - s.x, dz = col.z - s.z, u = Math.abs(dx * s.along[0] + dz * s.along[1]), v = Math.abs(dx * s.side[0] + dz * s.side[1])
      if (u > s.half + 4 || v > s.length + 3) continue
      const calm = smoothstep(1, 3.5, v), taper = 1 - 0.72 * (v / s.length) ** 2
      const edge = s.half * taper - u + calm * 0.9 * mid(col.x * 0.3, y * 0.16, col.z * 0.3) + 0.35 * small(col.x * 0.7, y * 0.5, col.z * 0.7) * mix(0.3, 1, calm)
      const deep = y - (s.floor - s.depth) - 1.2 * mid(col.x * 0.2, 4, col.z * 0.2) - 0.8 * v / s.length
      room = Math.max(room, Math.min(edge + Math.max(0, y - s.floor) * 0.5, s.length - v, deep * 0.8, s.floor + 2 - y))
    }
    return room
  }

  function relief(x, y, z, size) {
    const wx = x + 1.6 * big(x * 0.11, y * 0.11, z * 0.11 + 31), wy = y + 1.1 * big(x * 0.13 + 17, y * 0.13, z * 0.13), wz = z + 1.6 * big(x * 0.11, y * 0.11 + 53, z * 0.11)
    const mass = 1.55 * big(wx * 0.15, wy * 0.13, wz * 0.15)
    const ridge = 1.25 * (0.42 - Math.abs(mid(wx * 0.30, wy * 0.24, wz * 0.30)) * 1.5)
    // Beds of rock: each layer sticks out a little and is undercut below, which reads as ledges.
    const q = (wy + 0.9 * mid(x * 0.09, 7, z * 0.09)) / 1.9, f = q - Math.floor(q), hard = 0.5 + 0.5 * small(Math.floor(q) * 7.3, x * 0.06, z * 0.06)
    const bed = (0.5 - (f < 0.78 ? f / 0.78 : (1 - f) / 0.22)) * mix(0.35, 1.25, hard)
    const fold = 0.30 * small(wx * 0.85, wy * 0.2, wz * 0.85), chip = 0.62 * blocks(wx * 0.46, wy * 0.72, wz * 0.46) + 0.24 * blocks(x * 1.1 + 9, y * 1.5, z * 1.1)
    return (mass * mix(0.35, 1, size) + ridge * mix(0.45, 1, size) + bed * mix(0.6, 1, size) + fold + chip)
  }

  function evaluate(col, y, noisy) {
    let room = shape(col, y)
    if (noisy && room > -RELIEF - 0.5) room += relief(col.x, y, col.z, smoothstep(5, 12, roomSize(col))) * 0.92
    for (const p of pillars) {
      const d = Math.hypot(col.x - p.x, col.z - p.z)
      if (d > p.radius * 3 + 2) continue
      const t = (y - (p.low + p.high) / 2) / ((p.high - p.low) / 2 || 1), flare = p.radius * (0.62 + 0.75 * t * t + 0.35 * Math.max(0, t) * t * t)
      room = smoothMin(room, d - flare - (noisy ? 0.28 * small(col.x * 0.9, y * 0.45, col.z * 0.9) + 0.22 * mid(col.x * 0.3, y * 0.9, col.z * 0.3) : 0), 0.9)
    }
    room = Math.max(room, openings(col, y))
    if (col.trail < TRAIL.halfWidth + 2) {
      const side = TRAIL.halfWidth + 0.25 - col.trail, up = col.base + TRAIL.headroom - y
      room = smoothMax(room, Math.min(side + Math.min(0, up) * 0.4, up), 0.5)
    }
    room = smoothMin(room, y - col.floor, 0.35)
    return layout.slots.length ? Math.max(room, slotRoom(col, y)) : room
  }

  const field = {
    layout, pillars,
    column: (x, z) => layout.column(x, z),
    /** Room at a point on a column made with `column(x, z)`. */
    at: (col, y) => evaluate(col, y, true),
    /** A cheap version without noise, never wrong by more than RELIEF. */
    rough: (col, y) => evaluate(col, y, false),
    room: (x, y, z) => evaluate(layout.column(x, z), y, true),
    addPillar(p) { pillars.push(p) },
    /** Heights of the floor and the roof on a column, or null where there is no open air above the floor. */
    span(x, z, col = layout.column(x, z)) {
      let low = null
      for (let y = col.floor + 0.3; y < col.floor + 3; y += 0.3) if (evaluate(col, y, true) > 0.05) { low = y; break }
      if (low === null) return null
      const cross = (inside, outside) => { for (let i = 0; i < 9; i++) { const m = (inside + outside) / 2; if (evaluate(col, m, true) > 0) inside = m; else outside = m } return inside }
      let y = low
      while (evaluate(col, y, true) > 0 && y < low + 45) y += 0.35
      const roof = cross(y - 0.35, y)
      y = low
      while (evaluate(col, y, true) > 0 && y > low - 25) y -= 0.35
      return { floor: cross(y + 0.35, y), roof, col }
    },
    /** Walks from a point in a direction until it meets rock. Returns the distance, or null. */
    cast(x, y, z, dx, dy, dz, limit = 40) {
      for (let t = 0; t < limit; t += 0.3) if (field.room(x + dx * t, y + dy * t, z + dz * t) <= 0) {
        let a = Math.max(0, t - 0.3), b = t
        for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (field.room(x + dx * m, y + dy * m, z + dz * m) > 0) a = m; else b = m }
        return a
      }
      return null
    },
    normal(x, y, z, e = 0.25) {
      const n = [field.room(x + e, y, z) - field.room(x - e, y, z), field.room(x, y + e, z) - field.room(x, y - e, z), field.room(x, y, z + e) - field.room(x, y, z - e)], l = Math.hypot(...n) || 1
      return n.map((v) => v / l)
    },
  }
  return field
}

function roomSize(col) {
  let size = 3
  for (const r of col.rooms) size = Math.max(size, r.radius * (1 - smoothstep(r.radius * 0.9, r.radius * 1.5, Math.hypot(col.x - r.x, col.z - r.z))))
  return size
}
