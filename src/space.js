// Questions about the finished cave: how much room is there, where is the ground, may I step here. It reads the sampled grid
// the mesh was made from, so what stops you is what you see. No three.js here.
import { clamp, smoothstep } from './random.js'
import { roomSampler } from './light.js'
import { deckHeight } from './props.js'

export const BODY = Object.freeze({ radius: 0.38, eye: 1.68, stepUp: 0.55, stepDown: 0.75, wade: 0.45 })

export function createSpace({ grid, bridges, pools, solids, rail }) {
  const room = roomSampler(grid), CELL = 4, map = new Map()
  for (const s of solids) {
    for (let i = Math.floor((s.x - s.r - 1) / CELL); i <= Math.floor((s.x + s.r + 1) / CELL); i++) for (let k = Math.floor((s.z - s.r - 1) / CELL); k <= Math.floor((s.z + s.r + 1) / CELL); k++) { const key = i * 8192 + k; map.has(key) ? map.get(key).push(s) : map.set(key, [s]) }
  }
  const solidsNear = (x, z) => map.get(Math.floor(x / CELL) * 8192 + Math.floor(z / CELL)) ?? []

  function planFloor(x, z) {
    const u = clamp((x - grid.min[0]) / grid.voxel, 0, grid.nx - 1.001), w = clamp((z - grid.min[2]) / grid.voxel, 0, grid.nz - 1.001), i = Math.floor(u), k = Math.floor(w), a = i + k * grid.nx, f = grid.floors
    return (f[a] * (1 - u + i) + f[a + 1] * (u - i)) * (1 - w + k) + (f[a + grid.nx] * (1 - u + i) + f[a + grid.nx + 1] * (u - i)) * (w - k)
  }

  /** The bridge deck under a point, or null. */
  function deckAt(x, z) {
    for (const b of bridges) {
      const dx = b.to.x - b.from.x, dz = b.to.z - b.from.z, l2 = dx * dx + dz * dz, t = ((x - b.from.x) * dx + (z - b.from.z) * dz) / l2
      if (t >= -0.02 && t <= 1.02 && Math.abs((x - b.from.x) * dz - (z - b.from.z) * dx) / Math.sqrt(l2) <= b.width / 2 + 0.02) return deckHeight(b, clamp(t, 0, 1))
    }
    return null
  }

  /** The ground at a point: { y, surface: 'rock' | 'bridge' | 'water', depth } or null inside rock. */
  function groundAt(x, z) {
    const deck = deckAt(x, z)
    let y = planFloor(x, z) + 1.1, rock = null
    if (room(x, y, z) > 0) {
      while (room(x, y, z) > 0 && y > grid.min[1]) y -= 0.25
      let low = y, high = y + 0.25
      for (let i = 0; i < 8; i++) { const m = (low + high) / 2; if (room(x, m, z) > 0) high = m; else low = m }
      rock = high
    }
    if (deck !== null && (rock === null || deck > rock - 0.02)) return { y: deck, surface: 'bridge', depth: 0 }
    if (rock === null) return null
    for (const p of pools) if (rock < p.level && Math.hypot(x - p.x, z - p.z) < p.reach) return { y: rock, surface: 'water', depth: p.level - rock }
    return { y: rock, surface: 'rock', depth: 0 }
  }

  function pushFrom(solid, p, low, high, radius) {
    if (high < solid.low || low > solid.high) return false
    const dx = p.x - solid.x, dz = p.z - solid.z, d = Math.hypot(dx, dz), need = solid.r + radius
    if (d >= need) return false
    p.x = solid.x + (d > 1e-4 ? dx / d : 1) * need; p.z = solid.z + (d > 1e-4 ? dz / d : 0) * need
    return true
  }

  /** Can someone stand with their feet here? */
  function standable(x, y, z, r = BODY.radius) {
    for (const h of [0.75, 1.2, BODY.eye]) if (room(x, y + h, z) < r * 0.8) return false
    return solidsNear(x, z).every((s) => y + 1.7 < s.low || y + 0.3 > s.high || Math.hypot(x - s.x, z - s.z) >= s.r + r - 0.02)
  }

  function tryStep(from, x, z) {
    const p = { x, z }
    for (let pass = 0; pass < 4; pass++) {
      let moved = false
      for (const h of [0.75, 1.2, BODY.eye]) {
        const y = from.y + h, have = room(p.x, y, p.z)
        if (have >= BODY.radius) continue
        const e = 0.2, gx = room(p.x + e, y, p.z) - room(p.x - e, y, p.z), gz = room(p.x, y, p.z + e) - room(p.x, y, p.z - e), l = Math.hypot(gx, gz)
        if (l < 1e-5) return null
        const by = Math.min(BODY.radius - have + 0.01, 0.2)
        p.x += (gx / l) * by; p.z += (gz / l) * by; moved = true
      }
      for (const s of solidsNear(p.x, p.z)) moved = pushFrom(s, p, from.y + 0.3, from.y + 1.7, BODY.radius) || moved
      if (!moved) break
    }
    const ground = groundAt(p.x, p.z)
    if (!ground || ground.depth > BODY.wade || ground.y - from.y > BODY.stepUp || from.y - ground.y > BODY.stepDown || !standable(p.x, ground.y, p.z)) return null
    return { x: p.x, y: ground.y, z: p.z, surface: ground.surface }
  }

  const space = {
    room, groundAt, standable, deckAt,
    /** Height of the walkable floor at a point, or null when nobody can stand there. */
    floorHeight(x, z) { const g = groundAt(x, z); return g && g.depth <= BODY.wade && standable(x, g.y, z) ? g.y : null },
    /** Moves a walker by (dx, dz). It slides along walls, climbs small steps and refuses drops, deep water and rock. */
    walk(feet, dx, dz) {
      const far = Math.hypot(dx, dz), steps = Math.min(200, Math.max(1, Math.ceil(far / 0.12)))
      let at = { ...feet }
      if (!Number.isFinite(far) || far === 0) return at
      for (let i = 0; i < steps; i++) {
        const sx = dx / steps, sz = dz / steps
        const next = tryStep(at, at.x + sx, at.z + sz) ?? tryStep(at, at.x + sx, at.z) ?? tryStep(at, at.x, at.z + sz)
        if (!next) break
        at = next
      }
      return at
    },
    /** Pushes a point out of the rock until it has `radius` metres of room. Returns null if that is not possible from here. */
    pushInside(p, radius = 0.6) {
      const at = [p.x, p.y, p.z], e = 0.25
      for (let i = 0; i < 24; i++) {
        const have = room(...at)
        const deep = pools.find((b) => at[1] < b.level + 0.35 && Math.hypot(at[0] - b.x, at[2] - b.z) < b.reach && at[1] > b.level - 2.5)
        if (have >= radius && !deep) return { x: at[0], y: at[1], z: at[2] }
        if (deep) { at[1] = deep.level + 0.36; if (room(...at) >= radius) continue }
        const g = [0, 1, 2].map((a) => { const q = [...at], r = [...at]; q[a] += e; r[a] -= e; return room(...q) - room(...r) }), l = Math.hypot(...g)
        if (l < 1e-6) return null
        const by = clamp(radius - have, 0.02, 0.5) + 0.01
        for (let a = 0; a < 3; a++) at[a] += (g[a] / l) * by
      }
      return room(...at) >= radius * 0.6 ? { x: at[0], y: at[1], z: at[2] } : null
    },
    /** Moves a flying camera. It slides along rock and can never end up inside it. */
    fly(from, dx, dy, dz, radius = 0.6) {
      const far = Math.hypot(dx, dy, dz), steps = Math.min(400, Math.max(1, Math.ceil(far / 0.2)))
      let at = { x: from.x, y: from.y, z: from.z }
      if (!Number.isFinite(far)) return at
      for (let i = 0; i < steps; i++) {
        const next = space.pushInside({ x: at.x + dx / steps, y: at.y + dy / steps, z: at.z + dz / steps }, radius)
        if (!next) break
        at = next
      }
      return at
    },
    /** The closest safe spot on the rail, for putting a lost camera back. */
    rescue(p) { let best = rail.points[0], d = Infinity; for (const q of rail.points) { const e = (q[0] - p.x) ** 2 + (q[1] - p.y) ** 2 + (q[2] - p.z) ** 2; if (e < d) { d = e; best = q } } return { x: best[0], y: best[1], z: best[2] } },
    /** True when nothing but air lies between two points. */
    clearView(a, b) {
      const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      for (let t = 0.3; t < d - 0.3; t += 0.4) if (room(a[0] + ((b[0] - a[0]) * t) / d, a[1] + ((b[1] - a[1]) * t) / d, a[2] + ((b[2] - a[2]) * t) / d) < 0) return false
      return true
    },
  }
  return space
}

/** Distance from a pool's centre that covers all of its water. */
export const poolReach = (basin) => basin.radius * 1.35 + (basin.fall ? Math.hypot(basin.fall.x - basin.x, basin.fall.z - basin.z) + 1 : 0)
export { smoothstep }
