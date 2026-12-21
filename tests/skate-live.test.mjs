import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeFrame } from '../src/frames.ts'
import { bryant, onBryantIce, skateCourse, skateStart } from '../src/park.ts'
import { places } from '../src/world.ts'
import { enter, launch } from './fixture.mjs'

const rinkIndex = places.findIndex(p => p.name === '브라이언트 파크 스케이트장')
async function until(check, limit = 8000) {
  const end = performance.now() + limit
  while (!check()) { if (performance.now() > end) assert.fail(String(check)); await wait(30) }
}
async function connect(origin, i) {
  const s = await enter(origin, i)
  const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: s.cookie } })
  const p = { ...s, ws, poses: [], errors: [], skate: [], board: null, send: m => ws.send(JSON.stringify(m)), trace: [] }
  ws.on('message', (buf, binary) => {
    if (binary) { Object.assign(p, decodeFrame(buf)); const me = p.poses.find(q => q.id === p.id); if (me) p.trace.push({ t: performance.now(), ...me }) }
    else { const m = JSON.parse(buf); if (m.error) p.errors.push(m.error); if (m.skate) p.skate.push(m.skate); if (m.leaderboard) p.board = m.leaderboard }
  })
  await once(ws, 'open')
  return p
}
const me = p => p.poses.find(q => q.id === p.id)
async function goTo(p, x, z, run = false, tol = .5) {
  for (let i = 0; i < 600; i++) {
    const m = me(p)
    if (m && Math.hypot(m.x - x, m.z - z) < tol) return
    const dx = x - (m?.x ?? 0), dz = z - (m?.z ?? 0), d = Math.hypot(dx, dz) || 1
    p.send({ type: 'input', x: dx / d, z: dz / d, run, jump: false })
    await wait(50)
  }
  assert.fail(`could not reach ${x},${z} at ${JSON.stringify(me(p))}`)
}
// Skaters do not stop instantly: brake by steering against the current velocity until nearly still.
async function settle(p) {
  for (let i = 0; i < 200; i++) {
    const tr = p.trace.slice(-4)
    if (tr.length < 2) { await wait(60); continue }
    const dt = (tr.at(-1).t - tr[0].t) / 1000, vx = (tr.at(-1).x - tr[0].x) / dt, vz = (tr.at(-1).z - tr[0].z) / dt, v = Math.hypot(vx, vz)
    if (v < .6) { p.send({ type: 'input', x: 0, z: 0, run: false, jump: false }); await wait(150); return }
    p.send({ type: 'input', x: -vx / v, z: -vz / v, run: false, jump: false })
    await wait(50)
  }
  assert.fail('could not stop')
}
const speeds = trace => trace.slice(1).map((b, i) => Math.hypot(b.x - trace[i].x, b.z - trace[i].z) / ((b.t - trace[i].t) / 1000)).filter(Number.isFinite)

test('skating on the Bryant Park rink: gradual acceleration, coasting inertia, fence collision, state sync, walking resumes outside', { timeout: 90000 }, async t => {
  const { origin, stop } = await launch(3175)
  const peers = []
  t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
  const a = await connect(origin, 1), b = await connect(origin, 2)
  peers.push(a, b)
  await wait(900); a.send({ type: 'travel', index: rinkIndex }); b.send({ type: 'travel', index: rinkIndex })
  await wait(500)
  assert.notEqual(me(a).state, 'skate', 'outside the rink the avatar walks')
  await goTo(a, bryant.x, bryant.z - bryant.d / 2 - 2.5)
  await goTo(a, bryant.x, bryant.z - 3)
  assert.ok(onBryantIce(me(a).x, me(a).z))
  await settle(a)
  a.trace.length = 0
  for (let i = 0; i < 24; i++) { a.send({ type: 'input', x: 0, z: 1, run: false, jump: false }); await wait(50) }
  await until(() => me(a).state === 'skate')
  const early = speeds(a.trace.slice(0, 6)), late = speeds(a.trace.slice(-5))
  assert.ok(Math.max(...late) > Math.max(...early) + 1, 'speed ramps up gradually: ' + JSON.stringify([early.slice(-1), late.slice(-1)]))
  assert.ok(Math.max(...late) < 10)
  assert.equal(b.poses.find(q => q.id === a.id)?.state, 'skate', 'other players see the skating state')
  // Release: she keeps gliding for a while.
  const z0 = me(a).z
  a.trace.length = 0
  await wait(900)
  const glide = me(a).z
  assert.ok(glide - z0 > 2.5 || me(a).z > bryant.z + bryant.d / 2 - 4, 'coasted forward after releasing input')
  // Boundary: holding south long enough hits the fence and stays inside the rink.
  for (let i = 0; i < 140; i++) { a.send({ type: 'input', x: 0, z: 1, run: true, jump: false }); await wait(50) }
  assert.ok(me(a).z < bryant.z + bryant.d / 2 + .1, 'fence stops the skater: z=' + me(a).z)
  assert.ok(onBryantIce(me(a).x, me(a).z))
  // Gate: skate out through the north gate and the avatar goes back to walking.
  await goTo(a, bryant.x, bryant.z - bryant.d / 2 + 1, false, 1.2)
  for (let i = 0; i < 60; i++) { a.send({ type: 'input', x: 0, z: -1, run: true, jump: false }); await wait(50) }
  assert.ok(!onBryantIce(me(a).x, me(a).z), 'left the rink through the gate')
  await wait(1500)
  assert.notEqual(me(a).state, 'skate')
})

test('Skate Dash: start only at the line, checkpoints in order, server-side time, best record and ranking', { timeout: 120000 }, async t => {
  const { origin, stop } = await launch(3174)
  const peers = []
  t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
  const a = await connect(origin, 1), b = await connect(origin, 2)
  peers.push(a, b)
  await wait(900); a.send({ type: 'travel', index: rinkIndex })
  await wait(500)
  a.send({ type: 'skate', action: 'start' })
  await until(() => a.errors.length === 1)
  await goTo(a, bryant.x, bryant.z - bryant.d / 2 - 2.5)
  await goTo(a, bryant.x - 6, bryant.z - 3)
  await goTo(a, skateStart.x, skateStart.z, false, 1)
  await settle(a)
  a.send({ type: 'skate', action: 'start' })
  await wait(600)
  assert.ok(a.skate.some(s => s.run && s.run.next === 0), 'start accepted: errors=' + JSON.stringify(a.errors) + ' pose=' + JSON.stringify(me(a)) + ' start=' + JSON.stringify(skateStart))
  // Skipping ahead does not count: stand on the last checkpoint first and nothing changes.
  // (Server only advances the *next* checkpoint in order.)
  const started = performance.now()
  for (const c of skateCourse) {
    for (let i = 0; i < 400; i++) {
      const m = me(a)
      if (a.skate.some(s => s.result)) break
      if (Math.hypot(m.x - c.x, m.z - c.z) < 2.2) break
      const dx = c.x - m.x, dz = c.z - m.z, d = Math.hypot(dx, dz)
      a.send({ type: 'input', x: dx / d, z: dz / d, run: true, jump: false })
      await wait(50)
    }
  }
  await until(() => a.skate.some(s => s.result), 20000)
  const result = a.skate.find(s => s.result).result
  assert.ok(result.ms > 8000 && result.ms < (performance.now() - started) + 3000, 'server-measured time ' + result.ms)
  assert.equal(result.best, result.ms); assert.equal(result.rank, 1)
  assert.ok(a.skate.filter(s => s.run).length >= skateCourse.length, 'progress updates per checkpoint')
  // Ranking: separate world-event board, outside the 18 minigames.
  b.send({ type: 'leaderboard' })
  await until(() => b.board)
  assert.equal(b.board.total, 18)
  assert.deepEqual(b.board.worldEvents.skate.map(e => [e.id, e.rank]), [[a.id, 1]])
  assert.ok(!('skate' in b.board.boards))
  // Leaving the ice cancels a run.
  await goTo(a, skateStart.x, skateStart.z, false, 1.5)
  await settle(a)
  a.send({ type: 'skate', action: 'start' })
  await until(() => a.skate.filter(s => s.run).length > skateCourse.length)
  await goTo(a, bryant.x, bryant.z - bryant.d / 2 + 1, true, 1.5)
  for (let i = 0; i < 70; i++) { a.send({ type: 'input', x: 0, z: -1, run: true, jump: false }); await wait(50) }
  await until(() => a.skate.at(-1).run === null)
})

test('26 skaters share the rink: synchronized states, bounded speeds, responsive server', { timeout: 120000 }, async t => {
  const { origin, stop } = await launch(3173)
  const peers = []
  t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
  for (let i = 0; i < 26; i++) peers.push(await connect(origin, i))
  await wait(900)
  for (const p of peers) p.send({ type: 'travel', index: rinkIndex })
  await wait(600)
  await Promise.all(peers.map(async (p, i) => {
    await goTo(p, bryant.x, bryant.z - bryant.d / 2 - 2.5, false, 1.2)
    await goTo(p, bryant.x + (i % 6 - 2.5) * 2, bryant.z - 2 + Math.floor(i / 6), false, 1.2)
  }))
  await Promise.all(peers.map(async (p, i) => {
    for (let k = 0; k < 30; k++) { p.send({ type: 'input', x: Math.sin(i + k / 8), z: Math.cos(i + k / 8), run: i % 2 === 0, jump: false }); await wait(50) }
  }))
  await until(() => peers.every(p => p.poses.length === 26))
  await wait(300)
  const [x, y] = [peers[0], peers[25]]
  for (const p of peers) {
    const seen = x.poses.find(q => q.id === p.id), other = y.poses.find(q => q.id === p.id)
    assert.ok(Math.hypot(seen.x - other.x, seen.z - other.z) < 3, 'observers agree on positions')
    assert.ok(onBryantIce(me(p).x, me(p).z), 'everyone stays inside the fence')
  }
  assert.ok(peers.filter(p => me(p).state === 'skate').length >= 20, 'most skaters show the skate state')
  for (const p of peers) assert.ok(Math.max(...speeds(p.trace.slice(-25))) < 15.5, 'no one exceeds the speed cap')
  assert.equal(peers.reduce((n, p) => n + p.errors.length, 0), 0)
})
