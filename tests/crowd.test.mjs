import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { launch, enter, invites } from './fixture.mjs'
import { decodeFrame } from '../src/frames.ts'

test('40 simultaneous joins, moving players, submissions and group reconnect', { timeout: 60000 }, async (t) => {
  const { origin, stop } = await launch(3192)
  const peers = [],
    gaps = [],
    latencies = []
  t.after(async () => {
    for (const p of peers) p.ws.terminate()
    await stop()
  })
  const start = performance.now()
  async function connect(p) {
    const ws = new WebSocket(origin.replace('http', 'ws') + '/live', { origin, headers: { cookie: p.cookie } })
    Object.assign(p, { ws, frames: 0, records: null, errors: 0, last: 0 })
    ws.on('message', (data, binary) => {
      if (!binary) {
        const m = JSON.parse(data)
        if (m.records) p.records = m.records
        if (m.festival) p.festival = m.festival
        if (m.error) p.errors++
        return
      }
      if (data.length !== 402) return
      const now = performance.now()
      if (p.last) gaps.push(now - p.last)
      p.frames++
      p.last = now
      const poses = decodeFrame(data).poses
      if (p.pending && poses.find((v) => v.id === p.target)?.yaw === p.yaw) {
        latencies.push(now - p.pending)
        p.pending = 0
      }
    })
    await once(ws, 'open')
  }
  await Promise.all(
    invites.map(async (_, i) => {
      const p = await enter(origin, i)
      p.admin = i === 0
      peers.push(p)
      await connect(p)
    }),
  )
  const waitForAll = async (check) => {
    for (let i = 0; i < 200; i++) {
      if (peers.every(check)) return
      await delay(25)
    }
    assert.fail('Room did not converge')
  }
  await waitForAll((p) => p.frames > 0)
  const joinMs = Math.round(performance.now() - start)
  peers.find(p => p.admin).ws.send(JSON.stringify({ type: 'admin', action: 'voting', value: 'open' }))
  await waitForAll(p => p.festival?.voting === 'open')
  for (let i = 0; i < 450; i++) {
    const angle = ((Math.floor(i / 15) % 4) * Math.PI) / 2
    const x = Math.round(Math.sin(angle)),
      z = Math.round(Math.cos(angle)) || 0
    if (i % 15 === 0)
      for (const p of peers) {
        p.target = (p.id % 40) + 1
        p.pending = performance.now()
        p.yaw = Math.round(Math.atan2(x, z) * 100) / 100
      }
    for (const p of peers) {
      p.ws.send(JSON.stringify({ type: 'input', x, z, run: true, jump: i % 30 === 0 }))
      if (i === 45) {
        for (const event of [
          { type: 'letter', index: 1, message: '눈'.repeat(500) },
          { type: 'memory', title: '첫눈', story: '별'.repeat(500) },
          { type: 'vote', index: 0, candidate: 1 },
        ])
          p.ws.send(JSON.stringify(event))
      }
    }
    await delay(66)
  }
  const healthy = (p) =>
    p.records?.letters.length === 40 &&
    p.records.memories.length === 40 &&
    p.records.voted.includes(0) && !p.records.ranks.length &&
    !p.errors &&
    p.ws.readyState === 1
  assert.ok(peers.every((p) => healthy(p) && p.frames >= 250))
  const percentiles = (xs) => {
    xs.sort((a, b) => a - b)
    return [0.5, 0.95, 1].map((q) => Math.round(xs[Math.ceil(q * xs.length) - 1]))
  }
  console.log({
    joinMs,
    frames: peers[0].frames,
    samples: latencies.length,
    peerMs: percentiles(latencies),
    frameGapMs: percentiles(gaps),
  })
  assert.ok(latencies.length >= 1190)
  await Promise.all(
    peers.map(async (p) => {
      p.ws.close()
      await once(p.ws, 'close')
      await connect(p)
    }),
  )
  await waitForAll((p) => healthy(p) && p.frames > 0)
})
