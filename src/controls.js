// Walk, fly and ride with keyboard, mouse or touch. Every move goes through the cave's own collision, so the camera stays inside.
import { BODY } from './space.js'
import { clamp } from './random.js'

const KEYS = { KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyE: 'up', Space: 'up', KeyQ: 'down', KeyC: 'down', ShiftLeft: 'fast', ShiftRight: 'fast' }
export const SPEED = Object.freeze({ walk: 2.6, fly: 5.5, ride: 3.2, fast: 1.9 })

export class CaveControls {
  /** `element` receives the pointer and keys. Give it tabindex="0" so the keyboard can reach it. */
  constructor(cave, camera, element, { mode = 'ride', onMode = () => {} } = {}) {
    Object.assign(this, { cave, camera, element, onMode, yaw: 0, pitch: 0, u: 0, held: new Set(), drags: new Map(), stick: { x: 0, y: 0 }, bob: 0, velocity: { x: 0, y: 0, z: 0 }, paused: false })
    const { start } = cave.data
    this.feet = { x: start.x, y: start.y, z: start.z }
    this.eye = start.y + BODY.eye
    this.yaw = Math.atan2(-(start.toward[0] - start.x), -(start.toward[2] - start.z))
    this.listeners = []
    const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); this.listeners.push(() => target.removeEventListener(type, fn, options)) }
    on(element, 'keydown', (e) => { const k = KEYS[e.code]; if (!k || e.ctrlKey || e.metaKey || e.altKey) return; this.held.add(k); if (this.mode === 'ride' && k !== 'fast') this.setMode('walk'); e.preventDefault() })
    on(element, 'keyup', (e) => { this.held.delete(KEYS[e.code]) })
    on(element, 'blur', () => { this.held.clear() })
    on(element, 'pointerdown', (e) => {
      const box = element.getBoundingClientRect(), move = e.pointerType === 'touch' && this.mode !== 'ride' && e.clientX - box.left < box.width * 0.42 && ![...this.drags.values()].some((d) => d.move)
      this.drags.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, move })
      element.setPointerCapture?.(e.pointerId); element.focus?.({ preventScroll: true })
    })
    on(element, 'pointermove', (e) => {
      const d = this.drags.get(e.pointerId)
      if (!d) return
      if (d.move) { const dx = (e.clientX - d.x0) / 56, dy = (e.clientY - d.y0) / 56, l = Math.max(1, Math.hypot(dx, dy)); this.stick = { x: dx / l, y: dy / l, at: [d.x0, d.y0] } } else this.look(e.clientX - d.x, e.clientY - d.y)
      d.x = e.clientX; d.y = e.clientY
    })
    const lift = (e) => { if (this.drags.get(e.pointerId)?.move) this.stick = { x: 0, y: 0 }; this.drags.delete(e.pointerId) }
    on(element, 'pointerup', lift); on(element, 'pointercancel', lift); on(element, 'lostpointercapture', lift)
    this.setMode(mode)
  }

  look(dx, dy) { const s = 0.0042; if (this.mode === 'ride') { this.glance.yaw = clamp(this.glance.yaw + dx * s, -1.4, 1.4); this.glance.pitch = clamp(this.glance.pitch + dy * s, -0.8, 0.8) } else { this.yaw += dx * s; this.pitch = clamp(this.pitch + dy * s, -1.45, 1.45) } }

  setMode(mode) {
    if (!['walk', 'fly', 'ride'].includes(mode)) throw new Error('mode must be walk, fly or ride')
    if (mode === this.mode) return
    const from = this.mode, p = this.camera.position
    if (from) { const e = this.camera.matrixWorld.elements; this.camera.updateMatrixWorld(); this.yaw = Math.atan2(e[8], e[10]); this.pitch = Math.asin(clamp(-e[9], -1, 1)) }
    this.mode = mode
    this.glance = { yaw: 0, pitch: 0 }
    this.velocity = { x: 0, y: 0, z: 0 }
    if (mode === 'walk' && from) this.feet = this.landingNear(p)
    if (mode === 'walk') this.eye = from ? p.y : this.feet.y + BODY.eye
    if (mode === 'fly') { const start = from ? p : { x: this.feet.x, y: this.feet.y + BODY.eye, z: this.feet.z }; this.at = this.cave.space.pushInside(start, 0.6) ?? this.cave.space.rescue(start) }
    if (mode === 'ride' && from) this.u = this.nearestOnRail(p)
    this.onMode(mode)
  }

  /** Where to stand when coming down from the air: right below if possible, otherwise the closest point of the trail. */
  landingNear(p) {
    const { space, rail } = this.cave, y = space.floorHeight(p.x, p.z)
    if (y !== null && y < p.y) return { x: p.x, y, z: p.z }
    let best = { ...this.cave.data.start }, d = Infinity
    for (const q of rail.points) { const e = Math.hypot(q[0] - p.x, q[2] - p.z); if (e < d) { const h = space.floorHeight(q[0], q[2]); if (h !== null) { d = e; best = { x: q[0], y: h, z: q[2] } } } }
    return best
  }
  nearestOnRail(p) { const { points } = this.cave.rail; let best = 0, d = Infinity; points.forEach((q, i) => { const e = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z); if (e < d) { d = e; best = i } }); return best / Math.max(1, points.length - 1) }

  update(dt) {
    if (this.paused) return
    const h = this.held, fast = h.has('fast') ? SPEED.fast : 1, { space, rail } = this.cave
    if (this.mode === 'ride') {
      this.u = this.u >= 1 ? 1 : Math.min(1, this.u + (SPEED.ride * fast * dt) / rail.length)
      this.cave.ride(this.camera, this.u)
      if (!this.drags.size) { const k = Math.exp(-dt * 1.2); this.glance.yaw *= k; this.glance.pitch *= k }
      this.camera.rotateY(this.glance.yaw); this.camera.rotateX(this.glance.pitch)
      return
    }
    let side = Number(h.has('right')) - Number(h.has('left')) + this.stick.x, ahead = Number(h.has('ahead')) - Number(h.has('back')) - this.stick.y, up = Number(h.has('up')) - Number(h.has('down'))
    const l = Math.max(1, Math.hypot(side, ahead)), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), tilt = this.mode === 'fly' ? this.pitch : 0, speed = SPEED[this.mode] * fast
    side /= l; ahead /= l
    const want = { x: (cos * side - sin * ahead * Math.cos(tilt)) * speed, y: (Math.sin(tilt) * ahead + up) * speed, z: (-sin * side - cos * ahead * Math.cos(tilt)) * speed }, ease = 1 - Math.exp(-dt * (this.mode === 'fly' ? 4 : 11)), v = this.velocity
    for (const k of ['x', 'y', 'z']) v[k] += (want[k] - v[k]) * ease
    if (this.mode === 'walk') {
      const from = this.feet
      this.feet = space.walk(from, v.x * dt, v.z * dt)
      const went = Math.hypot(this.feet.x - from.x, this.feet.z - from.z)
      this.bob += went
      const sway = this.cave.reducedMotion ? 0 : Math.sin(this.bob * 4.4) * 0.028 * Math.min(1, went / Math.max(dt, 1e-3) / 2)
      this.eye += (this.feet.y + BODY.eye - this.eye) * (1 - Math.exp(-dt * 10))
      this.camera.position.set(this.feet.x, this.eye + sway, this.feet.z)
    } else {
      this.at = space.fly(this.at, v.x * dt, v.y * dt, v.z * dt)
      this.camera.position.set(this.at.x, this.at.y, this.at.z)
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
  }

  dispose() { for (const off of this.listeners) off(); this.listeners.length = 0; this.drags.clear(); this.held.clear() }
}
