// The demo film: a few stretches of the rail, joined by short dips to black. A pure function of time.
export const SHOTS = [
  { seconds: 8.5, from: 0.085, to: 0.235 },
  { seconds: 5.5, from: 0.385, to: 0.50 },
  { seconds: 5.5, from: 0.63, to: 0.74 },
  { seconds: 4.5, from: 0.86, to: 0.95 },
  { seconds: 6.5, from: 0.165, to: 0.205, moods: ['lantern', 'crystal', 'deepgreen'] },
]
export const SECONDS = SHOTS.reduce((sum, s) => sum + s.seconds, 0)
const DIP = 0.35, smooth = (v) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t) }

export function filmFrame({ t, cave, camera, renderer }) {
  let start = 0, shot = SHOTS[0]
  for (const s of SHOTS) { shot = s; if (t < start + s.seconds) break; start += s.seconds }
  const local = Math.min(shot.seconds, t - start), f = local / shot.seconds, moods = shot.moods ?? ['lantern']
  renderer.toneMappingExposure = 1.35 * smooth(local / DIP) * smooth((shot.seconds - local) / DIP)
  // Hold each mood, then slide to the next one.
  cave.setMood(moods[0])
  for (let i = 1; i < moods.length; i++) { const k = smooth((f * moods.length - i + 0.25) / 0.5); if (k > 0) cave.setMood(moods[i], k) }
  cave.update(t + 3)
  cave.ride(camera, shot.from + (shot.to - shot.from) * f)
}
