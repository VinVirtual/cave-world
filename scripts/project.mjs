// `new`: copies the module, three.js and the example page into a folder that can be served as it is.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomPlan, validatePlan } from '../src/plan.js'
import { ROOT, findThree } from './env.mjs'

export function readPlan(file) {
  let text, plan
  try { text = readFileSync(file, 'utf8') } catch { throw new Error(`Cannot read ${file}`) }
  try { plan = JSON.parse(text) } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`) }
  return validatePlan(plan)
}

export function createProject(dir, { seed, size, mood, plan } = {}) {
  const out = resolve(dir)
  if (existsSync(out) && readdirSync(out).length) throw new Error(`${out} is not empty. Choose a new folder`)
  const chosen = plan ? JSON.parse(readFileSync(plan, 'utf8')) : seed !== undefined ? randomPlan({ seed, size, mood }) : JSON.parse(readFileSync(join(ROOT, 'examples/lantern-deep/plan.json'), 'utf8'))
  validatePlan(chosen)
  const three = findThree()
  mkdirSync(join(out, 'vendor/three'), { recursive: true })
  cpSync(join(ROOT, 'src'), join(out, 'vendor/cave-world'), { recursive: true })
  for (const f of ['three.module.js', 'three.core.js']) if (existsSync(join(three, 'build', f))) cpSync(join(three, 'build', f), join(out, 'vendor/three', f))
  cpSync(join(three, 'LICENSE'), join(out, 'vendor/three/LICENSE'))
  cpSync(join(ROOT, 'LICENSE'), join(out, 'vendor/cave-world/LICENSE'))
  for (const f of ['main.js', 'film.js', 'style.css']) cpSync(join(ROOT, 'examples/lantern-deep', f), join(out, f))
  const page = readFileSync(join(ROOT, 'examples/lantern-deep/index.html'), 'utf8').replace('../../node_modules/three/build/three.module.js', './vendor/three/three.module.js').replace('../../src/index.js', './vendor/cave-world/index.js')
  writeFileSync(join(out, 'index.html'), page)
  writeFileSync(join(out, 'plan.json'), `${JSON.stringify(chosen, null, 2)}\n`)
  return out
}
