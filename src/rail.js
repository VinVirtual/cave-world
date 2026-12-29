// The rail: a smooth camera ride along the plan's route. It rises in tall chambers, keeps clear of the rock, and glances at
// the sights (waterfall, skylight, big crystals) when they are in view.
import { clamp, mix, smoothstep } from './random.js'
import { resample, soften } from './layout.js'

export const RAIL = Object.freeze({ eye: 1.75, lift: 3.6, clearance: 0.75 })

/** Height and shape of the ride, before it is checked against the finished rock. */
export function planRail(layout) {
  const line = layout.line ?? soften(resample(layout.trails[0].points), 2)
  const points = line.map(([x, z]) => {
    const col = layout.column(x, z)
    let lift = 0
    for (const r of layout.rooms) if (!r.slot) lift = Math.max(lift, clamp((r.height - 6) * 0.3, 0, RAIL.lift) * (1 - smoothstep(r.radius * 0.25, r.radius * 0.95, Math.hypot(x - r.x, z - r.z))))
    for (const s of layout.slots) lift = Math.max(lift, 0.9 * (1 - smoothstep(s.half, s.half + 6, Math.hypot(x - s.x, z - s.z)))) // look down into the gap
    return [x, col.base + RAIL.eye + lift, z]
  })
  return smooth(points, 14)
}
const smooth = (points, passes) => soften(points.map(([x, y, z]) => [x, y, z]), passes)

/** Pushes the ride away from rock, then smooths it, a few times over. */
export function settleRail(points, space) {
  let out = points
  for (let pass = 0; pass < 6; pass++) {
    out = out.map((p) => { const q = space.pushInside({ x: p[0], y: p[1], z: p[2] }, RAIL.clearance); return q ? [q.x, q.y, q.z] : p })
    if (pass < 5) out = smooth(out, 2)
  }
  return out
}

export function createRail(points, sights = [], space = null) {
  const length = [0]
  for (let i = 1; i < points.length; i++) length.push(length[i - 1] + Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])))
  const total = length.at(-1)
  const at = (metres) => {
    const m = clamp(metres, 0, total)
    let low = 0, high = length.length - 1
    while (high - low > 1) { const mid = (low + high) >> 1; if (length[mid] <= m) low = mid; else high = mid }
    const t = high === low ? 0 : clamp((m - length[low]) / (length[high] - length[low] || 1), 0, 1)
    const p = [low - 1, low, low + 1, low + 2].map((i) => points[clamp(i, 0, points.length - 1)])
    return p[0].map((_, k) => { const [a, b, c, d] = p.map((q) => q[k]); return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t) })
  }
  /** Where to look at a point of the ride: ahead, pulled towards a sight that is in view. */
  const gaze = (metres) => {
    const from = at(metres), end = at(total), before = at(total - 1), over = Math.max(0, metres + 7 - total)
    const ahead = over > 0 ? end.map((v, k) => v + (v - before[k]) * over * (k === 1 ? 0.2 : 1)) : at(metres + 7), d = ahead.map((v, k) => v - from[k]), l = Math.hypot(...d) || 1
    let dir = d.map((v) => v / l)
    for (const s of sights) {
      const e = s.at.map((v, k) => v - from[k]), far = Math.hypot(...e), facing = (e[0] * d[0] + e[2] * d[2]) / (Math.hypot(e[0], e[2]) * Math.hypot(d[0], d[2]) || 1)
      const pull = s.weight * (s.wide ? smoothstep(-0.55, 0.15, facing) : smoothstep(-0.1, 0.55, facing)) * smoothstep(s.range, s.range * 0.55, far) * smoothstep(2, 5, far)
      if (pull <= 0.01 || (space && !space.clearView(from, s.at))) continue
      dir = dir.map((v, k) => mix(v, e[k] / far, pull))
    }
    const n = Math.hypot(...dir) || 1
    return dir.map((v) => v / n)
  }
  // Views are worked out once and averaged, so the camera turns slowly and never snaps.
  const every = 0.5, count = Math.max(2, Math.ceil(total / every) + 1)
  let looks = Array.from({ length: count }, (_, i) => gaze((i / (count - 1)) * total))
  looks = soften(looks, 90).map((d) => { const l = Math.hypot(...d) || 1; return d.map((v) => v / l) })
  return {
    points, length: total, sights,
    /** u from 0 to 1. Returns { position, target } as [x, y, z] lists. */
    sample(u) {
      const m = clamp(u, 0, 1) * total, f = (m / total) * (count - 1) || 0, i = Math.min(count - 2, Math.floor(f)), dir = looks[i].map((v, k) => mix(v, looks[i + 1][k], f - i)), position = at(m)
      return { position, target: position.map((v, k) => v + dir[k] * 6) }
    },
  }
}
