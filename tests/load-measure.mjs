// Manual measurement (not part of npm test): node tests/load-measure.mjs → .private/qa/load.json
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeFrame } from '../src/frames.ts'
import { enter, launch } from './fixture.mjs'
const { origin, stop, child } = await launch(3199)
const peers = []
try {
  for (let i = 0; i < 26; i++) {
    const s = await enter(origin, i)
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: s.cookie } })
    const p = { ...s, ws, gaps: [], last: 0, bytes: 0, closed: false, arena: [] }
    ws.on('close', () => { p.closed = true })
    ws.on('message', (buf, binary) => {
      p.bytes += buf.length
      if (binary) { const t = performance.now(); if (p.last) p.gaps.push(t - p.last); p.last = t; decodeFrame(buf) }
    })
    peers.push(p)
    await once(ws, 'open')
  }
  const send = (p, m) => p.ws.send(JSON.stringify(m))
  for (const p of peers.slice(0, 8)) send(p, { type: 'arena', action: 'join', kind: 'mayhem' })
  await wait(500)
  for (const p of peers.slice(0, 8)) send(p, { type: 'arena', action: 'ready', kind: 'mayhem', value: true })
  const samples = []
  const t0 = performance.now()
  while (performance.now() - t0 < 25000) {
    for (const [i, p] of peers.entries()) {
      const a = (performance.now() / 700) + i
      send(p, { type: 'input', x: Math.sin(a), z: Math.cos(a), run: i % 2 === 0, jump: false, yaw: a, pitch: 0 })
      if (i < 8 && performance.now() - t0 > 7000) send(p, { type: 'arena', action: 'fire', yaw: a, pitch: 0.02 })
    }
    const [cpu, rss] = execFileSync('ps', ['-o', '%cpu=,rss=', '-p', String(child.pid)]).toString().trim().split(/\s+/).map(Number)
    samples.push({ cpu, rssMB: +(rss / 1024).toFixed(1) })
    await wait(1000)
  }
  const gaps = peers.flatMap(p => p.gaps).sort((a, b) => a - b)
  const q = f => +gaps[Math.floor(gaps.length * f)].toFixed(1)
  const out = {
    clients: peers.length, disconnected: peers.filter(p => p.closed).length, seconds: 25,
    serverCpuPctAvg: +(samples.reduce((a, s) => a + s.cpu, 0) / samples.length).toFixed(1), serverCpuPctMax: Math.max(...samples.map(s => s.cpu)),
    rssMBStart: samples[0].rssMB, rssMBEnd: samples.at(-1).rssMB,
    frameGapMs: { p50: q(.5), p95: q(.95), p99: q(.99), max: +gaps.at(-1).toFixed(1) },
    clientKBpsAvg: +(peers.reduce((a, p) => a + p.bytes, 0) / peers.length / 25 / 1024).toFixed(1),
  }
  writeFileSync('.private/qa/load.json', JSON.stringify(out, null, 1))
  console.log(JSON.stringify(out))
} finally { for (const p of peers) p.ws.terminate(); await stop() }
