import test from 'node:test'
import assert from 'node:assert/strict'
import { createFacets, createNoise, createRandom, smoothMax, smoothMin } from '../src/random.js'

test('same seed, same numbers; forks do not disturb each other', () => {
  const a = createRandom('x'), b = createRandom('x'); b.fork('side').next()
  assert.deepEqual(Array.from({ length: 5 }, a.next), Array.from({ length: 5 }, b.next))
  assert.notEqual(createRandom('x').fork('p').next(), createRandom('x').fork('q').next())
})
test('noise stays in range, is smooth, and changes with the seed', () => {
  const n = createNoise(1), m = createNoise(2); let far = 0, step = 0, other = 0
  for (let i = 0; i < 4000; i++) { const x = i * 0.173, v = n(x, 1.3, 2.7); far = Math.max(far, Math.abs(v)); step = Math.max(step, Math.abs(n(x + 0.001, 1.3, 2.7) - v)); other += Math.abs(m(x, 1.3, 2.7) - v) }
  assert.ok(far <= 1.2 && far > 0.4); assert.ok(step < 0.01); assert.ok(other > 100)
})
test('periodic noise and facets tile without a seam', () => {
  const n = createNoise(3, 8), f = createFacets(3, 5)
  for (let i = 0; i < 50; i++) { const y = i * 0.31; assert.ok(Math.abs(n(0.2, y, 0.5) - n(8.2, y, 0.5)) < 1e-9); assert.ok(Math.abs(f(0.2, y, 0.5) - f(5.2, y, 0.5)) < 1e-9) }
})
test('smooth max and min never cut past the plain ones', () => { for (const [a, b] of [[0, 1], [2, 2], [-3, 0.1]]) { assert.ok(smoothMax(a, b, 1) >= Math.max(a, b)); assert.ok(smoothMin(a, b, 1) <= Math.min(a, b)) } })
