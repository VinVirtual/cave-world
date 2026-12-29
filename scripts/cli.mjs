import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { buildCave } from '../src/build.js'
import { randomPlan } from '../src/plan.js'
import { TIERS } from '../src/tiers.js'
import { ROOT, findBrowser, findFfmpeg, findPlaywright, findThree } from './env.mjs'
import { createProject, readPlan } from './project.mjs'
import { startServer } from './server.mjs'

const HELP = `cave-world <command>

  check                     what is installed and how to fix what is not
  new <dir>                 copy a ready page into a new folder        [--seed word --size small|medium|large --mood lantern|crystal|deepgreen | --plan file.json]
  plan <seed>               print a plan drawn from a seed             [--size --mood --out file.json]
  validate <plan.json>      check a plan, build it, and print what it costs [--tier desktop|phone]
  serve [dir]               serve a folder on 127.0.0.1                [--port 41234]
  still --out picture.png   draw one picture of the page               [--dir folder --u 0.2 --mood name --time 5 --width 1600 --height 900 --tier]
  film --out film.mp4       draw the page's film                       [--dir folder --fps 24 --width 1280 --height 720]
  measure                   draw calls, triangles and memory in a real browser [--dir folder --out report.json --gpu]
  smoke                     browser checks (needs Chrome)
  test                      unit tests`

const { values: flags, positionals: [command = 'help', ...rest] } = (() => {
  try { return parseArgs({ allowPositionals: true, options: Object.fromEntries([...['seed', 'size', 'mood', 'plan', 'out', 'tier', 'port', 'dir', 'u', 'time', 'width', 'height', 'fps'].map((k) => [k, { type: 'string' }]), ['gpu', { type: 'boolean' }]]) }) } catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(2) }
})()
const number = (name, fallback, low, high) => { if (flags[name] === undefined) return fallback; const v = Number(flags[name]); if (!Number.isFinite(v) || v < low || v > high) throw new Error(`--${name} must be a number from ${low} to ${high}`); return v }
const place = () => (flags.dir ? { root: resolve(flags.dir), path: '/' } : {})
const needOut = () => { if (!flags.out) throw new Error('Say where to write it with --out'); return resolve(flags.out) }

const commands = {
  help() { console.log(HELP) },
  check() {
    let ok = true
    const line = (name, find, needed) => { try { console.log(`ok       ${name}: ${find()}`) } catch (e) { if (needed) ok = false; console.log(`${needed ? 'MISSING ' : 'optional'} ${name}: ${e.message}`) } }
    line('Node.js', () => { if (Number(process.versions.node.split('.')[0]) < 20) throw new Error(`found ${process.version}, install 20 or newer from https://nodejs.org`); return process.version }, true)
    line('three.js', () => findThree().replace(ROOT, '.'), true)
    line('playwright-core (stills, film, measure, smoke)', () => { findPlaywright(); return 'found' })
    line('Chrome or Chromium (stills, film, measure, smoke)', () => findBrowser())
    line('ffmpeg (film only)', () => { const f = findFfmpeg(); execFileSync(f, ['-version'], { stdio: 'ignore' }); return 'found' })
    if (!ok) process.exitCode = 1
  },
  new() { if (!rest[0]) throw new Error('Name a new folder: cave-world new my-cave'); console.log(`Made ${createProject(rest[0], flags)}\nServe it: cave-world serve ${rest[0]}`) },
  plan() {
    if (!rest[0]) throw new Error('Give a seed: cave-world plan amber')
    const text = `${JSON.stringify(randomPlan({ seed: rest[0], size: flags.size, mood: flags.mood }), null, 2)}\n`
    if (flags.out) { writeFileSync(resolve(flags.out), text, { flag: 'wx' }); console.log(`Wrote ${resolve(flags.out)}`) } else process.stdout.write(text)
  },
  async validate() {
    if (!rest[0]) throw new Error('Name a plan file: cave-world validate plan.json')
    const plan = readPlan(resolve(rest[0]))
    for (const tier of flags.tier ? [flags.tier] : Object.keys(TIERS)) {
      const t = performance.now(), { stats, rail } = await buildCave(plan, { tier }), all = stats.rockTriangles + stats.propTriangles
      console.log(`${tier}: ${all.toLocaleString('en')} triangles (budget ${(TIERS[tier].rockTriangles + TIERS[tier].propTriangles).toLocaleString('en')}), ${stats.items} items, ${stats.lights} lights, ride of ${Math.round(rail.length * 0.5)} m, built in ${((performance.now() - t) / 1000).toFixed(1)} s`)
    }
    console.log(`The plan is good. Route: ${plan.route.join(' > ')}`)
  },
  async serve() { const s = await startServer(resolve(rest[0] ?? ROOT), flags.port ? { port: number('port', 0, 1024, 65535) } : {}); console.log(`${s.url}${rest[0] ? '/' : '/examples/lantern-deep/'}\nCtrl+C stops it.`) },
  async still() { const { saveStill } = await import('./film.mjs'); console.log(await saveStill({ out: needOut(), ...place(), width: number('width', 1600, 64, 4096), height: number('height', 900, 64, 4096), query: flags.tier ? { tier: flags.tier } : {}, view: { u: number('u', 0.2, 0, 1), time: number('time', 5, 0, 1e5), ...(flags.mood ? { mood: flags.mood } : {}) } })) },
  async film() { const { saveFilm } = await import('./film.mjs'); const r = await saveFilm({ out: needOut(), ...place(), fps: number('fps', 24, 1, 60), width: number('width', 1280, 64, 3840), height: number('height', 720, 64, 2160), log: (m) => console.log(m) }); console.log(`${r.out}: ${r.frames} frames`) },
  async measure() { const m = await import('./measure.mjs'); const rows = await m.measure({ ...place(), software: !flags.gpu, log: (t) => console.error(t) }); console.log(m.toTable(rows)); console.log(`Drawn by: ${rows[0].renderer}. Middle frame: ${rows.map((r) => `${r.view} ${r.medianMs} ms`).join(', ')}`); if (flags.out) m.saveReport(rows, resolve(flags.out)) },
  async smoke() { const { smoke } = await import('./smoke.mjs'); console.log(`${await smoke({ log: (m) => console.log(m) })} browser checks passed`) },
  test() { const files = readdirSync(join(ROOT, 'tests')).filter((f) => f.endsWith('.test.mjs')).map((f) => join(ROOT, 'tests', f)); process.exitCode = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' }).status ?? 1 },
}
try { if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command "${command}"\n\n${HELP}`); await commands[command]() } catch (e) { console.error(e.message); process.exitCode = 1 }
