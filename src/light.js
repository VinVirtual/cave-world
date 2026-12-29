// Light is worked out once, while the cave is built. Every point of the mesh stores how much lantern, crystal, mushroom and sky
// light reaches it (with rock blocking the way) and where it comes from. A coarse 3D grid stores the same for the air, for haze.
// At run time the shader only multiplies these amounts by the mood's colours, so forty lamps cost the same as one.
import { clamp } from './random.js'

export const LIGHT_SCALE = 8
export const encodeLight = (v) => Math.sqrt(clamp(v, 0, LIGHT_SCALE) / LIGHT_SCALE)

/** Fast room lookup in the sampled grid, smooth between samples. */
export function roomSampler({ min, voxel, nx, ny, nz, data }) {
  const s = 1 / 4096, row = nx, slab = nx * ny
  return (x, y, z) => {
    x = (x - min[0]) / voxel; y = (y - min[1]) / voxel; z = (z - min[2]) / voxel
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
    if (!(i >= 0 && j >= 0 && k >= 0 && i < nx - 1 && j < ny - 1 && k < nz - 1)) return -8
    x -= i; y -= j; z -= k
    const a = i + row * j + slab * k, b = a + slab, X = 1 - x, Y = 1 - y
    return s * ((1 - z) * (Y * (X * data[a] + x * data[a + 1]) + y * (X * data[a + row] + x * data[a + row + 1])) + z * (Y * (X * data[b] + x * data[b + 1]) + y * (X * data[b + row] + x * data[b + row + 1])))
  }
}

/** How much of a light gets past the rock: 1 is clear, 0 is blocked, in between is soft shadow. */
export function visibility(room, x, y, z, tx, ty, tz, distance, soft = 5) {
  const dx = (tx - x) / distance, dy = (ty - y) / distance, dz = (tz - z) / distance
  let open = 1, t = 0.35
  for (let i = 0; i < 26 && t < distance - 0.3; i++) {
    const h = room(x + dx * t, y + dy * t, z + dz * t)
    if (h < 0.01) return 0
    open = Math.min(open, (soft * h) / Math.min(t, distance - t + 0.5))
    t += clamp(h * 0.75, 0.22, 2.5)
  }
  return clamp(open, 0, 1)
}

const falloff = (d, power, range) => { const w = 1 - (d / range) ** 4; return w <= 0 ? 0 : (power * w * w) / (d * d + 0.7) }

function beamLight(light, x, y, z) {
  if (y > light.y + 1.5) return 0
  const d = Math.hypot(x - light.x, z - light.z), wide = light.beam * (1 + 0.035 * (light.y - y))
  const core = clamp((wide - d) / (light.beam * 0.45) + 0.35, 0, 1)
  return core * core * 2.6
}

/** Buckets lights by area, so each point only looks at the ones that can reach it. */
function lightFinder(lights, cell = 8) {
  const map = new Map()
  for (const l of lights) {
    const r = l.kind === 3 ? l.beam + 4 : l.range
    for (let i = Math.floor((l.x - r) / cell); i <= Math.floor((l.x + r) / cell); i++) for (let k = Math.floor((l.z - r) / cell); k <= Math.floor((l.z + r) / cell); k++) { const key = i * 4096 + k; map.has(key) ? map.get(key).push(l) : map.set(key, [l]) }
  }
  return (x, z) => map.get(Math.floor(x / cell) * 4096 + Math.floor(z / cell)) ?? []
}

export async function lightVolume(grid, lights, cell, pause = async () => {}) {
  const room = roomSampler(grid), near = lightFinder(lights), span = [grid.nx, grid.ny, grid.nz].map((n) => (n - 1) * grid.voxel), n = span.map((s) => Math.max(2, Math.ceil(s / cell))), size = n[0] * n[1] * n[2]
  let now = new Float32Array(size * 4)
  const open = new Uint8Array(size), direct = new Float32Array(size * 4), step = span.map((s, a) => s / n[a])
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
      const c = i + n[0] * (j + n[1] * k), x = grid.min[0] + (i + 0.5) * step[0], y = grid.min[1] + (j + 0.5) * step[1], z = grid.min[2] + (k + 0.5) * step[2], h = room(x, y, z)
      if (h < -cell * 0.5) continue
      open[c] = h > -0.1 ? 1 : 0
      for (const l of near(x, z)) {
        if (l.kind === 3) { direct[c * 4 + 3] += beamLight(l, x, y, z) * (h > -0.4 ? 1 : 0); continue }
        const d = Math.hypot(l.x - x, l.y - y, l.z - z)
        if (d < l.range) direct[c * 4 + l.kind] += falloff(Math.max(d, cell * 0.6), l.power, l.range) * (d < 1.2 ? 1 : visibility(room, x, y, z, l.x, l.y, l.z, d, 3)) * 0.5
      }
    }
    if (k % 6 === 0) await pause(k / n[2])
  }
  // Let light seep from cell to cell through open air: a cheap stand-in for light bouncing off the walls.
  now.set(direct)
  const around = [1, -1, n[0], -n[0], n[0] * n[1], -n[0] * n[1]]
  for (let pass = 0; pass < 10; pass++) {
    const next = new Float32Array(now.length)
    for (let c = 0; c < size; c++) {
      const solid = !open[c]
      for (let ch = 0; ch < 4; ch++) {
        let sum = 0, count = 0
        for (const o of around) { const q = c + o; if (q >= 0 && q < size && open[q]) { sum += now[q * 4 + ch]; count++ } }
        next[c * 4 + ch] = solid ? (count ? sum / count : 0) : direct[c * 4 + ch] * 0.45 + (count ? (sum / count) * 0.52 : 0)
      }
    }
    now = next
    await pause(1)
  }
  const texels = new Uint8Array(size * 4)
  for (let i = 0; i < texels.length; i++) texels[i] = Math.round(encodeLight(now[i]) * 255)
  return { size: n, min: [...grid.min], span, texels, values: now }
}

function volumeSampler(volume) {
  const { size: n, min, span, values } = volume, out = [0, 0, 0, 0], i = [0, 0, 0], f = [0, 0, 0]
  return (x, y, z) => {
    for (let a = 0; a < 3; a++) { const v = a === 0 ? x : a === 1 ? y : z, p = clamp(((v - min[a]) / span[a]) * n[a] - 0.5, 0, n[a] - 1.001); i[a] = Math.floor(p); f[a] = p - i[a] }
    out[0] = out[1] = out[2] = out[3] = 0
    for (let c = 0; c < 8; c++) {
      const w = (c & 1 ? f[0] : 1 - f[0]) * (c & 2 ? f[1] : 1 - f[1]) * (c & 4 ? f[2] : 1 - f[2]), at = (i[0] + (c & 1) + n[0] * (i[1] + ((c >> 1) & 1) + n[1] * (i[2] + (c >> 2)))) * 4
      for (let ch = 0; ch < 4; ch++) out[ch] += w * values[at + ch]
    }
    return out
  }
}

/** Light for a list of points. `extra(x, y, z, ny)` returns the wetness of the ground there. */
export async function bakeLight({ positions, normals }, { grid, lights, volume, contacts = null, wetness = () => 0 }, pause = async () => {}) {
  const room = roomSampler(grid), near = lightFinder(lights), around = volumeSampler(volume), count = positions.length / 3
  const amounts = new Uint16Array(count * 4), warm = new Int8Array(count * 4), glow = new Int8Array(count * 4)
  const e = [0, 0, 0, 0], wd = [0, 0, 0], gd = [0, 0, 0], CREASE = [0.35, 0.34, 0.8, 0.3, 1.7, 0.22, 3.2, 0.14] // distance, weight, ...
  for (let v = 0; v < count; v++) {
    const nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2], x = positions[v * 3] + nx * 0.12, y = positions[v * 3 + 1] + ny * 0.12, z = positions[v * 3 + 2] + nz * 0.12
    e.fill(0); wd.fill(0); gd.fill(0)
    for (const l of near(x, z)) {
      if (l.kind === 3) {
        const b = beamLight(l, x, y, z) * Math.max(0, ny * 0.85 + 0.15)
        if (b > 0.01 && visibility(room, x, y, z, x, l.y - 1, z, Math.max(0.5, l.y - 1 - y), 6) > 0.2) { e[3] += b; gd[1] += b }
        continue
      }
      const dx = l.x - x, dy = l.y - y, dz = l.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (d >= l.range || d < 1e-3) continue
      const facing = (dx * nx + dy * ny + dz * nz) / d, lit = Math.max(0, facing * 0.9 + 0.1) * falloff(d, l.power, l.range)
      if (lit < 0.004) continue
      const seen = lit * visibility(room, x, y, z, l.x, l.y, l.z, d)
      e[l.kind] += seen
      const to = l.kind === 0 ? wd : gd
      to[0] += (dx / d) * seen; to[1] += (dy / d) * seen; to[2] += (dz / d) * seen
    }
    // Creases are darker: compare the room found along the normal with the room an open wall would have.
    let shut = 0
    for (let c = 0; c < 8; c += 2) { const t = CREASE[c]; shut += CREASE[c + 1] * clamp(1 - room(x + nx * t, y + ny * t, z + nz * t) / t, 0, 1) }
    let ao = clamp(1 - shut * 1.05, 0.06, 1)
    if (contacts) ao *= contacts(x, y, z)
    const soft = around(x + nx * 0.9, y + ny * 0.9, z + nz * 0.9)
    for (let ch = 0; ch < 4; ch++) amounts[v * 4 + ch] = Math.round(encodeLight(e[ch] + soft[ch] * 0.5 * ao * ao) * 65535)
    const lw = Math.sqrt(wd[0] * wd[0] + wd[1] * wd[1] + wd[2] * wd[2]) || 1, lg = Math.sqrt(gd[0] * gd[0] + gd[1] * gd[1] + gd[2] * gd[2]) || 1
    for (let a = 0; a < 3; a++) { warm[v * 4 + a] = Math.round((wd[a] / lw) * 127); glow[v * 4 + a] = Math.round((gd[a] / lg) * 127) }
    warm[v * 4 + 3] = Math.round(ao * 127); glow[v * 4 + 3] = Math.round(clamp(wetness(x, y, z, ny), 0, 1) * 127)
    if (v % 6000 === 5999) await pause(v / count)
  }
  return { amounts, warm, glow }
}
