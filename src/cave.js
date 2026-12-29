// The cave as a three.js object: a Group you add to your scene, made from the plain data of build.js.
import * as THREE from 'three'
import { MOODS } from './moods.js'
import { TIERS, pickTier } from './tiers.js'
import { buildCave } from './build.js'
import { createSpace } from './space.js'
import { createRail } from './rail.js'
import { stoneTexels } from './texture.js'
import { createRandom } from './random.js'
import * as GLSL from './shaders.js'

const COLORS = { uWarm: ['warm', 'warmGain'], uCrystalA: ['crystalA', 'crystalGain'], uCrystalB: ['crystalB', 'crystalGain'], uFungi: ['fungi', 'fungiGain'], uSky: ['sky', 'skyGain'], uFog: ['fog'], uAmbient: ['ambient'], uRockA: ['rockA'], uRockB: ['rockB'], uCap: ['cap'], uMote: ['motes'] }
const NUMBERS = { uDensity: 'fogDensity', uGlow: 'glow', uMoss: 'moss', uCrystalGain: 'crystalGain' }
const AXIS = new THREE.Vector3()

export class Cave extends THREE.Group {
  /** @param data the result of buildCave() */
  constructor(data) {
    super()
    this.name = 'cave'
    this.data = data
    this.plan = data.plan
    this.tier = data.tier
    this.limits = TIERS[data.tier]
    this.disposed = false
    this.reducedMotion = false
    this.owned = []
    this.rail = createRail(data.rail)
    this.space = createSpace({ ...data, rail: { points: data.rail } })
    this.rail = createRail(data.rail, data.sights, this.space)
    this.uniforms = this.makeUniforms()
    this.makeMeshes()
    this.makeWater()
    this.makePoints()
    this.makeBeams()
    this.setMood(data.plan.mood)
  }

  own(thing) { this.owned.push(thing); return thing }

  makeUniforms() {
    const { volume } = this.data, size = this.limits.texture
    const air = this.own(new THREE.Data3DTexture(volume.texels, ...volume.size))
    Object.assign(air, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true })
    const stone = this.own(new THREE.DataTexture(stoneTexels(size), size, size, THREE.RGBAFormat))
    Object.assign(stone, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: this.tier === 'phone' ? 2 : 4, needsUpdate: true })
    const u = { uVolume: { value: air }, uDetail: { value: stone }, uVolMin: { value: new THREE.Vector3(...volume.min) }, uVolSpan: { value: new THREE.Vector3(...volume.span) }, uTime: { value: 0 }, uCalm: { value: 1 }, uTorch: { value: new THREE.Vector4(0, 0, 0, 0) }, uTorchColor: { value: new THREE.Color(1, 0.72, 0.42) }, uScale: { value: 400 }, uBox: { value: new THREE.Vector3(22, 14, 22) } }
    for (const name of Object.keys(COLORS)) u[name] = { value: new THREE.Vector3() }
    for (const name of Object.keys(NUMBERS)) u[name] = { value: 0 }
    return u
  }

  makeMaterial(vertexShader, fragmentShader, options = {}, uniforms = {}) {
    const { defines = {}, ...rest } = options
    return this.own(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...this.uniforms, ...uniforms }, defines: { HAZE_STEPS: this.limits.haze, ...defines }, ...rest }))
  }

  makeGeometry(part) {
    const g = this.own(new THREE.BufferGeometry()), set = (name, array, width, normalized = false) => { if (array) g.setAttribute(name, new THREE.BufferAttribute(array, width, normalized)) }
    set('position', part.positions, 3); set('normal', part.normals, 3); set('aAmounts', part.amounts, 4, true); set('aWarmDir', part.warm, 4, true); set('aGlowDir', part.glow, 4, true); set('aTint', part.tints, 4); set('aEmit', part.emits, 4)
    g.setIndex(new THREE.BufferAttribute(part.indices, 1))
    g.computeBoundingSphere()
    return g
  }

  addMeshes(name, parts, material, order = 0) {
    const group = new THREE.Group()
    group.name = name
    for (const part of parts) { const mesh = new THREE.Mesh(this.makeGeometry(part), material); mesh.renderOrder = order; mesh.matrixAutoUpdate = false; group.add(mesh) }
    this.add(group)
    return group
  }

  makeMeshes() {
    const { data } = this
    this.rock = this.addMeshes('rock', data.rock, this.makeMaterial(GLSL.SURFACE_VERTEX, GLSL.ROCK_FRAGMENT))
    this.props = this.addMeshes('props', data.props, this.makeMaterial(GLSL.SURFACE_VERTEX, GLSL.PROP_FRAGMENT, { defines: { PROP: 1 }, side: THREE.DoubleSide }))
    this.crystals = this.addMeshes('crystals', data.crystals, this.makeMaterial(GLSL.CRYSTAL_VERTEX, GLSL.CRYSTAL_FRAGMENT))
    this.falls = this.addMeshes('waterfalls', data.falls, this.makeMaterial(GLSL.FALL_VERTEX, GLSL.FALL_FRAGMENT, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), 3)
  }

  makeWater() {
    this.water = new THREE.Group()
    this.water.name = 'water'
    this.mirror = this.limits.mirror > 0 && this.data.pools.length ? this.own(new Mirror(this)) : null
    for (const pool of this.data.pools) {
      const g = this.own(new THREE.BufferGeometry()), f = pool.fall
      g.setAttribute('position', new THREE.BufferAttribute(pool.surface.positions, 3)); g.setAttribute('aDepth', new THREE.BufferAttribute(pool.surface.depths, 1)); g.setIndex(new THREE.BufferAttribute(pool.surface.indices, 1)); g.computeBoundingSphere()
      const material = this.makeMaterial(GLSL.WATER_VERTEX, GLSL.WATER_FRAGMENT, { transparent: true }, { uMirror: { value: null }, uMirrorOn: { value: 0 }, uMirrorMatrix: { value: new THREE.Matrix4() }, uFall: { value: new THREE.Vector4(f?.x ?? 0, f?.z ?? 0, f?.width ?? 0, f ? 1 : 0) } })
      const mesh = new THREE.Mesh(g, material)
      mesh.renderOrder = 2; mesh.userData.level = pool.level
      if (this.mirror) mesh.onBeforeRender = (renderer, scene, camera) => this.mirror.draw(renderer, scene, camera, mesh)
      this.water.add(mesh)
    }
    this.add(this.water)
  }

  makePoints() {
    const { data, limits } = this, spots = [], random = createRandom(`points/${data.plan.seed}`), add = (at, kind, ...spot) => spots.push({ at, kind, spot })
    for (const h of data.halos) add(h.at, h.kind, h.size, random.next(), 0, 0)
    for (const f of data.falls) for (let i = 0; i < (this.tier === 'phone' ? 14 : 34); i++) add([f.fall.x - f.fall.out[0] * random.range(0, 1.4) + random.range(-1, 1) * f.fall.width * 0.5, f.level + random.range(0, 0.4), f.fall.z - f.fall.out[1] * random.range(0, 1.4) + random.range(-1, 1) * f.fall.width * 0.5], 3, random.range(1.6, 3.4), random.next(), random.range(0.05, 0.11), random.range(1.2, 3.6))
    for (let i = 0; i < limits.motes * data.plan.features.motes; i++) { const big = random.chance(0.06); add([random.range(0, 22), random.range(0, 14), random.range(0, 22)], 4, big ? random.range(0.05, 0.085) : random.range(0.014, 0.034), random.next(), 0, 0) }
    const g = this.own(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots.flatMap((s) => s.at)), 3)); g.setAttribute('aSpot', new THREE.BufferAttribute(new Float32Array(spots.flatMap((s) => s.spot)), 4)); g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(spots.map((s) => s.kind)), 1))
    this.points = new THREE.Points(g, this.makeMaterial(GLSL.POINT_VERTEX, GLSL.POINT_FRAGMENT, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.name = 'glow, mist and motes'
    this.points.onBeforeRender = (renderer) => { const target = renderer.getRenderTarget(); this.uniforms.uScale.value = (target ? target.height : renderer.domElement.height) * 0.5 }
    this.add(this.points)
  }

  makeBeams() {
    if (!this.data.skylights.length) return
    const beam = this.makeMaterial(GLSL.BEAM_VERTEX, GLSL.BEAM_FRAGMENT, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true })
    const sky = this.makeMaterial(GLSL.BEAM_VERTEX, 'uniform vec3 uSky; void main() { gl_FragColor = vec4(uSky * 3.5, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', { side: THREE.DoubleSide })
    for (const s of this.data.skylights) {
      const h = s.top - s.bottom, cone = new THREE.Mesh(this.own(new THREE.CylinderGeometry(s.radius * 0.9, s.radius * (0.95 + 0.035 * h), h, 40, 1, true)), beam), disc = new THREE.Mesh(this.own(new THREE.CircleGeometry(s.radius * 1.7, 32)), sky)
      cone.position.set(s.x, s.bottom + h / 2, s.z); cone.renderOrder = 4; disc.position.set(s.x, s.top, s.z); disc.rotation.x = Math.PI / 2
      this.add(cone, disc)
    }
  }

  /** Changes light, fog and colour. `amount` below 1 blends from the current mood, for slow changes. */
  setMood(name, amount = 1) {
    const mood = typeof name === 'string' && Object.hasOwn(MOODS, name) ? MOODS[name] : null
    if (!mood) throw new Error(`mood must be one of ${Object.keys(MOODS).join(', ')}`)
    for (const [key, [color, gain]] of Object.entries(COLORS)) this.uniforms[key].value.lerp(AXIS.fromArray(mood[color]).multiplyScalar(gain ? mood[gain] : 1), amount)
    for (const [key, source] of Object.entries(NUMBERS)) this.uniforms[key].value += (mood[source] - this.uniforms[key].value) * amount
    this.mood = name
    return this
  }

  /** The visitor's own lamp. Pass null to put it out. */
  setTorch(position, power = 3) { this.uniforms.uTorch.value.set(position?.x ?? 0, position?.y ?? 0, position?.z ?? 0, position ? power : 0); return this }

  /** For people who ask for less motion: flicker, drift and pulse stop; the waterfall runs very slowly. */
  setReducedMotion(on) { this.reducedMotion = Boolean(on); this.uniforms.uCalm.value = on ? 0 : 1; return this }

  /** Call once a frame with the time in seconds. */
  update(seconds) { if (Number.isFinite(seconds)) this.uniforms.uTime.value = this.reducedMotion ? seconds * 0.06 : seconds; return this }

  /** Puts a camera on the rail; `u` runs from 0 to 1. */
  ride(camera, u) { const { position, target } = this.rail.sample(u); camera.position.set(...position); camera.lookAt(...target); return camera }

  stats() { return { ...this.data.stats, tier: this.tier } }

  /** Frees everything this cave put on the graphics card, and takes it out of the scene. */
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.removeFromParent()
    for (const thing of this.owned) thing.dispose()
    this.owned.length = 0
    this.clear()
  }
}

/** Draws the cave upside down into a texture, for the nearest pool, and only when some of its water can be seen. */
class Mirror {
  constructor(cave) {
    this.cave = cave
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 })
    this.camera = new THREE.PerspectiveCamera()
    this.busy = false
    this.plane = new THREE.Plane(); this.clip = new THREE.Vector4(); this.q = new THREE.Vector4(); this.size = new THREE.Vector2()
  }

  draw(renderer, scene, camera, mesh) {
    if (this.busy) return
    const u = mesh.material.uniforms, eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld)
    u.uMirrorOn.value = 0
    if (!camera.isPerspectiveCamera || eye.y < mesh.userData.level + 0.05 || !this.wanted(eye, mesh)) return
    this.busy = true
    const level = mesh.userData.level, m = this.camera, before = renderer.getRenderTarget(), size = renderer.getDrawingBufferSize(this.size), scale = this.cave.limits.mirror, tone = renderer.toneMapping
    const w = Math.max(4, Math.round(size.x * scale)), h = Math.max(4, Math.round(size.y * scale))
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h)
    // A camera under the water looking up shows exactly what the surface reflects.
    const ahead = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld)
    m.position.set(eye.x, 2 * level - eye.y, eye.z); m.up.set(up.x, -up.y, up.z).negate(); m.lookAt(m.position.x + ahead.x, m.position.y - ahead.y, m.position.z + ahead.z)
    m.near = camera.near; m.far = camera.far; m.projectionMatrix.copy(camera.projectionMatrix); m.updateMatrixWorld()
    // Move the near plane to the water, so rock below the surface is left out.
    this.plane.set(AXIS.set(0, 1, 0), -level - 0.02).applyMatrix4(m.matrixWorldInverse)
    const p = m.projectionMatrix.elements, c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant)
    this.q.set((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); c.multiplyScalar(2 / c.dot(this.q))
    p[2] = c.x; p[6] = c.y; p[10] = c.z + 1; p[14] = c.w
    u.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse)
    const { water, points } = this.cave, seen = points.visible
    water.visible = false; points.visible = false; renderer.toneMapping = THREE.NoToneMapping
    const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, m)
    renderer.setRenderTarget(before); renderer.shadowMap.autoUpdate = auto; renderer.toneMapping = tone; water.visible = true; points.visible = seen
    u.uMirror.value = this.target.texture; u.uMirrorOn.value = 1
    this.busy = false
  }

  wanted(eye, mesh) {
    const { pools } = this.cave.data, far = (p) => Math.hypot(eye.x - p.x, eye.y - p.level, eye.z - p.z) - p.reach, pool = pools[this.cave.water.children.indexOf(mesh)]
    if (far(pool) > 40 || pools.some((p) => p !== pool && far(p) < far(pool))) return false
    return [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([a, b]) => this.cave.space.clearView([eye.x, eye.y, eye.z], [pool.x + a * pool.radius, pool.level + 0.3, pool.z + b * pool.radius]))
  }

  dispose() { this.target.dispose() }
}

/**
 * Builds a cave and returns it, ready to add to a scene.
 * options: tier ('desktop' | 'phone', guessed when missing), worker (true to build off the main thread), onProgress(fraction, step)
 */
export async function createCave(plan, { tier = pickTier(), worker = false, onProgress = () => {}, signal } = {}) {
  signal?.throwIfAborted()
  const data = worker && typeof Worker !== 'undefined' ? await buildInWorker(plan, { tier, onProgress, signal }) : await buildOnPage(plan, { tier, onProgress, signal })
  signal?.throwIfAborted()
  return new Cave(data)
}

async function buildOnPage(plan, { tier, onProgress, signal }) {
  let last = performance.now()
  return buildCave(plan, { tier, onProgress, pause: async () => {
    signal?.throwIfAborted()
    if (performance.now() - last < 24) return
    await new Promise((done) => { setTimeout(done, 0) })
    last = performance.now()
  } })
}

function buildInWorker(plan, { tier, onProgress, signal }) {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), end = (fn, value) => { signal?.removeEventListener('abort', stop); worker.terminate(); fn(value) }, stop = () => end(fail, signal.reason)
    signal?.addEventListener('abort', stop)
    worker.onmessage = ({ data }) => { if (data.progress !== undefined) onProgress(data.progress, data.step); else if (data.error) end(fail, Object.assign(new Error(data.error), { problems: data.problems })); else end(done, data.result) }
    worker.onerror = (e) => end(fail, new Error(`The cave worker could not start: ${e.message ?? 'unknown reason'}`))
    worker.postMessage({ plan: JSON.parse(JSON.stringify(plan)), tier })
  })
}
