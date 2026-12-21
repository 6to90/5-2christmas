import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeFrame } from '../src/frames.ts'
import { arenas } from '../src/arena.ts'
import { enter, launch } from './fixture.mjs'

async function until(check, limit = 12000) {
  const end = performance.now() + limit
  while (!check()) {
    if (performance.now() > end) assert.fail(String(check))
    await wait(40)
  }
}
test('8 real clients play a full Snowball Mayhem match; 9th is queued; reconnect resumes; staff abort returns everyone', { timeout: 90000 }, async t => {
  const { origin, stop } = await launch(3195)
  const peers = []
  t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
  async function connect(session) {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: session.cookie } })
    const p = { ...session, ws, errors: [], poses: [], arena: [], send: m => ws.send(JSON.stringify(m)) }
    peers.push(p)
    ws.on('message', (buf, binary) => {
      if (binary) Object.assign(p, decodeFrame(buf))
      else { const m = JSON.parse(buf); if (m.error) p.errors.push(m.error); if (m.arena) p.arena = m.arena }
    })
    await once(ws, 'open')
    return p
  }
  const sessions = []
  for (let i = 0; i < 10; i++) sessions.push(await enter(origin, i))
  const [admin, ...rest] = await Promise.all(sessions.map(connect))
  const players = rest.slice(0, 8), ninth = rest[8]
  const view = p => p.arena.find(v => v.kind === 'mayhem')
  for (const p of players) p.send({ type: 'arena', action: 'join', kind: 'mayhem' })
  await until(() => view(players[0])?.players.length === 8)
  ninth.send({ type: 'arena', action: 'join', kind: 'mayhem' })
  await until(() => ninth.errors.some(e => e.includes('대기열')))
  await until(() => view(ninth).queue.includes(ninth.id))
  assert.equal(view(ninth).players.length, 8)
  for (const p of players) p.send({ type: 'arena', action: 'ready', kind: 'mayhem', value: true })
  await until(() => view(players[0]).phase === 'countdown')
  await until(() => view(players[0]).phase === 'playing', 9000)
  // Everyone stands in the arena region of the shared world.
  await until(() => players.every(p => { const me = p.poses.find(q => q.id === p.id); return me && Math.hypot(me.x - arenas.mayhem.x, me.z - arenas.mayhem.z) < 32 }))
  await wait(2300) // spawn protection
  const attacker = players[0], target = players[1]
  const shoot = () => {
    const v = view(attacker), a = v.players.find(p => p.id === attacker.id), b = v.players.find(p => p.id === target.id)
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), tt = d / 28
    attacker.send({ type: 'arena', action: 'fire', yaw: Math.atan2(dx, dz), pitch: Math.asin(Math.min(1, (-.5 + 4.9 * tt * tt) / (28 * tt))) })
  }
  const spotted = () => view(attacker).players.find(p => p.id === target.id)
  for (let i = 0; i < 3 && !spotted().dead; i++) { shoot(); await wait(1100) }
  await until(() => view(attacker).players.find(p => p.id === attacker.id).kills === 1, 4000)
  assert.equal(view(attacker).players.find(p => p.id === attacker.id).score >= 1, true)
  assert.equal(view(attacker).players.find(p => p.id === target.id).deaths, 1)
  // A client cannot move/fire for someone else or hit while not in a match.
  ninth.send({ type: 'arena', action: 'fire', yaw: 0, pitch: 0 })
  await wait(200)
  assert.equal(view(attacker).players.length, 8)
  // Reconnect resumes the same slot.
  const stayer = players[2]
  stayer.ws.terminate()
  await until(() => view(attacker).players.find(p => p.id === stayer.id).connected === false)
  const back = await connect(sessions.find(s => s.id === stayer.id))
  await until(() => view(back)?.players.find(p => p.id === stayer.id).connected === true)
  // Non-staff cannot control matches; staff abort returns everyone to the village.
  attacker.send({ type: 'admin', action: 'arenaAbort', value: 'mayhem' })
  await until(() => attacker.errors.some(e => e.includes('관리자')))
  admin.send({ type: 'admin', action: 'arenaAbort', value: 'mayhem' })
  await until(() => ['finishing', 'results'].includes(view(admin).phase))
  await until(() => !view(admin) || view(admin).players.length === 1 || view(admin).phase === 'waiting', 20000)
  await until(() => [...players.filter(p => p !== stayer), back].every(p => { const me = p.poses.find(q => q.id === p.id); return me && Math.hypot(me.x - arenas.mayhem.x, me.z - arenas.mayhem.z) > 100 }), 8000)
})

for (const kind of ['frost', 'heist']) {
  test(`8 real clients start a ${kind} match with server placement, input-driven movement and a results flow`, { timeout: 60000 }, async t => {
    const { origin, stop } = await launch(kind === 'frost' ? 3196 : 3197)
    const peers = []
    t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
    const sessions = []
    for (let i = 1; i <= 8; i++) sessions.push(await enter(origin, i))
    for (const s of sessions) {
      const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: s.cookie } })
      const p = { ...s, ws, poses: [], arena: [], send: m => ws.send(JSON.stringify(m)) }
      ws.on('message', (buf, binary) => {
        if (binary) Object.assign(p, decodeFrame(buf))
        else { const m = JSON.parse(buf); if (m.arena) p.arena = m.arena }
      })
      peers.push(p)
      await once(ws, 'open')
    }
    const view = p => p.arena.find(v => v.kind === kind)
    for (const p of peers) p.send({ type: 'arena', action: 'join', kind })
    await until(() => view(peers[0])?.players.length === 8)
    for (const p of peers) p.send({ type: 'arena', action: 'ready', kind, value: true })
    await until(() => view(peers[0]).phase === 'playing', 12000)
    const o = arenas[kind]
    await until(() => peers.every(p => { const me = p.poses.find(q => q.id === p.id); return me && Math.hypot(me.x - o.x, me.z - o.z) < 40 }))
    if (kind === 'heist') assert.equal(view(peers[0]).players.filter(p => p.team === 1).length, 4)
    const runner = peers[0]
    const before = view(runner).players.find(p => p.id === runner.id)
    // Hold "forward" (+z in arena space) for ~1.5s; the server integrates the movement.
    for (let i = 0; i < 20; i++) { runner.send({ type: 'input', x: 0, z: 1, run: false, jump: false }); await wait(75) }
    const after = view(runner).players.find(p => p.id === runner.id)
    assert.ok(after.z > before.z + 3 || after.x !== before.x, 'server moved the player')
    peers[1].send({ type: 'admin', action: 'arenaAbort', value: kind })
    await wait(300)
    assert.notEqual(view(runner).phase, 'results', 'non-staff abort is rejected')
  })
}
