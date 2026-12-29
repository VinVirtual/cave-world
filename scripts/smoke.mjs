// Browser checks that unit tests cannot do: shaders compile, modes work, the loop pauses, and dispose frees everything.
import { strict as assert } from 'node:assert'
import { withPage } from './page.mjs'

export async function smoke({ log = () => {} } = {}) {
  let passed = 0
  const check = async (name, fn) => { await fn(); passed++; log(`ok ${name}`) }
  await withPage({ query: { tier: 'phone' }, width: 320, height: 240 }, async (page, errors) => {
    const run = (fn, arg) => page.evaluate(fn, arg)
    await check('the page builds in a worker and draws something', async () => {
      const lit = await run(() => { const { demo } = window; demo.view({ u: 0.2 }); const gl = demo.renderer.getContext(), p = new Uint8Array(320 * 240 * 4); gl.readPixels(0, 0, 320, 240, gl.RGBA, gl.UNSIGNED_BYTE, p); return new Set(p.filter((_, i) => i % 4 === 0)).size })
      assert.ok(lit > 20, `only ${lit} levels of red in the picture`)
    })
    await check('walking with the keyboard moves the visitor and stays in the open', async () => {
      const before = await run(() => ({ ...window.demo.state.controls.feet }))
      await page.focus('#view'); await page.keyboard.down('KeyW')
      await page.waitForFunction((b) => { const f = window.demo.state.controls.feet; return Math.hypot(f.x - b.x, f.z - b.z) > 0.3 }, before, { timeout: 60_000 })
      await page.keyboard.up('KeyW')
      assert.equal(await run(() => { const { controls, cave } = window.demo.state, f = controls.feet; return controls.mode === 'walk' && cave.space.standable(f.x, f.y, f.z) }), true)
    })
    await check('flying from the ride keeps room round the camera', async () => {
      const room = await run(() => { const { controls: c, cave } = window.demo.state; c.setMode('fly'); c.held.add('ahead'); for (let i = 0; i < 400; i++) c.update(0.05); c.held.clear(); return cave.space.room(c.at.x, c.at.y, c.at.z) })
      assert.ok(room > 0.3, `room was ${room}`)
    })
    await check('every mood draws', async () => { await run(() => { for (const m of ['crystal', 'deepgreen', 'lantern']) window.demo.view({ u: 0.4, mood: m }) }) })
    await check('the loop stops when the page is hidden and starts again', async () => {
      const states = await run(() => { const { loop } = window.demo.state, out = [loop.running], set = (v) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); out.push(loop.running) }; set(true); set(false); return out })
      assert.deepEqual(states, [true, false, true])
    })
    await check('dispose frees every geometry, texture and program', async () => {
      const left = await run(() => { const { state, renderer } = window.demo; state.loop.stop(); state.controls.dispose(); state.cave.dispose(); state.cave.dispose(); return { ...renderer.info.memory, programs: renderer.info.programs.length } })
      assert.deepEqual(left, { geometries: 0, textures: 0, programs: 0 })
    })
    assert.deepEqual(errors, [])
  })
  await withPage({ query: { tier: 'phone', calm: '1' }, width: 320, height: 240 }, async (page) => {
    await check('reduced motion is followed', async () => { assert.equal(await page.evaluate(() => window.demo.state.cave.reducedMotion), true) })
  })
  return passed
}
