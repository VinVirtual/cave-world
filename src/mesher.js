// Samples the field on a grid and wraps a mesh round it (naive surface nets: one point per crossed cell, one quad per crossed edge).
import { RELIEF } from './field.js'
import { TRAIL } from './layout.js'

const SCALE = 4096 // stored room is a 16-bit integer, so -8 m to 8 m
export const encodeRoom = (v) => Math.max(-32767, Math.min(32767, Math.round(v * SCALE)))

export function gridBounds(layout) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
  const grow = (x, z, r, low, high) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); y0 = Math.min(y0, low); y1 = Math.max(y1, high) }
  for (const r of layout.rooms) grow(r.x, r.z, r.radius + RELIEF + 1, r.floor - (r.pool ? 2.6 : 1.4), r.floor + r.height + RELIEF + 1)
  for (const t of layout.trails) t.points.forEach((p, i) => grow(p[0], p[1], TRAIL.halfWidth + 4.5, t.floors[i] - 1.4, t.floors[i] + 7))
  for (const s of layout.slots) grow(s.x, s.z, s.length + 3, s.floor - s.depth - 2.6, s.floor)
  for (const s of layout.skylights) grow(s.x, s.z, s.radius + 2, s.bottom, s.top + 2.4)
  for (const b of layout.pools) if (b.fall) grow(b.fall.x + b.fall.out[0] * 5, b.fall.z + b.fall.out[1] * 5, 3, b.level - 2, b.fall.top + 4)
  return { min: [x0, y0, z0], max: [x1, y1, z1] }
}

/** Fills the grid. Whole blocks that are clearly rock or clearly air are skipped, which is most of them. */
export async function sampleField(field, voxel, pause = async () => {}) {
  const { min, max } = gridBounds(field.layout)
  const nx = Math.ceil((max[0] - min[0]) / voxel) + 1, ny = Math.ceil((max[1] - min[1]) / voxel) + 1, nz = Math.ceil((max[2] - min[2]) / voxel) + 1
  const data = new Int16Array(nx * ny * nz).fill(-32767), floors = new Float32Array(nx * nz), trails = new Float32Array(nx * nz), wet = new Float32Array(nx * nz)
  const BLOCK = 6, reach = RELIEF + BLOCK * voxel * 0.9
  let evaluated = 0
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      const col = field.column(min[0] + i * voxel, min[2] + k * voxel), c = i + k * nx
      floors[c] = col.floor; trails[c] = col.trail; wet[c] = col.wet
      if (!col.rooms.length && !col.tunnels.length && col.trail > 6) continue
      if (i === 0 || k === 0 || i === nx - 1 || k === nz - 1) continue
      for (let from = 1; from < ny - 1; from += BLOCK) {
        const to = Math.min(ny - 1, from + BLOCK), rough = field.rough(col, min[1] + (from + BLOCK / 2) * voxel)
        if (rough < -reach) continue
        if (rough > reach) { for (let j = from; j < to; j++) data[i + nx * (j + ny * k)] = encodeRoom(rough - RELIEF); continue }
        for (let j = from; j < to; j++) { data[i + nx * (j + ny * k)] = encodeRoom(field.at(col, min[1] + j * voxel)); evaluated++ }
      }
    }
    if (k % 4 === 0) await pause(k / nz)
  }
  return { min, voxel, nx, ny, nz, data, floors, trails, wet, evaluated }
}

/**
 * Leaves one cave: rock that floats free of the walls becomes air, and pockets of air that cannot be reached become rock.
 * `start` is a point in the open. Returns how many samples changed.
 */
export function keepOneCave(grid, start) {
  const { nx, ny, nz, data, min, voxel } = grid, slab = nx * ny, size = slab * nz, mark = new Uint8Array(size), stack = new Int32Array(size), step = [-1, 1, -nx, nx, -slab, slab]
  const flood = (seed, air, label) => {
    let top = 0
    stack[top++] = seed; mark[seed] = label
    while (top) {
      const c = stack[--top], i = c % nx, j = Math.floor(c / nx) % ny, k = Math.floor(c / slab)
      for (let side = 0; side < 6; side++) {
        const inside = side === 0 ? i > 0 : side === 1 ? i < nx - 1 : side === 2 ? j > 0 : side === 3 ? j < ny - 1 : side === 4 ? k > 0 : k < nz - 1
        if (!inside) continue
        const n = c + step[side]
        if (mark[n] === 0 && data[n] > 0 === air) { mark[n] = label; stack[top++] = n }
      }
    }
  }
  const at = [0, 1, 2].map((a) => Math.round((start[a] - min[a]) / voxel)), seed = at[0] + nx * (at[1] + ny * at[2])
  if (!(data[seed] > 0)) throw new Error('The cave has no open air at its start. Please report the plan')
  flood(seed, true, 1); flood(0, false, 2)
  let changed = 0
  for (let c = 0; c < size; c++) if (!mark[c]) { data[c] = data[c] > 0 ? -Math.max(600, data[c]) : Math.max(600, -data[c]); changed++ }
  return changed
}

export function surfaceNets(grid) {
  const { nx, ny, nz, data, min, voxel } = grid, index = new Int32Array(nx * ny * 2).fill(-1)
  const positions = [], quads = [], corner = new Float64Array(8)
  const stride = [1, nx, nx * ny]
  for (let k = 0; k < nz - 1; k++) {
    const layer = (k & 1) * nx * ny
    index.fill(-1, layer, layer + nx * ny)
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const at = i + nx * (j + ny * k)
      let mask = 0
      for (let c = 0; c < 8; c++) { const v = data[at + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? stride[2] : 0)]; corner[c] = v; if (v > 0) mask |= 1 << c }
      if (mask === 0 || mask === 255) continue
      let x = 0, y = 0, z = 0, count = 0
      for (let a = 0; a < 3; a++) for (let c = 0; c < 8; c++) {
        const e = c | (1 << a)
        if (e === c || corner[c] > 0 === corner[e] > 0) continue
        const t = corner[c] / (corner[c] - corner[e])
        x += (c & 1) + (a === 0 ? t : 0); y += ((c >> 1) & 1) + (a === 1 ? t : 0); z += (c >> 2) + (a === 2 ? t : 0); count++
      }
      const id = positions.length / 3
      positions.push(min[0] + (i + x / count) * voxel, min[1] + (j + y / count) * voxel, min[2] + (k + z / count) * voxel)
      index[layer + i + nx * j] = id
      // A crossed edge along axis a is shared by four cells; all of them have their point once we reach the last one.
      for (let a = 0; a < 3; a++) {
        const b = (a + 1) % 3, c = (a + 2) % 3, cell = [i, j, k]
        if (cell[b] === 0 || cell[c] === 0 || corner[0] > 0 === corner[1 << a] > 0) continue
        const get = (db, dc) => { const p = [i, j, k]; p[b] -= db; p[c] -= dc; return index[(p[2] & 1) * nx * ny + p[0] + nx * p[1]] }
        const q = [id, get(1, 0), get(1, 1), get(0, 1)]
        quads.push(...(corner[0] > 0 ? [q[0], q[3], q[2], q[1]] : q))
      }
    }
  }
  return { positions: new Float32Array(positions), quads: new Uint32Array(quads) }
}

/** Splits each quad along its shorter diagonal, and works out smooth normals that point into the open air. */
export function finishMesh({ positions, quads }) {
  const indices = new Uint32Array((quads.length / 4) * 6), normals = new Float32Array(positions.length)
  const d2 = (a, b) => (positions[a * 3] - positions[b * 3]) ** 2 + (positions[a * 3 + 1] - positions[b * 3 + 1]) ** 2 + (positions[a * 3 + 2] - positions[b * 3 + 2]) ** 2
  for (let q = 0, o = 0; q < quads.length; q += 4, o += 6) {
    const [a, b, c, d] = [quads[q], quads[q + 1], quads[q + 2], quads[q + 3]]
    indices.set(d2(a, c) <= d2(b, d) ? [a, b, c, a, c, d] : [a, b, d, b, c, d], o)
  }
  addNormals(positions, indices, normals)
  return { positions, normals, indices }
}

export function addNormals(p, indices, normals) {
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const v of [a, b, c]) { normals[v] += x; normals[v + 1] += y; normals[v + 2] += z }
  }
  for (let i = 0; i < normals.length; i += 3) { const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1; normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l }
}
