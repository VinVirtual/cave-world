import test from 'node:test'
import assert from 'node:assert/strict'
import { BODY } from '../src/space.js'
import { createRail } from '../src/rail.js'
import { createRandom } from '../src/random.js'
import { randomPlan } from '../src/plan.js'
import { built, example, pair } from './helpers.mjs'

const PLANS = [example(), randomPlan({ seed: 'moth' }), randomPlan({ seed: 4, size: 'small' })]

test('a walker can follow the whole ride on foot, over the bridge too', async () => {
  for (const plan of PLANS) {
    const { data, space } = await built(plan); let at = { ...data.start }, bridged = false
    for (const p of data.rail) { at = space.walk(at, p[0] - at.x, p[2] - at.z); bridged ||= at.surface === 'bridge'; assert.ok(Math.hypot(at.x - p[0], at.z - p[2]) < 1.2, `stuck at ${at.x}, ${at.z}`) }
    if (data.bridges.length) assert.ok(bridged)
  }
})
test('a walker who wanders at random never leaves the cave, falls or wades deep', async () => {
  const { data, space } = await built(PLANS[0]), random = createRandom('wander')
  for (let run = 0; run < 12; run++) {
    const start = data.rail[Math.floor(random.next() * data.rail.length)], y = space.floorHeight(start[0], start[2])
    if (y === null) continue
    let at = { x: start[0], y, z: start[2] }, heading = random.range(0, 6.28)
    for (let i = 0; i < 250; i++) {
      heading += random.range(-0.5, 0.5); const next = space.walk(at, Math.cos(heading) * 0.3, Math.sin(heading) * 0.3)
      assert.ok(Math.abs(next.y - at.y) < 3 * BODY.stepDown); assert.ok(space.standable(next.x, next.y, next.z)); assert.ok(space.room(next.x, next.y + 1.2, next.z) > 0); at = next
    }
  }
})
test('a flying camera never ends up in rock, even with huge or broken moves', async () => {
  const { data, space } = await built(PLANS[0]), random = createRandom('fly'); let at = space.pushInside({ x: data.rail[60][0], y: data.rail[60][1], z: data.rail[60][2] })
  for (let i = 0; i < 1500; i++) { const far = i % 50 === 0 ? 60 : 0.6; at = space.fly(at, random.range(-far, far), random.range(-far, far), random.range(-far, far)); assert.ok(space.room(at.x, at.y, at.z) > 0.3) }
  assert.deepEqual(space.fly(at, NaN, 0, 0), at); assert.deepEqual(space.walk(data.start, Infinity, 0), data.start)
})
test('the edge of the chasm stops a walker', async () => {
  const { data, space } = await built(PLANS[0]), b = data.bridges[0], dx = b.to.x - b.from.x, dz = b.to.z - b.from.z, l = Math.hypot(dx, dz), side = [-dz / l, dx / l]
  const x = b.from.x - (dx / l) * 1.5 + side[0] * 3.2, z = b.from.z - (dz / l) * 1.5 + side[1] * 3.2, y = space.floorHeight(x, z)
  assert.notEqual(y, null); const end = space.walk({ x, y, z }, dx, dz)
  assert.ok(end.y > b.y - 2, `fell to ${end.y}`); assert.ok(Math.hypot(end.x - x, end.z - z) < l * 0.7)
})
test('ground answers: rock, bridge, water, and nothing inside rock', async () => {
  const { data, space } = await built(PLANS[0]), b = data.bridges[0], p = data.pools[0]
  assert.equal(space.groundAt(b.x, b.z).surface, 'bridge'); assert.equal(space.groundAt(p.x, p.z).surface, 'water'); assert.ok(space.groundAt(p.x, p.z).depth > 0.5)
  assert.equal(space.floorHeight(p.x, p.z), null); assert.equal(space.floorHeight(-900, 900), null)
})
test('the ride keeps clear of rock and turns smoothly', async () => {
  for (const plan of PLANS) {
    const { data, space } = await built(plan), rail = createRail(data.rail, data.sights, space); let last = null
    for (let i = 0; i <= 500; i++) {
      const { position: p, target } = rail.sample(i / 500), dir = target.map((v, k) => (v - p[k]) / 6)
      assert.ok(space.room(...p) > 0.5, `room at ${i}: ${space.room(...p)}`)
      if (last) { assert.ok(dir[0] * last[0] + dir[1] * last[1] + dir[2] * last[2] > 0.985, `the view snaps at ${i}`) }
      last = dir
    }
  }
})
test('the ride clears every solid item', async () => { for (const plan of PLANS) { const { data } = await built(plan); for (const p of data.rail) for (const s of data.solids) if (p[1] > s.low && p[1] < s.high) assert.ok(Math.hypot(p[0] - s.x, p[2] - s.z) > s.r + 0.3) } })
test('ride positions outside 0 to 1 are held at the ends', () => { const r = createRail([[0, 0, 0], [5, 0, 0], [10, 0, 0]]); assert.deepEqual(r.sample(-3).position, r.sample(0).position); assert.deepEqual(r.sample(9).position, r.sample(1).position); assert.equal(r.length, 10) })
test('a cave of one chamber works', async () => { const { data, space } = await built({ seed: 2, chambers: [{ id: 'only', at: [0, 0], radius: 9 }] }); assert.ok(data.rail.length > 5); assert.ok(space.standable(data.start.x, data.start.y, data.start.z)) })
test('a lost camera is put back on the ride', async () => { const { space } = await built(pair()), p = space.rescue({ x: 500, y: 500, z: 500 }); assert.ok(space.room(p.x, p.y, p.z) > 0.5) })
