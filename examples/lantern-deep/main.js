import * as THREE from 'three'
import { CaveControls, MOODS, TIERS, createCave, pickTier, randomPlan, startLoop } from 'cave-world'
import { SECONDS, filmFrame } from './film.js'

const $ = (id) => document.getElementById(id), query = new URLSearchParams(location.search), film = query.has('film')
const tier = Object.hasOwn(TIERS, query.get('tier') ?? '') ? query.get('tier') : film ? 'desktop' : pickTier()
const HINTS = {
  ride: matchMedia('(pointer: coarse)').matches ? 'Sit back and look around.' : 'Sit back, or press a key to get out and walk. Drag to look around.',
  walk: matchMedia('(pointer: coarse)').matches ? 'Left thumb walks. Right thumb looks.' : 'W A S D to walk, Shift to hurry, drag to look.',
  fly: matchMedia('(pointer: coarse)').matches ? 'Left thumb flies where you look. Right thumb looks.' : 'W A S D to fly where you look, E up, Q down.',
}
const state = { cave: null, controls: null, loop: null, job: null, mood: 'lantern', shown: 0 }
document.body.classList.toggle('film', film)

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: film })
renderer.setPixelRatio(Math.min(devicePixelRatio, TIERS[tier].pixelRatio))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.35
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 220)
function resize() {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.fov = camera.aspect < 0.8 ? 76 : 62 // a tall phone screen needs a wider view
  camera.updateProjectionMatrix()
}

function progress(fraction, step) {
  $('step').textContent = step[0].toUpperCase() + step.slice(1)
  $('shaft').setAttribute('aria-valuenow', Math.round(fraction * 100))
  $('shaft').firstElementChild.style.transform = `scaleY(${fraction})`
}

async function open(plan) {
  state.job?.abort()
  const job = state.job = new AbortController()
  $('cover').classList.remove('open'); $('problem').hidden = true
  progress(0, 'reading the plan')
  try {
    const cave = await createCave(plan, { tier, worker: !film, onProgress: progress, signal: job.signal })
    state.loop?.stop(); state.controls?.dispose(); state.cave?.dispose()
    state.cave = cave
    scene.add(cave)
    $('title').textContent = cave.plan.name
    if (film) return
    if (state.mood !== cave.mood) cave.setMood(state.mood)
    state.controls = new CaveControls(cave, camera, $('view'), { mode: 'ride', onMode: showMode })
    state.loop = startLoop({ renderer, cave, resize, frame })
    $('panel').hidden = $('menu').hidden = false; $('cover').classList.add('open')
    $('view').focus({ preventScroll: true })
  } catch (error) {
    if (job.signal.aborted) return
    $('step').textContent = 'The cave could not be built'
    $('problem').textContent = error.message; $('problem').hidden = false
    if (state.cave) setTimeout(() => { $('cover').classList.add('open') }, 6000)
  }
}

function showMode(mode) {
  document.querySelector(`input[name=mode][value=${mode}]`).checked = true
  $('hint').textContent = HINTS[mode]; $('hint').classList.remove('gone'); state.shown = 0
}

function frame(dt, clock) {
  const { cave, controls } = state
  controls.update(dt)
  if (cave.mood !== state.mood || state.fade > 0) { cave.setMood(state.mood, 1 - Math.exp(-dt * 2.2)); state.fade = Math.max(0, (state.fade ?? 0) - dt) }
  // A small lamp of your own when you walk, so no corner is fully black.
  cave.setTorch(controls.mode === 'walk' ? camera.position : null, 1.6)
  const { at, x, y } = controls.stick
  $('stick').hidden = !at
  if (at) { $('stick').style.left = `${at[0]}px`; $('stick').style.top = `${at[1]}px`; $('stick').firstElementChild.style.transform = `translate(${x * 40}px, ${y * 40}px)` }
  if ((state.shown += dt) > 7) $('hint').classList.add('gone')
  renderer.render(scene, camera)
}

const fold = (open) => { $('menu').setAttribute('aria-expanded', String(open)) }
$('menu').addEventListener('click', () => { fold($('menu').getAttribute('aria-expanded') !== 'true') })
$('view').addEventListener('pointerdown', () => { fold(false) })
$('panel').addEventListener('change', (e) => {
  if (e.target.name === 'mode') { state.controls?.setMode(e.target.value); $('view').focus({ preventScroll: true }) }
  if (e.target.name === 'mood') { state.mood = e.target.value; state.fade = 3 }
})
$('panel').addEventListener('submit', (e) => {
  e.preventDefault()
  const seed = $('seed').value.trim()
  if (seed) open({ ...randomPlan({ seed, size: 'medium', mood: state.mood }), name: seed })
})
$('view').addEventListener('contextmenu', (e) => { e.preventDefault() })
addEventListener('resize', resize)

resize()
if (Object.hasOwn(MOODS, query.get('mood') ?? '')) { state.mood = query.get('mood'); document.querySelector(`input[name=mood][value=${state.mood}]`).checked = true }
const plan = query.get('seed') ? { ...randomPlan({ seed: query.get('seed').slice(0, 40) }), name: query.get('seed').slice(0, 40) } : await (await fetch('plan.json')).json()
await open(plan)

// Used by the film, still and measuring scripts.
window.demo = {
  ready: Boolean(state.cave), seconds: SECONDS, state, camera, renderer,
  draw(t) { filmFrame({ t, cave: state.cave, camera, renderer }); renderer.render(scene, camera) },
  view({ u, at, look, mood, time = 5 }) {
    if (mood) state.cave.setMood(mood)
    state.cave.update(time)
    if (at) { camera.position.set(...at); camera.lookAt(...look) } else state.cave.ride(camera, u ?? 0)
    renderer.render(scene, camera)
  },
}
