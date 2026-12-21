import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { solo, flight } from '../src/solo.ts'
import { enter, launch } from './fixture.mjs'

test('solo arcade over WebSocket: server seeds games, verifies logs, rejects replays/impossible logs, ranks players', { timeout: 60000 }, async t => {
  const { origin, stop } = await launch(3184)
  const peers = []
  t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
  for (let i = 0; i < 2; i++) {
    const s = await enter(origin, i)
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: s.cookie } })
    const p = { ...s, ws, errors: [], solo: [], board: null, send: m => ws.send(JSON.stringify(m)) }
    ws.on('message', (buf, binary) => {
      if (binary) return
      const m = JSON.parse(buf)
      if (m.error) p.errors.push(m.error)
      if (m.solo) p.solo.push(m.solo)
      if (m.leaderboard) p.board = m.leaderboard
    })
    peers.push(p)
    await once(ws, 'open')
  }
  const [a, b] = peers
  const until = async (f, ms = 4000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) assert.fail(String(f)); await wait(30) } }
  // unknown game / level / submit without a session
  a.send({ type: 'solo', action: 'start', game: 'nope' }); await until(() => a.errors.length === 1)
  a.send({ type: 'solo', action: 'submit', log: [] }); await until(() => a.errors.length === 2)
  // a verified toss run
  a.send({ type: 'solo', action: 'start', game: 'toss' })
  await until(() => a.solo.some(s => s.started))
  const { seed, level } = a.solo.find(s => s.started).started
  const c = solo.toss.make(seed, level)
  const log = []
  for (let i = 0; i < 5; i++) {
    let best = { d: 1e9 }
    for (let ang = 15; ang <= 75; ang++) for (let pw = 8; pw <= 30; pw++) { const d = Math.abs(flight(c, i, ang, pw).x - c.shots[i].d); if (d < best.d) best = { d, ang, pw } }
    log.push([100 + i * 20, best.ang, best.pw])
  }
  a.send({ type: 'solo', action: 'submit', log })
  await until(() => a.solo.some(s => s.result))
  const result = a.solo.find(s => s.result).result
  assert.equal(result.score, solo.toss.run(c, log, solo.toss.limit).score, 'server score equals the local replay')
  assert.ok(result.score >= 300)
  // The same run cannot be submitted again.
  const errors = a.errors.length
  a.send({ type: 'solo', action: 'submit', log })
  await until(() => a.errors.length === errors + 1)
  // Impossible timing (claims 40 s of play after 0 s) and malformed logs are rejected.
  await wait(1600)
  b.send({ type: 'solo', action: 'start', game: 'rhythm' })
  await until(() => b.solo.some(s => s.started))
  const rc = solo.rhythm.make(b.solo.find(s => s.started).started.seed)
  b.send({ type: 'solo', action: 'submit', log: rc.notes.map(n => [n.t, n.lane]) })
  await until(() => b.errors.length === 1)
  assert.ok(!b.solo.some(s => s.result), 'perfect-looking run submitted instantly is refused')
  await wait(1600)
  b.send({ type: 'solo', action: 'start', game: 'circuit', level: 0 })
  await until(() => b.solo.filter(s => s.started).length === 2)
  b.send({ type: 'solo', action: 'submit', log: [[0, 999]] })
  await until(() => b.errors.length === 2)
  // Leaderboard reflects only the verified run.
  a.send({ type: 'leaderboard' })
  await until(() => a.board)
  assert.equal(a.board.total, 18)
  assert.equal(a.board.boards.toss.length, 1)
  assert.equal(a.board.boards.toss[0].id, a.id)
  assert.equal(a.board.overall[0].id, a.id)
  assert.equal(a.board.overall.length, 1)
  assert.equal(a.board.boards.rhythm.length, 0)
})
