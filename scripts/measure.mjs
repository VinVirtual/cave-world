// Opens the example in a real browser at desktop and phone sizes, walks the rail, and reports what each view costs.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { TIERS } from '../src/tiers.js'
import { withPage } from './page.mjs'

export const VIEWS = [
  { name: 'desktop', tier: 'desktop', width: 1280, height: 720, scale: 1 },
  { name: 'phone', tier: 'phone', width: 390, height: 844, scale: 1.5, phone: true },
]

export async function measure({ views = VIEWS, stops = 24, software = true, root, path, log = () => {} } = {}) {
  const out = []
  for (const view of views) {
    log(`measuring ${view.name}`)
    out.push(await withPage({ query: { film: '1', tier: view.tier }, ...view, software, root, path }, async (page, errors) => {
      const result = await page.evaluate((count) => {
        const { demo } = window, gl = demo.renderer.getContext(), rows = []
        demo.renderer.info.autoReset = false
        demo.view({ u: 0 })
        for (let i = 0; i < count; i++) {
          demo.renderer.info.reset()
          const t = performance.now()
          demo.view({ u: i / (count - 1) }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
          rows.push({ ms: performance.now() - t, calls: demo.renderer.info.render.calls, triangles: demo.renderer.info.render.triangles })
        }
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        const cave = demo.state.cave; let bytes = 0; const seen = new Set()
        cave.traverse((o) => { if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); for (const a of [...Object.values(o.geometry.attributes), o.geometry.index]) if (a) bytes += a.array.byteLength } })
        return { rows, stats: cave.stats(), bytes, renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown', width: gl.drawingBufferWidth, height: gl.drawingBufferHeight }
      }, stops)
      const sorted = (key) => result.rows.map((r) => r[key]).sort((a, b) => a - b), middle = (l) => l[Math.floor(l.length / 2)]
      return {
        view: view.name, pixels: `${result.width}x${result.height}`, renderer: result.renderer, stops, calls: middle(sorted('calls')), maxCalls: sorted('calls').at(-1), callBudget: TIERS[view.tier].calls,
        triangles: middle(sorted('triangles')), maxTriangles: sorted('triangles').at(-1), medianMs: Math.round(middle(sorted('ms'))), caveTriangles: result.stats.rockTriangles + result.stats.propTriangles, triangleBudget: TIERS[view.tier].rockTriangles + TIERS[view.tier].propTriangles, geometryMB: Number((result.bytes / 1e6).toFixed(1)), voxel: result.stats.voxel, errors,
      }
    }))
  }
  return out
}

export function toTable(rows) {
  const n = (v) => Number(v).toLocaleString('en')
  return ['| | Picture | Triangles in the cave / budget | Draw calls, middle view | Draw calls, worst view / budget | Triangles drawn, middle / worst view | Geometry |', '|---|---|---|---|---|---|---|', ...rows.map((r) => `| ${r.view} | ${r.pixels} | ${n(r.caveTriangles)} / ${n(r.triangleBudget)} | ${r.calls} | ${r.maxCalls} / ${r.callBudget} | ${n(r.triangles)} / ${n(r.maxTriangles)} | ${r.geometryMB} MB |`)].join('\n')
}
export function saveReport(rows, file) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`) }
