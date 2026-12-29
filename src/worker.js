// Builds a cave off the main thread. Used by createCave(plan, { worker: true }).
import { buildCave, transferables } from './build.js'

self.onmessage = async ({ data }) => {
  try {
    const result = await buildCave(data.plan, { tier: data.tier, onProgress: (progress, step) => self.postMessage({ progress, step }) })
    self.postMessage({ result }, transferables(result))
  } catch (error) { self.postMessage({ error: String(error?.message ?? error), problems: error?.problems }) }
}
