import test from 'node:test'
import assert from 'node:assert/strict'
import { Cave, createCave } from '../src/cave.js'
import { CaveControls } from '../src/controls.js'
import { createGovernor, startLoop } from '../src/loop.js'
import { MOODS } from '../src/moods.js'
import { stoneTexels } from '../src/texture.js'
import { PerspectiveCamera } from 'three'
import { built, pair } from './helpers.mjs'

class FakeElement extends EventTarget { getBoundingClientRect() { return { left: 0, width: 400 } } setPointerCapture() {} focus() {} }
const event = (type, props) => Object.assign(new Event(type, { cancelable: true }), props)
const make = async () => new Cave((await built(pair())).data)

test('moods change shader values only, and can be blended', async () => {
  const cave = await make(), before = cave.uniforms.uDensity.value
  cave.setMood('deepgreen', 0.5); assert.ok(Math.abs(cave.uniforms.uDensity.value - (before + MOODS.deepgreen.fogDensity) / 2) < 1e-9)
  cave.setMood('crystal'); assert.equal(cave.uniforms.uMoss.value, 0); assert.throws(() => cave.setMood('constructor'), /mood must be one of/); cave.dispose()
})
test('every mood has the same fields', () => { const keys = Object.keys(MOODS.lantern).sort(); for (const m of Object.values(MOODS)) assert.deepEqual(Object.keys(m).sort(), keys) })
test('reduced motion stops flicker and drift and slows time', async () => { const cave = await make(); cave.setReducedMotion(true).update(100); assert.equal(cave.uniforms.uCalm.value, 0); assert.ok(cave.uniforms.uTime.value < 10); cave.setReducedMotion(false).update(100); assert.equal(cave.uniforms.uTime.value, 100); cave.update(NaN); assert.equal(cave.uniforms.uTime.value, 100); cave.dispose() })
test('dispose reaches every geometry, material and texture, once', async () => {
  const cave = await make(), things = [...cave.owned]; let count = 0
  cave.traverse((o) => { for (const x of [o.geometry, o.material]) if (x) assert.ok(things.includes(x)) })
  for (const t of things) t.addEventListener?.('dispose', () => { count++ })
  cave.dispose(); cave.dispose(); assert.equal(count, things.length); assert.equal(cave.children.length, 0)
})
test('building can be cancelled', async () => { const stop = new AbortController(); await assert.rejects(createCave(pair(), { tier: 'phone', signal: stop.signal, onProgress: (f) => { if (f > 0.05) stop.abort() } }), { name: 'AbortError' }) })
test('controls: keys walk, drag looks, a key leaves the ride, blur lets go', async () => {
  const cave = await make(), camera = new PerspectiveCamera(), element = new FakeElement(), modes = [], c = new CaveControls(cave, camera, element, { onMode: (m) => modes.push(m) })
  c.update(0.016); element.dispatchEvent(event('keydown', { code: 'KeyW' })); assert.equal(c.mode, 'walk')
  const from = { ...c.feet }; for (let i = 0; i < 60; i++) c.update(0.016); assert.ok(Math.hypot(c.feet.x - from.x, c.feet.z - from.z) > 0.3)
  element.dispatchEvent(event('blur', {})); assert.equal(c.held.size, 0)
  const yaw = c.yaw; element.dispatchEvent(event('pointerdown', { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 50 })); element.dispatchEvent(event('pointermove', { pointerId: 1, clientX: 340, clientY: 50 })); assert.notEqual(c.yaw, yaw)
  assert.deepEqual(modes, ['ride', 'walk']); assert.throws(() => c.setMode('swim'), /mode must be/); c.dispose()
  element.dispatchEvent(event('keydown', { code: 'KeyS' })); assert.equal(c.held.size, 0); cave.dispose()
})
test('controls: the left thumb moves, the right thumb looks, and lifting stops', async () => {
  const cave = await make(), element = new FakeElement(), c = new CaveControls(cave, new PerspectiveCamera(), element, { mode: 'walk' }), touch = (type, id, x, y) => element.dispatchEvent(event(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y }))
  touch('pointerdown', 1, 60, 300); touch('pointermove', 1, 60, 200); assert.equal(c.stick.y, -1)
  const yaw = c.yaw; touch('pointerdown', 2, 350, 300); touch('pointermove', 2, 320, 300); assert.notEqual(c.yaw, yaw)
  touch('pointerup', 1, 60, 200); assert.deepEqual(c.stick, { x: 0, y: 0 }); c.dispose(); cave.dispose()
})
test('changing between ride, fly and walk always ends somewhere safe', async () => {
  const cave = await make(), camera = new PerspectiveCamera(), c = new CaveControls(cave, camera, new FakeElement(), { mode: 'ride' })
  for (const mode of ['fly', 'walk', 'ride', 'walk', 'fly', 'ride']) { for (let i = 0; i < 40; i++) c.update(0.05); c.setMode(mode); c.update(0.05); assert.ok(cave.space.room(camera.position.x, camera.position.y, camera.position.z) > 0.1, mode) }
  c.dispose(); cave.dispose()
})
test('the governor lowers resolution when slow, raises it when calm, and ignores pauses', () => {
  const g = createGovernor({ max: 2, window: 10 }); for (let i = 0; i < 40; i++) g.frame(1 / 15)
  const low = g.ratio; assert.ok(low < 1.2 && low >= 0.6); for (let i = 0; i < 100; i++) g.frame(3); assert.equal(g.ratio, low); for (let i = 0; i < 3000; i++) g.frame(1 / 60); assert.equal(g.ratio, 2)
})
test('the loop runs only while the page is visible and on screen, and stop is final', () => {
  let next = 0, watch, frames = 0; const waiting = new Map(), page = Object.assign(new EventTarget(), { hidden: false }), quiet = Object.assign(new EventTarget(), { matches: false }), calm = []
  const env = { document: page, devicePixelRatio: 3, matchMedia: () => quiet, requestAnimationFrame: (f) => { waiting.set(++next, f); return next }, cancelAnimationFrame: (id) => waiting.delete(id), IntersectionObserver: class { constructor(f) { watch = f } observe() {} disconnect() {} } }
  const cave = { limits: { pixelRatio: 1.5 }, update() {}, setReducedMotion: (v) => calm.push(v) }, ratios = [], loop = startLoop({ renderer: { domElement: {}, setPixelRatio: (r) => ratios.push(r) }, cave, frame: () => { frames++ }, env })
  const [id, tick] = [...waiting][0]; waiting.delete(id); tick(16); assert.equal(frames, 1); assert.deepEqual(ratios, [1.5])
  page.hidden = true; page.dispatchEvent(new Event('visibilitychange')); assert.equal(loop.running, false); assert.equal(waiting.size, 0)
  page.hidden = false; page.dispatchEvent(new Event('visibilitychange')); assert.equal(loop.running, true); watch([{ isIntersecting: false }]); assert.equal(loop.running, false); watch([{ isIntersecting: true }]); assert.equal(loop.running, true)
  quiet.matches = true; quiet.dispatchEvent(new Event('change')); assert.deepEqual(calm, [false, true]); loop.stop(); watch([{ isIntersecting: true }]); assert.equal(loop.running, false)
})
test('the stone texture tiles, has slopes both ways, and is the same every time', () => {
  const s = 64, t = stoneTexels(s); assert.deepEqual(t, stoneTexels(s)); let seam = 0, inside = 0
  for (let y = 0; y < s; y++) { seam += Math.abs(t[(y * s) * 4 + 2] - t[(y * s + s - 1) * 4 + 2]); inside += Math.abs(t[(y * s + 30) * 4 + 2] - t[(y * s + 31) * 4 + 2]) }
  assert.ok(seam < inside * 2.5 + 200, `seam ${seam}, inside ${inside}`); let sum = 0; for (let i = 0; i < t.length; i += 4) sum += t[i]; assert.ok(Math.abs(sum / (s * s) - 127.5) < 3)
})
