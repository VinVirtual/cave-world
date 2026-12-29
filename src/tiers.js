// Budgets for each kind of device. Triangles and cells are enforced while building. `calls` is a target for one view of the
// example, which `cave-world measure` compares with what a real browser drew.
export const TIERS = Object.freeze({
  desktop: Object.freeze({ voxel: 0.36, cells: 16_000_000, rockTriangles: 330_000, propTriangles: 190_000, detail: 1, chunk: 26, volume: 1.3, haze: 10, motes: 1100, pixelRatio: 2, texture: 512, mirror: 0.5, calls: 90 }),
  phone: Object.freeze({ voxel: 0.58, cells: 5_000_000, rockTriangles: 120_000, propTriangles: 70_000, detail: 0.55, chunk: 34, volume: 2, haze: 5, motes: 320, pixelRatio: 1.5, texture: 256, mirror: 0, calls: 60 }),
})

/** A first guess from what the browser says about itself. Pass `tier` yourself if you know better. */
export function pickTier(env = globalThis) {
  const nav = env.navigator ?? {}, touch = (nav.maxTouchPoints ?? 0) > 0, narrow = Math.min(env.screen?.width ?? 1920, env.screen?.height ?? 1080) < 820
  return (touch && narrow) || (nav.deviceMemory ?? 8) <= 3 || (nav.hardwareConcurrency ?? 8) <= 3 ? 'phone' : 'desktop'
}
