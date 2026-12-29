// A polite frame loop: it stops when the tab is hidden or the canvas is off screen, follows the reduced-motion setting,
// and lowers the picture's resolution when frames are slow.

/** Decides when to change resolution. Kept apart from the page so it can be tested. */
export function createGovernor({ max, min = 0.6, target = 1 / 45, window = 40 } = {}) {
  let ratio = max, sum = 0, count = 0, calm = 0
  return {
    get ratio() { return ratio },
    /** Feed it the seconds each frame took. Returns the new ratio when it changes, otherwise null. */
    frame(seconds) {
      if (!(seconds > 0) || seconds > 0.5) return null // a pause, not a slow frame
      sum += seconds; count++
      if (count < window) return null
      const mean = sum / count, before = ratio
      sum = count = 0
      if (mean > target * 1.12) { ratio = Math.max(min, ratio * Math.max(0.75, Math.sqrt(target / mean))); calm = 0 }
      else if (mean < target * 0.85 && ++calm >= 6) { ratio = Math.min(max, ratio * 1.1); calm = 0 }
      return Math.abs(ratio - before) > 0.02 ? ratio : null
    },
  }
}

export function startLoop({ renderer, cave, frame, resize = () => {}, adaptive = true, env = globalThis }) {
  const { document: page } = env, canvas = renderer.domElement, max = Math.min(env.devicePixelRatio ?? 1, cave.limits.pixelRatio), governor = createGovernor({ max })
  const quiet = env.matchMedia?.('(prefers-reduced-motion: reduce)'), calm = () => { cave.setReducedMotion(quiet?.matches ?? false) }
  let id = null, last = null, clock = 0, shown = true, stopped = false
  const apply = (ratio) => { renderer.setPixelRatio(ratio); resize() }
  const tick = (now) => {
    id = env.requestAnimationFrame(tick)
    const passed = last === null ? 1 / 60 : (now - last) / 1000
    last = now
    const dt = Math.min(0.1, passed)
    clock += dt
    if (adaptive) { const next = governor.frame(passed); if (next !== null) apply(next) }
    cave.update(clock)
    frame(dt, clock)
  }
  const refresh = () => {
    const run = !stopped && shown && !page?.hidden
    if (run && id === null) { last = null; id = env.requestAnimationFrame(tick) }
    if (!run && id !== null) { env.cancelAnimationFrame(id); id = null }
  }
  const watcher = env.IntersectionObserver ? new env.IntersectionObserver((entries) => { shown = entries.at(-1).isIntersecting; refresh() }) : null
  watcher?.observe(canvas)
  page?.addEventListener('visibilitychange', refresh)
  quiet?.addEventListener?.('change', calm)
  calm(); apply(max); refresh()
  return {
    get running() { return id !== null },
    get ratio() { return governor.ratio },
    stop() { stopped = true; refresh(); watcher?.disconnect(); page?.removeEventListener('visibilitychange', refresh); quiet?.removeEventListener?.('change', calm) },
  }
}
