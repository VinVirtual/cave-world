// Seeded random numbers and noise. Nothing in this module uses Math.random, so a seed always gives the same cave.

/** Turns any string or number into a 32-bit seed. */
export function hashSeed(seed) {
  let h = 2166136261
  for (const ch of String(seed)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13
  return h >>> 0
}

/** A small random source. `fork(name)` gives an independent stream, so adding one feature does not move the others. */
export function createRandom(seed) {
  const start = hashSeed(seed)
  let state = start
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    range: (low, high) => low + (high - low) * next(),
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
    fork: (name) => createRandom(`${start}/${name}`),
  }
}

const GX = Float64Array.of(1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, -1, 0, 0)
const GY = Float64Array.of(1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, 1, -1, -1)
const GZ = Float64Array.of(0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 0, 1, -1)
const grad = (h, x, y, z) => { const g = h & 15; return GX[g] * x + GY[g] * y + GZ[g] * z }
const lerp = (a, b, t) => a + (b - a) * t

/** Seeded 3D gradient noise, about -1 to 1. `period` (a power of two up to 256) makes it repeat, for tiling textures. */
export function createNoise(seed, period = 256) {
  const random = createRandom(`noise/${seed}`), perm = new Uint8Array(512), mask = period - 1
  const order = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) { const j = random.int(0, i); [order[i], order[j]] = [order[j], order[i]] }
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255]
  return (x, y, z) => {
    const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z)
    x -= fx; y -= fy; z -= fz
    const x0 = fx & mask, y0 = fy & mask, z0 = fz & mask, x1 = (x0 + 1) & mask, y1 = (y0 + 1) & mask, z1 = (z0 + 1) & mask
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10)
    const a0 = perm[perm[x0] + y0], a1 = perm[perm[x0] + y1], b0 = perm[perm[x1] + y0], b1 = perm[perm[x1] + y1]
    const y0a = lerp(grad(perm[a0 + z0], x, y, z), grad(perm[b0 + z0], x - 1, y, z), u), y1a = lerp(grad(perm[a1 + z0], x, y - 1, z), grad(perm[b1 + z0], x - 1, y - 1, z), u)
    const y0b = lerp(grad(perm[a0 + z1], x, y, z - 1), grad(perm[b0 + z1], x - 1, y, z - 1), u), y1b = lerp(grad(perm[a1 + z1], x, y - 1, z - 1), grad(perm[b1 + z1], x - 1, y - 1, z - 1), u)
    return 1.15 * lerp(lerp(y0a, y1a, v), lerp(y0b, y1b, v), w)
  }
}

/**
 * Seeded chiselled noise, about -1 to 1: space is cut into irregular blocks and each block's face is a tilted plane.
 * Blocks meet in sharp steps, which is what makes a wall look broken rather than melted. `period` makes x and y repeat.
 */
export function createFacets(seed, period = 0) {
  const base = hashSeed(`facets/${seed}`), wrap = period ? (v) => ((v % period) + period) % period : (v) => v
  const hash = (i, j, k) => { let h = Math.imul(wrap(i), 374761393) + Math.imul(wrap(j), 668265263) + Math.imul(k, 2147483647) + base | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0 }
  return (x, y, z) => {
    const ci = Math.floor(x - 0.5), cj = Math.floor(y - 0.5), ck = Math.floor(z - 0.5)
    let best = 9, value = 0
    for (let c = 0; c < 8; c++) {
      const i = ci + (c & 1), j = cj + ((c >> 1) & 1), k = ck + (c >> 2), h = hash(i, j, k)
      const dx = x - i - 0.2 - 0.6 * ((h & 255) / 255), dy = y - j - 0.2 - 0.6 * (((h >>> 8) & 255) / 255), dz = z - k - 0.2 - 0.6 * (((h >>> 16) & 255) / 255), d = dx * dx + dy * dy + dz * dz
      if (d >= best) continue
      best = d
      value = ((h >>> 24) / 255 - 0.5) * 0.9 + dx * (((h >>> 4) & 15) / 7.5 - 1) * 0.9 + dy * (((h >>> 12) & 15) / 7.5 - 1) * 0.9 + dz * (((h >>> 20) & 15) / 7.5 - 1) * 0.9
    }
    return value
  }
}

export const clamp = (v, low, high) => Math.min(high, Math.max(low, v))
export const mix = (a, b, t) => a + (b - a) * t
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** Smooth maximum and minimum: they round the crease where two shapes meet over a width of `k`. */
export const smoothMax = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.max(a, b) + h * h * k * 0.25 }
export const smoothMin = (a, b, k) => -smoothMax(-a, -b, k)
