// The only texture: a tiling picture of stone, computed at start-up. rg holds slope, b height, a cracks.
import { clamp, createFacets, createNoise } from './random.js'

export function stoneTexels(size) {
  const n4 = createNoise('stone/a', 4), n8 = createNoise('stone/b', 8), n16 = createNoise('stone/c', 16), n32 = createNoise('stone/d', 32), n64 = createNoise('stone/e', 64), n128 = createNoise('stone/f', 128)
  const slabs = createFacets('stone/slabs', 5), chips = createFacets('stone/chips', 13), bits = createFacets('stone/bits', 34)
  const height = new Float32Array(size * size), cracks = new Float32Array(size * size)
  let low = Infinity, high = -Infinity
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, bx = 0.035 * n8(u * 8, v * 8, 2.5) + 0.012 * n32(u * 32, v * 32, 2.5), by = 0.035 * n8(u * 8, v * 8, 6.5) + 0.012 * n32(u * 32, v * 32, 6.5)
    const crack = clamp(1 - Math.abs(n4((u + bx) * 4, (v + by) * 4, 1.5) + 0.05 * n32(u * 32, v * 32, 1)) * 26, 0, 1) * clamp(n8(u * 8, v * 8, 4.5) * 3 + 0.6, 0, 1)
    const h = 0.42 * n4(u * 4, v * 4, 0.5) + 0.20 * n8(u * 8, v * 8, 0.5) + 0.13 * n16(u * 16, v * 16, 0.5) + 0.10 * n32(u * 32, v * 32, 0.5) + 0.075 * n64(u * 64, v * 64, 0.5) + (size >= 512 ? 0.045 * n128(u * 128, v * 128, 0.5) : 0)
      + 0.34 * slabs((u + bx) * 5, (v + by) * 5, 0.5) + 0.20 * chips((u + bx) * 13, (v + by) * 13, 0.5) + 0.085 * bits((u + bx) * 34, (v + by) * 34, 0.5) - 0.24 * crack
    height[x + y * size] = h; cracks[x + y * size] = crack
    low = Math.min(low, h); high = Math.max(high, h)
  }
  const out = new Uint8Array(size * size * 4), at = (x, y) => height[((x + size) % size) + ((y + size) % size) * size], k = size / 512
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (x + y * size) * 4, sx = (at(x + 1, y) - at(x - 1, y)) * 6 * k, sy = (at(x, y + 1) - at(x, y - 1)) * 6 * k
    out[o] = Math.round((clamp(sx, -1, 1) * 0.5 + 0.5) * 255); out[o + 1] = Math.round((clamp(sy, -1, 1) * 0.5 + 0.5) * 255)
    out[o + 2] = Math.round(((height[x + y * size] - low) / (high - low)) * 255); out[o + 3] = Math.round(cracks[x + y * size] * 255)
  }
  return out
}
