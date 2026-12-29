import { readFileSync } from 'node:fs'
import { buildCave } from '../src/build.js'
import { createLayout } from '../src/layout.js'
import { createField } from '../src/field.js'
import { placeFeatures } from '../src/placement.js'
import { createSpace } from '../src/space.js'
import { validatePlan } from '../src/plan.js'

export const example = () => JSON.parse(readFileSync(new URL('../examples/lantern-deep/plan.json', import.meta.url), 'utf8'))
export const pair = (extra = {}) => ({ seed: 5, chambers: [{ id: 'a', at: [0, 0], radius: 8 }, { id: 'b', at: [30, 0], radius: 9 }], tunnels: [{ from: 'a', to: 'b' }], ...extra })
const cache = new Map()
/** Builds each cave once for the whole test file. */
export function built(plan, tier = 'phone') {
  const key = JSON.stringify([plan, tier])
  if (!cache.has(key)) cache.set(key, buildCave(plan, { tier }).then((data) => ({ data, space: createSpace({ ...data, rail: { points: data.rail } }) })))
  return cache.get(key)
}
export function placed(plan) { const layout = createLayout(validatePlan(plan)), field = createField(layout); return { layout, field, ...placeFeatures(field) } }
