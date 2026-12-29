// The plan: a small JSON description of a cave. This module checks it, fills in defaults, and can make one from a seed.
import { createRandom, clamp } from './random.js'
import { MOODS } from './moods.js'

export const LIMITS = Object.freeze({
  chambers: [1, 24], radius: [4, 24], height: [4, 24], floor: [-40, 40], position: [-150, 150],
  tunnelWidth: [2.4, 8], tunnelHeight: [2.6, 8], bend: [0, 1], slope: 0.34, amount: [0, 2], chasmWidth: [5, 12], chasmDepth: [4, 14],
})
export const FEATURES = Object.freeze(['stalactites', 'crystals', 'mushrooms', 'lanterns', 'boulders', 'pillars', 'motes'])
export const SIZES = Object.freeze({ small: 3, medium: 5, large: 9 })
const PLAN_KEYS = ['seed', 'size', 'mood', 'chambers', 'tunnels', 'features', 'route', 'name']
const CHAMBER_KEYS = ['id', 'at', 'floor', 'radius', 'height', 'terraces', 'pool', 'waterfall', 'chasm', 'skylight', 'crystals', 'mushrooms', 'pillars']
const TUNNEL_KEYS = ['from', 'to', 'width', 'height', 'bend']

export class PlanError extends Error {
  constructor(problems) { super(`The cave plan has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n- ${problems.join('\n- ')}`); this.name = 'PlanError'; this.problems = problems }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const show = (v) => { const s = JSON.stringify(v) ?? String(v); return s.length > 40 ? `${s.slice(0, 37)}...` : s }

/** Ids reachable from the first chamber. */
export function reachable(chambers, tunnels) {
  const seen = new Set(chambers.length ? [chambers[0].id] : []), queue = [...seen]
  while (queue.length) {
    const id = queue.shift()
    for (const t of tunnels) for (const [a, b] of [[t.from, t.to], [t.to, t.from]]) if (a === id && !seen.has(b)) { seen.add(b); queue.push(b) }
  }
  return seen
}

/** The longest walk through the cave that passes each chamber at most once, found on the spanning tree. */
export function defaultRoute(chambers, tunnels) {
  const next = new Map(chambers.map((c) => [c.id, []])), root = new Map(chambers.map((c) => [c.id, c.id]))
  const find = (id) => { while (root.get(id) !== id) id = root.get(id); return id }
  for (const t of tunnels) if (find(t.from) !== find(t.to)) { root.set(find(t.from), find(t.to)); next.get(t.from).push(t.to); next.get(t.to).push(t.from) }
  const farthest = (start) => {
    let best = [start]
    const walk = (path) => { if (path.length > best.length) best = path; for (const id of next.get(path.at(-1))) if (!path.includes(id)) walk([...path, id]) }
    walk([start])
    return best
  }
  return chambers.length ? farthest(chambers[0].id) : []
}

/** Checks a plan and returns a complete copy. Throws a PlanError that lists every problem found. */
export function validatePlan(input) {
  if (!isObject(input)) throw new PlanError(['the plan must be a JSON object'])
  const problems = [], bad = (text) => { problems.push(text) }
  const number = (value, [low, high], fallback, where) => {
    if (value === undefined) return fallback
    if (typeof value !== 'number' || !Number.isFinite(value)) { bad(`${where} must be a number, got ${show(value)}`); return fallback }
    if (value < low || value > high) { bad(`${where} must be between ${low} and ${high}, got ${value}`); return fallback }
    return value
  }
  const known = (object, keys, where) => { for (const key of Object.keys(object)) if (!keys.includes(key)) bad(`${where} has an unknown field ${show(key)}. Known fields: ${keys.join(', ')}`) }
  known(input, PLAN_KEYS, 'the plan')

  const seed = input.seed ?? 1
  if (!(typeof seed === 'string' && seed.length > 0 && seed.length <= 80) && !(typeof seed === 'number' && Number.isFinite(seed))) bad('seed must be a number or a text of 1 to 80 characters')
  const mood = input.mood ?? 'lantern'
  if (typeof mood !== 'string' || !Object.hasOwn(MOODS, mood)) bad(`mood must be one of ${Object.keys(MOODS).join(', ')}, got ${show(mood)}`)
  if (input.size !== undefined && !(typeof input.size === 'string' && Object.hasOwn(SIZES, input.size))) bad(`size must be one of ${Object.keys(SIZES).join(', ')}, got ${show(input.size)}`)
  if (problems.length) throw new PlanError(problems)

  if (input.chambers === undefined) {
    if (input.tunnels !== undefined || input.route !== undefined) throw new PlanError(['tunnels and route need chambers'])
    return validatePlan({ ...randomPlan({ seed, size: input.size, mood }), ...(input.name === undefined ? {} : { name: input.name }), ...(input.features === undefined ? {} : { features: input.features }) })
  }
  if (!Array.isArray(input.chambers) || input.chambers.length < 1 || input.chambers.length > LIMITS.chambers[1]) throw new PlanError([`chambers must be a list of 1 to ${LIMITS.chambers[1]}`])
  if (input.tunnels !== undefined && (!Array.isArray(input.tunnels) || input.tunnels.length > 60)) throw new PlanError(['tunnels must be a list of at most 60'])

  const ids = new Set()
  const chambers = input.chambers.map((c, i) => {
    if (!isObject(c)) { bad(`chamber ${i + 1} must be an object`); return null }
    const id = c.id ?? `c${i + 1}`, where = `chamber ${show(id)}`
    known(c, CHAMBER_KEYS, where)
    if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id)) bad(`${where}: id must be 1 to 40 letters, digits, - or _`)
    if (ids.has(id)) bad(`two chambers have the id ${show(id)}`)
    ids.add(id)
    if (!Array.isArray(c.at) || c.at.length !== 2) bad(`${where}: at must be [x, z] in metres`)
    const at = [0, 1].map((k) => number(c.at?.[k] ?? 0, LIMITS.position, 0, `${where}: at[${k}]`))
    const radius = number(c.radius, LIMITS.radius, 9, `${where}: radius`), height = number(c.height, LIMITS.height, clamp(radius * 0.9, 4, 24), `${where}: height`)
    for (const key of ['pool', 'waterfall', 'skylight']) if (c[key] !== undefined && typeof c[key] !== 'boolean') bad(`${where}: ${key} must be true or false`)
    let chasm = null
    if (c.chasm !== undefined && c.chasm !== false && c.chasm !== null) {
      if (c.chasm !== true && !isObject(c.chasm)) bad(`${where}: chasm must be true, false or { width, depth }`)
      else {
        if (isObject(c.chasm)) known(c.chasm, ['width', 'depth'], `${where}: chasm`)
        chasm = { width: number(c.chasm.width, LIMITS.chasmWidth, clamp(radius * 0.7, 5, 10), `${where}: chasm width`), depth: number(c.chasm.depth, LIMITS.chasmDepth, 9, `${where}: chasm depth`) }
        if (radius < chasm.width / 2 + 5) bad(`${where}: a chasm ${chasm.width} m wide needs a radius of at least ${chasm.width / 2 + 5}`)
        if (c.pool || c.waterfall) bad(`${where}: a chamber can have a chasm or a pool, not both`)
      }
    }
    const pool = Boolean(c.pool || c.waterfall)
    if (pool && radius < 7) bad(`${where}: a pool needs a radius of at least 7`)
    if (c.waterfall && height < 6) bad(`${where}: a waterfall needs a height of at least 6`)
    return {
      id, at, radius, height, floor: number(c.floor, LIMITS.floor, 0, `${where}: floor`), chasm, pool, waterfall: c.waterfall === true, skylight: c.skylight === true,
      terraces: number(c.terraces, [0, 6], clamp(height * 0.2, 0, 3.2), `${where}: terraces`),
      crystals: number(c.crystals, LIMITS.amount, 0.5, `${where}: crystals`), mushrooms: number(c.mushrooms, LIMITS.amount, 0.35, `${where}: mushrooms`),
      pillars: number(c.pillars, LIMITS.amount, 1, `${where}: pillars`),
    }
  }).filter(Boolean)

  const byId = new Map(chambers.map((c) => [c.id, c])), pairs = new Set()
  const tunnels = (input.tunnels ?? []).map((t, i) => {
    if (!isObject(t)) { bad(`tunnel ${i + 1} must be an object`); return null }
    const where = `tunnel ${i + 1} (${show(t.from)} to ${show(t.to)})`
    known(t, TUNNEL_KEYS, where)
    for (const end of [t.from, t.to]) if (!byId.has(end)) bad(`${where}: there is no chamber ${show(end)}`)
    if (!byId.has(t.from) || !byId.has(t.to)) return null
    if (t.from === t.to) { bad(`${where}: a tunnel cannot join a chamber to itself`); return null }
    const pair = [t.from, t.to].sort().join('/')
    if (pairs.has(pair)) { bad(`${where}: these chambers are already joined`); return null }
    pairs.add(pair)
    return { from: t.from, to: t.to, width: number(t.width, LIMITS.tunnelWidth, 3.6, `${where}: width`), height: number(t.height, LIMITS.tunnelHeight, 3.8, `${where}: height`), bend: number(t.bend, LIMITS.bend, 0.4, `${where}: bend`) }
  }).filter(Boolean)

  if (!problems.length) checkShape(chambers, tunnels, byId, bad)

  const features = Object.fromEntries(FEATURES.map((name) => [name, 1]))
  if (input.features !== undefined && !isObject(input.features)) bad('features must be an object')
  else if (input.features) {
    known(input.features, FEATURES, 'features')
    for (const name of FEATURES) features[name] = number(input.features[name], LIMITS.amount, 1, `features.${name}`)
  }
  let route = input.route
  if (route !== undefined && (!Array.isArray(route) || route.length < 1 || route.length > 60)) bad('route must be a list of chamber ids')
  else if (route) {
    for (const id of route) if (!byId.has(id)) bad(`route: there is no chamber ${show(id)}`)
    for (let i = 1; i < route.length; i++) if (byId.has(route[i]) && byId.has(route[i - 1]) && !pairs.has([route[i - 1], route[i]].sort().join('/'))) bad(`route: no tunnel joins ${show(route[i - 1])} and ${show(route[i])}`)
  }
  if (input.name !== undefined && (typeof input.name !== 'string' || input.name.length > 80)) bad('name must be a text of at most 80 characters')
  if (problems.length) throw new PlanError(problems)
  return { name: input.name ?? 'Cave', seed, mood, chambers, tunnels, features, route: route ? [...route] : defaultRoute(chambers, tunnels) }
}

function checkShape(chambers, tunnels, byId, bad) {
  const seen = reachable(chambers, tunnels), lost = chambers.filter((c) => !seen.has(c.id))
  if (lost.length) bad(`no tunnel leads to ${lost.map((c) => show(c.id)).join(', ')} from ${show(chambers[0].id)}`)
  for (let i = 0; i < chambers.length; i++) for (let j = i + 1; j < chambers.length; j++) {
    const a = chambers[i], b = chambers[j], gap = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) - a.radius - b.radius
    if (gap < 4) bad(`chambers ${show(a.id)} and ${show(b.id)} are too close: leave at least 4 m of rock between them (now ${gap.toFixed(1)})`)
  }
  for (const t of tunnels) {
    const a = byId.get(t.from), b = byId.get(t.to), length = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) - a.radius - b.radius
    if (length > 0 && Math.abs(a.floor - b.floor) / length > LIMITS.slope) bad(`the tunnel from ${show(a.id)} to ${show(b.id)} is too steep: ${Math.abs(a.floor - b.floor).toFixed(1)} m over ${length.toFixed(1)} m. Keep the rise under ${LIMITS.slope} m per metre`)
    for (const c of chambers) if (c !== a && c !== b && distanceToSegment(c.at, a.at, b.at) < c.radius + t.width / 2 + 2.5) bad(`the tunnel from ${show(a.id)} to ${show(b.id)} runs into chamber ${show(c.id)}`)
  }
  for (let i = 0; i < tunnels.length; i++) for (let j = i + 1; j < tunnels.length; j++) {
    const a = tunnels[i], b = tunnels[j]
    if ([b.from, b.to].some((id) => id === a.from || id === a.to)) continue
    if (cross(byId.get(a.from).at, byId.get(a.to).at, byId.get(b.from).at, byId.get(b.to).at)) bad(`the tunnels ${a.from} to ${a.to} and ${b.from} to ${b.to} cross. Tunnels cannot pass over each other`)
  }
}

export function distanceToSegment([px, pz], [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return Math.hypot(px - ax - dx * t, pz - az - dz * t)
}
function cross(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)
}

/** Makes a plan from a seed: a winding chain of chambers, some with side rooms. The result always passes validatePlan. */
export function randomPlan({ seed = 1, size = 'medium', mood = 'lantern' } = {}) {
  const count = SIZES[size] ?? SIZES.medium
  for (let attempt = 0; attempt < 40; attempt++) {
    const random = createRandom(`plan/${seed}/${attempt}`), chambers = [], tunnels = []
    let heading = random.range(0, Math.PI * 2)
    for (let i = 0; i < count; i++) {
      const big = i > 0 && i % 2 === 1, radius = Math.round(big ? random.range(11, 15) : random.range(6.5, 9)), height = Math.round(radius * random.range(0.8, 1.05))
      let chamber = null, parent = null
      for (let tries = 0; tries < 30 && !chamber; tries++) {
        parent = i === 0 ? null : tries < 18 ? chambers[i - 1] : random.pick(chambers)
        const angle = heading + random.range(-0.9, 0.9), length = random.range(9, 15)
        const at = parent ? [0, 1].map((k) => Math.round(parent.at[k] + [Math.cos(angle), Math.sin(angle)][k] * (parent.radius + radius + length))) : [0, 0]
        const floor = parent ? Math.round((parent.floor + random.range(-0.24, 0.12) * length) * 2) / 2 : 0
        const clear = chambers.every((c) => Math.hypot(c.at[0] - at[0], c.at[1] - at[1]) > c.radius + radius + 6)
          && (!parent || chambers.every((c) => c === parent || distanceToSegment(c.at, parent.at, at) > c.radius + 6))
          && tunnels.every((t) => { const a = chambers.find((c) => c.id === t.from), b = chambers.find((c) => c.id === t.to); return distanceToSegment(at, a.at, b.at) > radius + 6 && (a === parent || b === parent || !cross(a.at, b.at, parent.at, at)) })
        if (clear && at.every((v) => Math.abs(v) < 145)) { chamber = { id: `c${i + 1}`, at, radius, height, floor }; heading = angle }
      }
      if (!chamber) break
      const special = big ? ['waterfall', 'chasm', 'skylight', 'waterfall'][((i - 1) / 2) % 4] : null
      if (special) chamber[special] = true
      chamber.crystals = Number(random.range(0.3, 1.4).toFixed(2)); chamber.mushrooms = Number(random.range(0.1, 1.2).toFixed(2))
      chambers.push(chamber)
      if (parent) tunnels.push({ from: parent.id, to: chamber.id, width: Number(random.range(3, 4.6).toFixed(1)), height: Number(random.range(3.2, 4.6).toFixed(1)), bend: Number(random.range(0.2, 0.8).toFixed(2)) })
    }
    if (chambers.length < count) continue
    const plan = { name: `Cave ${seed}`, seed, mood, chambers, tunnels }
    try { validatePlan(plan); return plan } catch { /* this draw does not fit, take the next one */ }
  }
  throw new Error(`No ${size} cave could be drawn for seed ${show(seed)}. Try another seed`)
}
