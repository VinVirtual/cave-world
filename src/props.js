// Shapes made in code. Each builder appends to a Soup: plain arrays of points, normals and colours that later become one mesh.
import { createNoise, createRandom, clamp, mix, smoothstep } from './random.js'

/** A growing mesh. `tint` is linear RGB plus roughness; `emit` is how much of each light colour the surface gives off. */
export class Soup {
  constructor() { this.positions = []; this.normals = []; this.tints = []; this.emits = []; this.indices = [] }
  get count() { return this.positions.length / 3 }
  get triangles() { return this.indices.length / 3 }
  point(p, n, tint = [1, 1, 1, 0.8], emit = [0, 0, 0, 0]) { this.positions.push(p[0], p[1], p[2]); this.normals.push(n[0], n[1], n[2]); this.tints.push(...tint); this.emits.push(...emit); return this.count - 1 }
  face(a, b, c) { this.indices.push(a, b, c) }
  /** A grid of points `rows` by `columns`, closed round the columns when `wrap` is true. `at(i, j)` returns { p, tint, emit }. */
  sheet(rows, columns, wrap, at, flip = false) {
    const start = this.count, points = []
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) points.push(at(i, j))
    const get = (i, j) => points[clamp(i, 0, rows - 1) * columns + (wrap ? (j + columns) % columns : clamp(j, 0, columns - 1))].p
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
      const u = minus(get(i + 1, j), get(i - 1, j)), v = minus(get(i, j + 1), get(i, j - 1)), o = points[i * columns + j]
      let n = o.n ?? norm(flip ? crossOf(v, u) : crossOf(u, v))
      if (!o.n && Math.hypot(...n) < 0.5) n = [0, flip ? -1 : 1, 0]
      this.point(o.p, n, o.tint, o.emit)
    }
    const last = wrap ? columns : columns - 1
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < last; j++) {
      const a = start + i * columns + j, b = start + i * columns + ((j + 1) % columns), c = a + columns, d = b + columns
      if (flip) { this.face(a, b, c); this.face(b, d, c) } else { this.face(a, c, b); this.face(b, c, d) }
    }
  }
  /** A flat-sided solid from a list of polygons; every polygon gets its own points, so edges stay sharp. */
  polygons(list, tint, emit) {
    for (const poly of list) {
      const n = norm(crossOf(minus(poly[1], poly[0]), minus(poly[2], poly[0]))), first = poly.map((p) => this.point(p, n, tint, emit))[0]
      for (let i = 1; i < poly.length - 1; i++) this.face(first, first + i, first + i + 1)
    }
  }
  /** A box with half sizes `h`, axes x, y, z given as unit vectors. */
  box(c, h, [x, y, z], tint, emit) {
    const v = (a, b, d) => [0, 1, 2].map((k) => c[k] + x[k] * h[0] * a + y[k] * h[1] * b + z[k] * h[2] * d)
    this.polygons([[v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)], [v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1)], [v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)], [v(-1, -1, 1), v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1)], [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)], [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)]], tint, emit)
  }
  /** A tube along a list of points. */
  tube(path, radius, sides, tint, emit) {
    const frames = path.map((p, i) => { const d = norm(minus(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])); return frame(d) })
    this.sheet(path.length, sides, true, (i, j) => {
      const a = (j / sides) * Math.PI * 2, r = typeof radius === 'function' ? radius(i / (path.length - 1)) : radius, [u, v] = frames[i], n = [0, 1, 2].map((k) => u[k] * Math.cos(a) + v[k] * Math.sin(a))
      return { p: path[i].map((c, k) => c + n[k] * r), n, tint, emit }
    }, true)
  }
}
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const crossOf = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (v) => { const l = Math.hypot(...v); return l < 1e-9 ? [0, 0, 0] : [v[0] / l, v[1] / l, v[2] / l] }
/** Two directions at right angles to `d`. */
export function frame(d) { const u = norm(crossOf(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)); return [u, crossOf(d, u)] }

const WOOD = [0.115, 0.062, 0.032, 0.72], ROPE = [0.27, 0.19, 0.10, 0.9], IRON = [0.022, 0.022, 0.025, 0.42]
let lumps = null
const lump = (x, y, z) => (lumps ??= createNoise('lumps'))(x, y, z)

/** Dripstone: a tapered, ringed spike. `down` hangs it from the roof. */
export function addSpike(soup, item, detail, down) {
  const random = createRandom(`spike/${item.seed}`), r = item.radius ?? item.r, small = item.length < 0.9, sides = small ? 5 : Math.max(6, Math.round((r > 0.35 ? 13 : 9) * detail)), rows = small && down ? 4 : Math.max(5, Math.round(((down ? 6 : 9) + item.length * (down ? 2.2 : 4)) * detail))
  const lean = [random.range(-0.05, 0.05), random.range(-0.05, 0.05)], sharp = down ? random.range(1.05, 1.7) : random.range(0.7, 1), o = random.range(0, 50), s = down ? -1 : 1
  soup.sheet(rows + 1, sides, true, (i, j) => {
    const t = i / rows, a = (j / sides) * Math.PI * 2, ring = 1 + (down ? 0.13 : 0.2) * Math.sin(t * item.length * 5.2 + o + 1.5 * Math.sin(t * item.length * 2.3)) * (1 - t * 0.6)
    const body = down ? (1 - t) ** sharp + 0.5 * Math.exp(-t * 9) : Math.sqrt(1 - t ** 3) * (0.86 - 0.42 * t ** sharp) + 0.75 * Math.exp(-t * 7)
    const w = i === rows ? 0.004 : r * Math.max(0.05, body) * ring * (1 + (small ? 0 : (down ? 0.36 : 0.55) * lump(Math.cos(a) * 1.3 + o, t * item.length * 0.8, Math.sin(a) * 1.3)))
    return { p: [item.x + Math.cos(a) * w + lean[0] * t * item.length, item.y + s * t * item.length, item.z + Math.sin(a) * w + lean[1] * t * item.length] }
  }, down)
}

export function addBoulder(soup, item, detail) {
  const n = item.size > 0.4 ? Math.max(6, Math.round(11 * detail)) : item.size > 0.2 ? 6 : 4, o = item.seed % 97, random = createRandom(`rock/${item.seed}`), squash = [random.range(0.8, 1.2), random.range(0.55, 0.85), random.range(0.8, 1.2)]
  soup.sheet(n, n + 2, true, (i, j) => {
    const v = (i / (n - 1)) * Math.PI, a = (j / (n + 2)) * Math.PI * 2 + (i % 2) * 0.2, d = [Math.sin(v) * Math.cos(a), Math.cos(v), Math.sin(v) * Math.sin(a)]
    // Flattened cheeks make it look broken rather than melted.
    let k = 1 + 0.26 * lump(d[0] * 1.2 + o, d[1] * 1.2, d[2] * 1.2) + 0.12 * lump(d[0] * 3.1, d[1] * 3.1 + o, d[2] * 3.1)
    for (let c = 0; c < 4; c++) { const f = [Math.cos(c * 2.1 + o), 0.5 * Math.sin(c * 1.7 + o), Math.sin(c * 2.1 + o)], h = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / Math.hypot(...f); if (h > 0.05) k = Math.min(k, 0.78 / h) }
    return { p: [item.x + d[0] * k * item.size * squash[0], item.y + d[1] * k * item.size * squash[1], item.z + d[2] * k * item.size * squash[2]] }
  }, true)
}

/** A cluster of six-sided crystals fanning out from a point. tint.x runs from root to tip; tint.y is a random shade. */
export function addCrystals(soup, item, detail) {
  const random = createRandom(`crystal/${item.seed}`), [u, v] = frame(item.axis), count = Math.max(4, Math.round((6 + item.size * 5) * mix(0.6, 1, detail)))
  for (let i = 0; i < count; i++) {
    const main = i === 0, fan = main ? random.range(0, 0.12) : random.range(0.18, 0.95), a = i * 2.39996 + item.turn * 6.28, ca = Math.cos(a) * fan, sa = Math.sin(a) * fan
    const dir = norm(item.axis.map((c, k) => c + u[k] * ca + v[k] * sa)), long = item.size * (main ? 2.0 : random.range(0.55, 1.55) * (1.15 - fan * 0.62)), wide = long * random.range(0.09, 0.15) + 0.025, [p, q] = frame(dir)
    const root = [item.x, item.y, item.z].map((c, k) => c + (u[k] * ca + v[k] * sa) * item.size * 0.42 - dir[k] * 0.35 * item.size), shade = random.next(), twist = random.range(0, 1)
    const ring = (t, w) => Array.from({ length: 6 }, (_, j) => { const b = (j / 6) * Math.PI * 2 + twist, e = w * (1 + 0.22 * Math.sin(j * 2.4 + shade * 9)); return root.map((c, k) => c + dir[k] * t + (p[k] * Math.cos(b) + q[k] * Math.sin(b)) * e) })
    const total = long + 0.35 * item.size, low = ring(0, wide * 0.82), shoulder = ring(total - wide * 2.1, wide), tip = root.map((c, k) => c + dir[k] * total + p[k] * wide * 0.3)
    crystalFace(soup, [...low].reverse(), [0, 0, 0, 0, 0, 0], shade) // closes the root, which shows on clusters that lean
    for (let j = 0; j < 6; j++) {
      const n = (j + 1) % 6
      crystalFace(soup, [low[j], low[n], shoulder[n], shoulder[j]], [0, 0, 0.82, 0.82], shade)
      crystalFace(soup, [shoulder[j], shoulder[n], tip], [0.82, 0.82, 1], shade)
    }
  }
}
function crystalFace(soup, poly, along, shade) {
  const n = norm(crossOf(minus(poly[1], poly[0]), minus(poly[2], poly[0]))), first = soup.count
  poly.forEach((p, i) => soup.point(p, n, [along[i], shade, poly.length === 4 ? (i === 0 || i === 3 ? 0 : 1) : poly.length === 3 ? [0, 1, 0.5][i] : 0.5, 0.1], [0, 1, 0, 0]))
  for (let i = 1; i < poly.length - 1; i++) soup.face(first, first + i, first + i + 1)
}

/** A giant mushroom: bent stalk, domed cap with pale spots, glowing gills. */
export function addMushroom(soup, item, detail) {
  const random = createRandom(`mushroom/${item.seed}`), H = item.height, R = item.cap, small = H < 1, around = small ? Math.max(8, Math.round(14 * detail)) : Math.max(12, Math.round(36 * detail)), bend = [Math.cos(item.turn) * H * 0.09, Math.sin(item.turn) * H * 0.09]
  const thick = R * random.range(0.13, 0.19), dome = random.range(0.42, 0.72), top = H * 0.8, spine = (t) => [item.x + bend[0] * Math.sin(t * 2.6), item.y + top * t, item.z + bend[1] * Math.sin(t * 2.6)], crown = spine(1), wave = random.range(0, 6)
  const rows = small ? 5 : Math.max(6, Math.round(11 * detail))
  soup.sheet(rows, Math.max(7, Math.round(around * 0.5)), true, (i, j) => {
    const t = i / (rows - 1), a = (j / Math.max(7, Math.round(around * 0.5))) * Math.PI * 2, c = spine(t), w = thick * (1 + 0.95 * (1 - t) ** 3 + 0.35 * t ** 6) * (1 + 0.09 * Math.sin(a * 5 + t * 3)), g = smoothstep(0.35, 1, t)
    return { p: [c[0] + Math.cos(a) * w, c[1], c[2] + Math.sin(a) * w], tint: [0.33, 0.30, 0.22, 0.7], emit: [0, 0, 0.02 + 0.13 * g, 0] }
  }, true)
  const edge = (a) => 1 + 0.045 * Math.sin(a * 3 + wave) + 0.03 * Math.sin(a * 7 + wave * 2), droop = (a) => 0.05 * Math.sin(a * 2 + wave), capRows = small ? 6 : Math.max(8, Math.round(17 * detail)), hue = mix(0.75, 1.25, item.tint)
  soup.sheet(capRows, around, true, (i, j) => {
    const t = i / (capRows - 1), a = (j / around) * Math.PI * 2, s = Math.sin(t * Math.PI * 0.56) / Math.sin(Math.PI * 0.56), r = R * s * edge(a), y = crown[1] + R * (dome * (Math.cos(t * Math.PI * 0.56)) + 0.05 + droop(a) * t * t - 0.12 * smoothstep(0.85, 1, t))
    // A negative roughness marks a cap: the shader then paints it with the mood's cap colour and pale spots.
    return { p: [crown[0] + Math.cos(a) * r, y, crown[2] + Math.sin(a) * r], tint: [hue, s * Math.cos(a) + item.tint * 9, s * Math.sin(a) + item.tint * 5, small ? -0.7 : -0.5], emit: [0, 0, 0, s] }
  }, true)
  const gills = small ? 3 : Math.max(4, Math.round(6 * detail)), fold = around * 2
  soup.sheet(gills, fold, true, (i, j) => {
    const t = i / (gills - 1), a = (j / fold) * Math.PI * 2, r = mix(R * 0.985 * edge(a), thick * 1.1, t), y = crown[1] + R * (dome * Math.cos(Math.PI * 0.56) - 0.075 + droop(a) * (1 - t) ** 2 + 0.24 * dome * Math.sin(t * Math.PI * 0.62) - (j % 2 ? 0.055 * Math.sin(Math.PI * Math.min(1, t * 1.3 + 0.08)) : 0))
    return { p: [crown[0] + Math.cos(a) * r, y, crown[2] + Math.sin(a) * r], tint: [0.4, 0.36, 0.26, 0.8], emit: [0, 0, (j % 2 ? 0.95 : 0.3) * mix(0.75, 1.15, t), 0] }
  }, true)
}

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]
/** A post with an arm and a hanging lamp. Returns the lamp's position, for its halo. */
export function addLantern(soup, x, y, z, turn, post = 2.15) {
  const f = [Math.cos(turn), 0, Math.sin(turn)], s = [-f[2], 0, f[0]], lamp = [x + f[0] * 0.42, y + post - 0.42, z + f[2] * 0.42], axes = [f, Y, s]
  soup.box([x, y + post / 2 - 0.1, z], [0.055, post / 2 + 0.1, 0.055], axes, WOOD)
  soup.box([x + f[0] * 0.2, y + post - 0.07, z + f[2] * 0.2], [0.3, 0.035, 0.035], axes, WOOD)
  const d = norm([f[0], 0.95, f[2]])
  soup.box([x + f[0] * 0.13, y + post - 0.24, z + f[2] * 0.13], [0.022, 0.2, 0.022], [crossOf(d, s), d, s], WOOD)
  addLamp(soup, lamp, axes)
  return lamp
}
function addLamp(soup, [x, y, z], axes) {
  soup.box([x, y + 0.2, z], [0.012, 0.12, 0.012], axes, IRON)
  soup.box([x, y + 0.115, z], [0.095, 0.018, 0.095], axes, IRON); soup.box([x, y + 0.145, z], [0.05, 0.02, 0.05], axes, IRON); soup.box([x, y - 0.13, z], [0.09, 0.018, 0.09], axes, IRON)
  soup.box([x, y - 0.01, z], [0.062, 0.1, 0.062], axes, [1, 0.8, 0.5, 0.4], [9, 0, 0, 0])
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) soup.box([x + (axes[0][0] * a + axes[2][0] * b) * 0.078, y - 0.01, z + (axes[0][2] * a + axes[2][2] * b) * 0.078], [0.009, 0.115, 0.009], axes, IRON)
}

/** Height of the bridge deck at `t` (0 to 1) along it. */
export const deckHeight = (bridge, t) => bridge.y - bridge.sag * 4 * t * (1 - t)

/** A rope bridge: worn planks on two cables, hand ropes, hangers and four posts. Returns lamp positions. */
export function addBridge(soup, b) {
  const random = createRandom(`bridge/${b.x.toFixed(2)}/${b.z.toFixed(2)}`), dx = b.to.x - b.from.x, dz = b.to.z - b.from.z, length = Math.hypot(dx, dz), f = [dx / length, 0, dz / length], s = [-f[2], 0, f[0]], half = b.width / 2, lamps = []
  const at = (t, side, up) => [b.from.x + dx * t + s[0] * side, deckHeight(b, t) + up, b.from.z + dz * t + s[2] * side]
  const count = Math.round(length / 0.3)
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count, slope = Math.atan2(-b.sag * 4 * (1 - 2 * t), length), d = [f[0] * Math.cos(slope), Math.sin(slope), f[2] * Math.cos(slope)], shade = random.range(0.65, 1.5), skew = random.range(-0.035, 0.035), side = norm([s[0] + f[0] * skew, random.range(-0.02, 0.02), s[2] + f[2] * skew])
    soup.box(at(t, random.range(-0.04, 0.04), -0.035), [0.125, 0.028, half * random.range(0.95, 1.08)], [d, norm(crossOf(side, d)), side], [WOOD[0] * shade, WOOD[1] * shade, WOOD[2] * shade, 0.75])
  }
  const N = 22, rail = (t) => 1.02 - 0.16 * 4 * t * (1 - t)
  for (const side of [-1, 1]) {
    const line = (up, out) => Array.from({ length: N + 1 }, (_, i) => at(i / N, side * out, typeof up === 'function' ? up(i / N) : up))
    soup.tube(line(-0.07, half * 0.82), 0.032, 6, ROPE)
    soup.tube(line(rail, half + 0.05), 0.026, 6, ROPE)
    soup.tube(line((t) => rail(t) * 0.52, half + 0.04), 0.014, 5, ROPE)
    for (let i = 1; i < 15; i++) { const t = i / 15; soup.tube([at(t, side * (half + 0.05), rail(t)), at(t, side * half * 0.9, -0.05)], 0.011, 4, ROPE) }
    for (const t of [0, 1]) {
      const p = at(t, side * (half + 0.06), 0), out = t ? 1 : -1
      soup.box([p[0], p[1] + 0.35, p[2]], [0.085, 1.0, 0.085], [f, Y, s], WOOD)
      soup.box([p[0], p[1] + 1.04, p[2]], [0.1, 0.05, 0.1], [f, Y, s], ROPE)
      soup.tube([[p[0], p[1] + 1.0, p[2]], [p[0] + f[0] * out * 0.95 + s[0] * side * 0.12, b.y - 0.35, p[2] + f[2] * out * 0.95 + s[2] * side * 0.12]], 0.02, 5, ROPE)
      if (b.lanterns && (t ? -1 : 1) === side) lamps.push(addLantern(soup, p[0] + s[0] * side * 0.6, b.y - 0.15, p[2] + s[2] * side * 0.6, Math.atan2(s[2] * side, s[0] * side), 2.35))
    }
  }
  return lamps
}

/** Falling water: a few overlapping curtains that leave the spring, bend over the lip and drop into the pool. */
export function waterfallShape(fall, level, detail) {
  const soup = new Soup(), out = fall.out, side = [-out[1], out[0]], rows = Math.round(26 * detail) + 6, columns = Math.round(12 * detail) + 5
  for (let strand = 0; strand < 3; strand++) {
    const wide = fall.width * [1, 0.62, 0.42][strand], push = [0, 0.28, -0.22][strand], slide = [0, -0.35, 0.42][strand] * fall.width
    soup.sheet(rows, columns, false, (i, j) => {
      const t = i / (rows - 1), u = j / (columns - 1) - 0.5, bend = 2.6 - Math.min(1, t * 5) * 2.6 - Math.max(0, t - 0.2) * 0.35
      const y = t < 0.2 ? fall.top - 0.25 - 0.55 * (t / 0.2) ** 2.4 : mix(fall.top - 0.8, level - 0.1, ((t - 0.2) / 0.8) ** 1.25), w = wide * mix(0.72, 1.12, t), bow = -0.3 * u * u * 4 + push
      return { p: [fall.x + out[0] * (bend - bow) + side[0] * (u * w + slide), y, fall.z + out[1] * (bend - bow) + side[1] * (u * w + slide)], tint: [u + 0.5, t, strand, wide] }
    })
  }
  return soup
}
export { X, Y, Z }
