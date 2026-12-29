import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT } from '../scripts/env.mjs'
import { createProject, readPlan } from '../scripts/project.mjs'
import { resolveFile, startServer } from '../scripts/server.mjs'

const temp = (t) => { const dir = mkdtempSync(join(tmpdir(), 'cave-world-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir }
const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts/cli.mjs'), ...args], { encoding: 'utf8' })

test('the server stays in its folder', (t) => {
  const dir = temp(t); mkdirSync(join(dir, 'site')); writeFileSync(join(dir, 'secret.json'), '{}'); writeFileSync(join(dir, 'site/a.js'), ''); writeFileSync(join(dir, 'site/.env'), ''); symlinkSync(join(dir, 'secret.json'), join(dir, 'site/link.json'))
  const site = join(dir, 'site'); assert.ok(resolveFile(site, '/a.js?x=1'))
  for (const bad of ['/../secret.json', '/%2e%2e/secret.json', '/..%2fsecret.json', '/link.json', '/.env', '/a.js%00', '/%zz', '/nothing.js']) assert.equal(resolveFile(site, bad), null, bad)
})
test('the server answers only to local names', async (t) => {
  const dir = temp(t); writeFileSync(join(dir, 'index.html'), 'hi'); const s = await startServer(dir); t.after(() => s.close())
  const ask = (host) => new Promise((done) => { request(s.url, { headers: { host } }, (r) => { r.resume(); done(r.statusCode) }).end() })
  assert.equal(await ask('127.0.0.1'), 200); assert.equal(await ask('evil.example'), 404)
})
test('new makes a page that needs nothing outside its folder', (t) => {
  const out = createProject(join(temp(t), 'mine'), { seed: 'fern', size: 'small' }), page = readFileSync(join(out, 'index.html'), 'utf8')
  assert.ok(!page.includes('node_modules')); for (const f of ['vendor/three/three.module.js', 'vendor/three/three.core.js', 'vendor/three/LICENSE', 'vendor/cave-world/index.js', 'vendor/cave-world/worker.js', 'main.js', 'plan.json']) assert.ok(existsSync(join(out, f)), f)
  assert.equal(readPlan(join(out, 'plan.json')).chambers.length, 3); assert.throws(() => createProject(out), /not empty/)
})
test('bad plan files give a short reason, not a stack trace', (t) => {
  const dir = temp(t), file = join(dir, 'p.json'); writeFileSync(file, '{'); let r = cli('validate', file); assert.equal(r.status, 1); assert.match(r.stderr, /not valid JSON/); assert.doesNotMatch(r.stderr, /at .*\.mjs/)
  writeFileSync(file, '{"mood":"blue"}'); r = cli('validate', file); assert.equal(r.status, 1); assert.match(r.stderr, /mood must be one of/)
})
test('command line: help, unknown commands and bad flags', () => {
  assert.equal(cli('help').status, 0); assert.equal(cli('constructor').status, 1); assert.equal(cli('--nope').status, 2)
  const r = cli('still', '--out', 'x.png', '--u', '9'); assert.equal(r.status, 1); assert.match(r.stderr, /--u must be/)
})
test('plan prints JSON that can be used, and never overwrites a file', (t) => {
  const file = join(temp(t), 'p.json'), first = cli('plan', 'moth', '--size', 'small'); assert.equal(JSON.parse(first.stdout).chambers.length, 3)
  assert.equal(cli('plan', 'moth', '--out', file).status, 0); assert.equal(cli('plan', 'moth', '--out', file).status, 1)
})
test('names from a plan are shown as text, never as HTML', () => { const main = readFileSync(join(ROOT, 'examples/lantern-deep/main.js'), 'utf8'); assert.doesNotMatch(main, /innerHTML|insertAdjacentHTML|document\.write/) })
