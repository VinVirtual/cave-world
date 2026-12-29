import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { buildCave, splitMesh, transferables } from '../src/build.js'
import { keepOneCave } from '../src/mesher.js'
import { Soup, addBoulder, addBridge, addCrystals, addLantern, addMushroom, addSpike, deckHeight } from '../src/props.js'
import { TIERS, pickTier } from '../src/tiers.js'
import { encodeLight } from '../src/light.js'
import { randomPlan } from '../src/plan.js'
import { built, example, pair } from './helpers.mjs'

const PLANS = [example(), randomPlan({ seed: 'moth' }), pair()]
const hash = (data) => { const h = createHash('sha256'); for (const buffer of transferables(data)) h.update(new Uint8Array(buffer)); return h.update(JSON.stringify([data.items, data.lights, data.rail])).digest('hex') }

test('the same seed gives the same cave, to the last byte', async () => {
  const [a, b, c] = [await buildCave(pair(), { tier: 'phone' }), await buildCave(pair(), { tier: 'phone' }), await buildCave(pair({ seed: 6 }), { tier: 'phone' })]
  assert.equal(hash(a), hash(b)); assert.notEqual(hash(a), hash(c))
})
test('phone and desktop get the same items in the same places', async () => {
  const phone = await buildCave(pair(), { tier: 'phone' }), desktop = await buildCave(pair(), { tier: 'desktop' })
  assert.deepEqual(phone.items, desktop.items); assert.deepEqual(phone.lights, desktop.lights)
  assert.ok(phone.stats.rockTriangles < desktop.stats.rockTriangles * 0.6)
})
test('caves stay inside the budget of both tiers', async () => {
  for (const [plan, tier] of [...PLANS.map((p) => [p, 'phone']), [PLANS[0], 'desktop']]) { const { stats } = (await built(plan, tier)).data, limit = TIERS[tier]; assert.ok(stats.rockTriangles <= limit.rockTriangles); assert.ok(stats.propTriangles <= limit.propTriangles); assert.ok(stats.gridCells <= limit.cells) }
})
test('a cave too big for the budget is made coarser, not refused', async () => {
  const wide = { seed: 1, chambers: Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, at: [i * 58 - 116, 0], radius: 23, height: 22, crystals: 0, mushrooms: 0 })), tunnels: Array.from({ length: 4 }, (_, i) => ({ from: `r${i}`, to: `r${i + 1}` })), features: { stalactites: 0, boulders: 0 } }
  const { stats } = await buildCave(wide, { tier: 'phone' })
  assert.ok(stats.voxel > TIERS.phone.voxel); assert.ok(stats.gridCells <= TIERS.phone.cells); assert.ok(stats.rockTriangles <= TIERS.phone.rockTriangles)
})
test('rock normals point into the open air', async () => {
  const { data, space } = await built(PLANS[0]); let good = 0, all = 0
  for (const m of data.rock) for (let i = 0; i < m.positions.length; i += 303) { const p = m.positions.subarray(i, i + 3), n = m.normals.subarray(i, i + 3), at = (s) => space.room(p[0] + n[0] * s, p[1] + n[1] * s, p[2] + n[2] * s); all++; if (at(0.3) > at(-0.3)) good++ }
  assert.ok(good / all > 0.85, `${good} of ${all}`)
})
test('every mesh is well formed', async () => {
  const { data } = await built(PLANS[0])
  for (const m of [...data.rock, ...data.props, ...data.crystals, ...data.falls, ...data.pools.map((p) => p.surface)]) {
    const count = m.positions.length / 3
    assert.ok(m.positions.every(Number.isFinite)); assert.equal(m.indices.length % 3, 0); assert.ok(m.indices.every((i) => i < count))
    if (m.amounts) assert.equal(m.amounts.length, count * 4)
  }
})
test('there is one connected cave with no floating rock', async () => {
  const nx = 12, grid = { nx, ny: nx, nz: nx, min: [0, 0, 0], voxel: 1, data: new Int16Array(nx ** 3).fill(-4096) }, set = (x, y, z, v) => { grid.data[x + nx * (y + nx * z)] = v }
  for (let x = 2; x < 8; x++) for (let y = 2; y < 8; y++) for (let z = 2; z < 8; z++) set(x, y, z, 4096)
  set(5, 5, 5, -4096); set(10, 10, 10, 4096)
  assert.equal(keepOneCave(grid, [3, 3, 3]), 2)
  assert.ok(grid.data[5 + nx * (5 + nx * 5)] > 0); assert.ok(grid.data[10 + nx * (10 + nx * 10)] < 0)
  assert.throws(() => keepOneCave(grid, [0, 0, 0]), /no open air/)
})
test('shapes face outwards and their winding agrees with their normals', () => {
  const at = { x: 0, y: 0, z: 0, seed: 1, turn: 0.4, tint: 0.5 }, round = (p) => [p[0], 0, p[2]]
  for (const [name, make, out, share] of [
    ['stalactite', (s) => addSpike(s, { ...at, r: 0.4, length: 3 }, 1, true), round, 0.9], ['stalagmite', (s) => addSpike(s, { ...at, radius: 0.4, length: 2 }, 1, false), round, 0.9],
    ['boulder', (s) => addBoulder(s, { ...at, size: 1 }, 1), (p) => p, 0.97], ['crystals', (s) => addCrystals(s, { ...at, size: 1, axis: [0, 1, 0] }, 1), round, 0.6], ['mushroom', (s) => addMushroom(s, { ...at, height: 4, cap: 1.6 }, 1), round, 0.5],
  ]) {
    const s = new Soup(); make(s); let agree = 0, away = 0, all = 0
    for (let i = 0; i < s.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => s.positions.slice(s.indices[i + k] * 3, s.indices[i + k] * 3 + 3)), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      if (Math.hypot(...n) < 1e-9) continue
      all++; const m = [0, 1, 2].map((k) => [0, 1, 2].reduce((t, v) => t + s.normals[s.indices[i + v] * 3 + k], 0)), o = out(a), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
      if (dot(n, m) > 0) agree++; if (dot(n, o) > 0) away++
    }
    assert.ok(agree / all > 0.97, `${name} winding ${agree / all}`); assert.ok(away / all >= share, `${name} outward ${away / all}`)
  }
})
test('the bridge sags in the middle and meets both ends', () => {
  const b = { x: 0, z: 0, y: 2, sag: 0.5, width: 1.7, from: { x: -5, z: 0 }, to: { x: 5, z: 0 }, lanterns: true }, s = new Soup()
  assert.equal(deckHeight(b, 0), 2); assert.equal(deckHeight(b, 1), 2); assert.equal(deckHeight(b, 0.5), 1.5)
  assert.equal(addBridge(s, b).length, 2); assert.ok(s.positions.every(Number.isFinite)); assert.equal(addLantern(new Soup(), 0, 0, 0, 0).length, 3)
})
test('splitting a mesh keeps every triangle', async () => {
  const positions = new Float32Array(Array.from({ length: 300 }, (_, i) => (i * 37) % 50)), indices = Uint32Array.from({ length: 99 }, (_, i) => i), parts = splitMesh({ positions, normals: positions, indices }, 10)
  assert.equal(parts.reduce((n, p) => n + p.indices.length, 0), 99); assert.ok(parts.length > 1)
})
test('progress runs forward from 0 to 1 and pauses are awaited', async () => {
  const seen = []; let pauses = 0
  await buildCave(pair(), { tier: 'phone', onProgress: (f) => seen.push(f), pause: async () => { pauses++ } })
  assert.ok(seen.every((v, i) => i === 0 || v >= seen[i - 1])); assert.equal(seen.at(-1), 1); assert.ok(pauses > 10)
})
test('stored light keeps its order and never leaves its range', () => { assert.equal(encodeLight(-1), 0); assert.equal(encodeLight(1e9), 1); assert.ok(encodeLight(0.01) < encodeLight(0.02)) })
test('lamps light the rock near them', async () => {
  const { data } = await built(PLANS[0]), lamp = data.lights.find((l) => l.kind === 0); let near = 0
  for (const m of data.rock) for (let v = 0; v < m.positions.length / 3; v++) if (Math.hypot(m.positions[v * 3] - lamp.x, m.positions[v * 3 + 1] - lamp.y, m.positions[v * 3 + 2] - lamp.z) < 2.5) near = Math.max(near, m.amounts[v * 4])
  assert.ok(near > 20000)
})
test('a finished cave can be sent from a worker', async () => { const { data } = await built(PLANS[2]); const copy = structuredClone(data); assert.equal(hash(copy), hash(data)); assert.ok(transferables(data).every((b) => b instanceof ArrayBuffer)) })
test('an unknown tier is refused', async () => { await assert.rejects(buildCave(pair(), { tier: 'toString' }), /tier must be one of/) })
test('tier guess: small touch screens and weak machines get the phone cave', () => {
  assert.equal(pickTier({ navigator: { maxTouchPoints: 5 }, screen: { width: 390, height: 844 } }), 'phone')
  assert.equal(pickTier({ navigator: { hardwareConcurrency: 2 } }), 'phone'); assert.equal(pickTier({ navigator: { maxTouchPoints: 10, hardwareConcurrency: 12 }, screen: { width: 2560, height: 1440 } }), 'desktop')
})
