// Draws the example's film frame by frame, or single stills. The picture depends only on time, so a run can be repeated.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { findFfmpeg } from './env.mjs'
import { withPage } from './page.mjs'

const grab = (page, call, arg, type = 'image/png') => page.evaluate(([name, value, kind]) => { window.demo[name](value); const d = document.getElementById('view').toDataURL(kind, 0.93); return d.slice(d.indexOf(',') + 1) }, [call, arg, type]).then((d) => Buffer.from(d, 'base64'))

export async function saveStill({ out, width = 1600, height = 900, view, query = {}, root, path }) {
  return withPage({ query: { film: '1', ...query }, width, height, root, path }, async (page, errors) => {
    const image = await grab(page, 'view', view, /\.jpe?g$/i.test(out) ? 'image/jpeg' : 'image/png')
    if (errors.length) throw new Error(errors.join('\n'))
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, image)
    return out
  })
}

export async function saveFilm({ out, width = 1280, height = 720, fps = 24, crf = 21, root, path, log = () => {} }) {
  mkdirSync(dirname(out), { recursive: true })
  return withPage({ query: { film: '1' }, width, height, root, path }, async (page, errors) => {
    const total = Math.round((await page.evaluate(() => window.demo.seconds)) * fps)
    const ffmpeg = spawn(findFfmpeg(), ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-threads', '4', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'] })
    let problem = ''
    ffmpeg.stderr.on('data', (d) => { problem += d })
    const finished = new Promise((done, fail) => { ffmpeg.on('error', fail); ffmpeg.on('close', (code) => (code === 0 ? done() : fail(new Error(`ffmpeg stopped: ${problem.trim()}`)))) })
    finished.catch(() => {}) // reported by the await below
    ffmpeg.stdin.on('error', () => {})
    for (let i = 0; i < total && ffmpeg.exitCode === null; i++) {
      const image = await grab(page, 'draw', i / fps)
      if (errors.length) throw new Error(errors.join('\n'))
      if (!ffmpeg.stdin.write(image)) await Promise.race([new Promise((r) => { ffmpeg.stdin.once('drain', r) }), finished])
      if (i % fps === 0) log(`frame ${i} of ${total}`)
    }
    ffmpeg.stdin.end()
    await finished
    return { out, frames: total }
  })
}
