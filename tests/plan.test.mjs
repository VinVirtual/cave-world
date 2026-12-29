import test from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS, PlanError, defaultRoute, randomPlan, reachable, validatePlan } from '../src/plan.js'
import { example, pair } from './helpers.mjs'

const refuses = (plan, pattern) => assert.throws(() => validatePlan(plan), (e) => e instanceof PlanError && pattern.test(e.message))

test('fills in defaults and leaves the input alone', () => {
  const input = pair(), before = JSON.stringify(input), plan = validatePlan(input)
  assert.equal(JSON.stringify(input), before)
  assert.equal(plan.mood, 'lantern'); assert.deepEqual(plan.route, ['a', 'b']); assert.equal(plan.features.crystals, 1)
})
test('a checked plan can be checked again with the same result', () => { for (const plan of [pair(), example()]) { const once = validatePlan(plan); assert.deepEqual(validatePlan(once), once) } })
test('refuses things that are not plans', () => { for (const bad of [null, 4, 'x', [], undefined]) refuses(bad, /JSON object/) })
test('refuses unknown fields and says which are known', () => { refuses(pair({ glow: 1 }), /unknown field "glow".*Known fields: seed/); refuses(pair({ features: { bats: 1 } }), /unknown field "bats"/) })
test('names that live on every object are not moods or sizes', () => { refuses({ mood: 'constructor' }, /mood must be one of/); refuses({ size: 'toString' }, /size must be one of/); refuses({ mood: ['lantern'] }, /mood must be one of/) })
test('refuses numbers that are out of range, not finite or text', () => {
  for (const radius of [NaN, Infinity, '9', 2, 900, null]) refuses(pair({ chambers: [{ id: 'a', at: [0, 0], radius }], tunnels: [] }), /radius must be/)
})
test('lists every problem at once', () => {
  try { validatePlan(pair({ chambers: [{ id: 'a b', at: [0], radius: 1 }], tunnels: [{ from: 'q', to: 'a b' }] })); assert.fail('accepted') } catch (e) { assert.ok(e.problems.length >= 4, e.message) }
})
test('refuses a chamber no tunnel reaches', () => { refuses(pair({ tunnels: [] }), /no tunnel leads to "b"/) })
test('refuses chambers that touch', () => { refuses(pair({ chambers: [{ id: 'a', at: [0, 0], radius: 8 }, { id: 'b', at: [15, 0], radius: 8 }] }), /too close/) })
test('refuses a tunnel too steep to walk', () => { refuses(pair({ chambers: [{ id: 'a', at: [0, 0], radius: 8 }, { id: 'b', at: [30, 0], radius: 9, floor: -12 }] }), /too steep/) })
test('refuses a tunnel through another chamber, and tunnels that cross', () => {
  const c = (id, x, z) => ({ id, at: [x, z], radius: 6 })
  refuses({ chambers: [c('a', 0, 0), c('b', 60, 0), c('m', 30, 2)], tunnels: [{ from: 'a', to: 'b' }, { from: 'a', to: 'm' }] }, /runs into chamber "m"/)
  refuses({ chambers: [c('a', 0, 0), c('b', 40, 40), c('c', 40, 0), c('d', 0, 40)], tunnels: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }, { from: 'a', to: 'c' }] }, /cross/)
})
test('refuses doubled tunnels, loops to self and doubled ids', () => {
  refuses(pair({ tunnels: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }] }), /already joined/)
  refuses(pair({ tunnels: [{ from: 'a', to: 'a' }] }), /to itself/)
  refuses(pair({ chambers: [{ id: 'a', at: [0, 0] }, { id: 'a', at: [40, 0] }] }), /two chambers/)
})
test('a route must follow tunnels', () => { refuses(pair({ route: ['a', 'z'] }), /no chamber "z"/); refuses(pair({ route: ['a', 'a'] }), /no tunnel joins/); assert.deepEqual(validatePlan(pair({ route: ['a', 'b', 'a'] })).route, ['a', 'b', 'a']) })
test('a chasm and a pool need room, and cannot share a chamber', () => {
  const one = (c) => ({ chambers: [{ id: 'a', at: [0, 0], ...c }] })
  refuses(one({ radius: 6, chasm: { width: 10 } }), /needs a radius/); refuses(one({ radius: 14, chasm: true, pool: true }), /not both/); refuses(one({ radius: 5, pool: true }), /pool needs/)
})
test('too many chambers are refused before any work is done', () => { refuses({ chambers: Array.from({ length: LIMITS.chambers[1] + 1 }, () => ({})) }, /1 to 24/) })
test('reachable follows tunnels both ways', () => { assert.deepEqual([...reachable([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [{ from: 'b', to: 'a' }])], ['a', 'b']) })
test('the default route is the longest walk without repeats', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }))
  assert.deepEqual(defaultRoute(ids, [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'b', to: 'd' }, { from: 'd', to: 'e' }]), ['a', 'b', 'd', 'e'])
})
test('random plans are valid and connected for 60 seeds in every size', () => {
  for (const size of ['small', 'medium', 'large']) for (let seed = 0; seed < 20; seed++) {
    const plan = validatePlan(randomPlan({ seed, size }))
    assert.equal(reachable(plan.chambers, plan.tunnels).size, plan.chambers.length)
  }
})
test('a seed always draws the same plan, and other seeds draw others', () => {
  assert.deepEqual(randomPlan({ seed: 'moth' }), randomPlan({ seed: 'moth' }))
  assert.notDeepEqual(randomPlan({ seed: 'moth' }), randomPlan({ seed: 'moss' }))
})
test('a plan may be just a seed', () => { const plan = validatePlan({ seed: 'only', size: 'small', features: { crystals: 0 } }); assert.equal(plan.chambers.length, 3); assert.equal(plan.features.crystals, 0) })
test('the example plan is valid', () => { assert.equal(validatePlan(example()).route.length, 5) })
