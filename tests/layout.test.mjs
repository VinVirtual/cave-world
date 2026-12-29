import test from 'node:test'
import assert from 'node:assert/strict'
import { TRAIL, createLayout } from '../src/layout.js'
import { createField } from '../src/field.js'
import { GAP, CLEARANCE, HANGING_ROOM } from '../src/placement.js'
import { randomPlan, validatePlan } from '../src/plan.js'
import { example, placed } from './helpers.mjs'

const PLANS = [example(), randomPlan({ seed: 'moth' }), randomPlan({ seed: 4, size: 'small' })]
const lay = (plan) => createLayout(validatePlan(plan))

test('every trail is carved wide and high enough to walk', () => {
  for (const plan of PLANS) {
    const layout = lay(plan), field = createField(layout)
    for (const t of layout.trails) if (t.kind !== 'bridge') for (let i = 0; i < t.points.length; i += 3) {
      const [x, z] = t.points[i], col = field.column(x, z)
      if (layout.slots.some((s) => Math.abs((x - s.x) * s.along[0] + (z - s.z) * s.along[1]) < s.half + 1.5)) continue
      for (const up of [0.6, 1.2, 1.8]) assert.ok(field.at(col, col.base + up) > 0.35, `${t.kind} at ${x.toFixed(1)}, ${z.toFixed(1)}: ${up} m up`)
    }
  }
})
test('the floor along every trail has no steps and no steep parts', () => {
  for (const plan of PLANS) { const layout = lay(plan); for (const t of layout.trails) for (let i = 1; i < t.points.length; i++) { const [a, b] = [t.points[i - 1], t.points[i]], run = Math.hypot(a[0] - b[0], a[1] - b[1]); assert.ok(Math.abs(layout.floorAt(...a) - layout.floorAt(...b)) < run * 0.75 + 0.02, `${t.kind} near ${a}`) } }
})
test('floor height is continuous everywhere, not only on trails', () => {
  const layout = lay(PLANS[0])
  for (let i = 0; i < 3000; i++) { const x = (i * 7.31) % 80 - 5, z = (i * 3.77) % 85 - 8, a = layout.column(x, z), b = layout.column(x + 0.01, z); if (a.trail < TRAIL.reach && b.trail < TRAIL.reach) assert.ok(Math.abs(a.floor - b.floor) < 0.04, `${x}, ${z}`) }
})
test('tunnel floors meet the floors of the chambers they join', () => {
  const layout = lay(PLANS[0])
  for (const t of layout.trails) if (t.kind === 'tunnel') { assert.equal(t.floors[0], layout.byId.get(t.from).floor); assert.equal(t.floors.at(-1), layout.byId.get(t.to).floor) }
})
test('bent tunnels keep away from chambers they do not serve', () => {
  for (let seed = 0; seed < 12; seed++) { const layout = lay(randomPlan({ seed })); for (const t of layout.trails) if (t.kind === 'tunnel') for (const r of layout.rooms) if (r.id !== t.from && r.id !== t.to) for (const p of t.points) assert.ok(Math.hypot(p[0] - r.x, p[1] - r.z) > r.radius) }
})
test('no item stands on a trail or hangs low over one', () => {
  for (const plan of PLANS) { const { items, layout } = placed(plan); for (const i of items) { if (i.kind === 'bridge' || i.layer === 'deep') continue; const col = layout.column(i.x, i.z); assert.ok(col.trail >= TRAIL.halfWidth + CLEARANCE + i.r - 1e-9 || i.low - col.base >= HANGING_ROOM, `${i.kind} at ${i.x}, ${i.z}`) } }
})
test('items on one layer never overlap', () => {
  for (const plan of PLANS) { const items = placed(plan).items.filter((i) => i.kind !== 'bridge'); for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) if (items[a].layer === items[b].layer && items[a].layer !== 'deep') assert.ok(Math.hypot(items[a].x - items[b].x, items[a].z - items[b].z) >= items[a].r + items[b].r + GAP - 1e-9, `${items[a].kind} and ${items[b].kind}`) }
})
test('lights hang in the open, not inside rock', () => { for (const plan of PLANS) { const { lights, field } = placed(plan); for (const l of lights) if (l.kind !== 3) assert.ok(field.room(l.x, l.y, l.z) > 0) } })
test('stalactites leave space above the floor', () => { const { items, layout } = placed(PLANS[0]); for (const i of items) if (i.kind === 'stalactite') assert.ok(i.low > layout.floorAt(i.x, i.z)) })
test('turning a feature off removes it and leaves the others where they were', () => {
  const all = placed(PLANS[0]).items, none = placed({ ...PLANS[0], features: { ...PLANS[0].features, mushrooms: 0 } }).items
  assert.equal(none.filter((i) => i.kind === 'mushroom').length, 0)
  const spot = (l, kind) => l.filter((i) => i.kind === kind).map((i) => [i.x, i.z])
  for (const kind of ['pillar', 'lantern', 'crystals']) assert.deepEqual(spot(none, kind), spot(all, kind))
})
test('the example has every feature the plan asks for', () => { const kinds = new Set(placed(PLANS[0]).items.map((i) => i.kind)); for (const k of ['bridge', 'lantern', 'crystals', 'mushroom', 'stalactite', 'stalagmite', 'pillar', 'boulder']) assert.ok(kinds.has(k), k) })
