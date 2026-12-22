import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeFrame } from '../src/frames.ts'
import { enter, launch } from './fixture.mjs'

async function connect(origin, i) {
  const s = await enter(origin, i)
  const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: s.cookie } })
  const p = { ...s, ws, poses: [], errors: [], staff: null, arena: [], send: m => ws.send(JSON.stringify(m)) }
  ws.on('message', (buf, binary) => {
    if (binary) Object.assign(p, decodeFrame(buf))
    else { const m = JSON.parse(buf); if (m.error) p.errors.push(m.error); if (m.staff) p.staff = m.staff; if (m.arena) p.arena = m.arena }
  })
  await once(ws, 'open')
  return p
}
const me = p => p.poses.find(q => q.id === p.id)
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) assert.fail(String(f)); await wait(30) } }

test('staff tools: flight, speed, teleport are staff-only, server-checked and audited; players cannot use them; aim assist is refused with regular players', { timeout: 90000 }, async t => {
  const { origin, stop } = await launch(3170)
  const peers = []
  t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
  const admin = await connect(origin, 0), player = await connect(origin, 1)
  peers.push(admin, player)
  await until(() => admin.staff && me(admin) && me(player))
  assert.ok(['SUPER_ADMIN', 'OPERATOR'].includes(admin.staff.role))
  // Players cannot run staff commands (UI hiding is not the check).
  for (const m of [{ action: 'fly', value: true }, { action: 'speed', value: 3 }, { action: 'teleport', target: admin.id }]) player.send({ type: 'admin', ...m })
  await until(() => player.errors.length === 3)
  await wait(500)
  assert.ok(me(player).y < .5 && Math.hypot(me(player).x - me(admin).x, me(player).z - me(admin).z) > 3, 'player was not flown or teleported')
  // Flight: Space rises, noclip movement, Ctrl descends back to the ground.
  const y0 = me(admin).y
  admin.send({ type: 'admin', action: 'fly', value: true })
  for (let i = 0; i < 40; i++) { admin.send({ type: 'input', x: 0, z: 0, run: false, jump: true, vy: 1 }); await wait(50) }
  assert.ok(me(admin).y > y0 + 15, 'rose into the air: y=' + me(admin).y)
  for (let i = 0; i < 60; i++) { admin.send({ type: 'input', x: 0, z: -1, run: true, jump: false, vy: -1 }); await wait(50) }
  assert.ok(me(admin).y < 8, 'descends with Ctrl')
  admin.send({ type: 'admin', action: 'fly', value: false })
  await wait(1500)
  assert.ok(me(admin).y < 1, 'gravity returns after flight is switched off')
  // Speed multiplier: 3x covers about three times the distance in the same time.
  const run = async () => { const a0 = { ...me(admin) }; for (let i = 0; i < 20; i++) { admin.send({ type: 'input', x: 0, z: 1, run: false, jump: false }); await wait(50) } return Math.hypot(me(admin).x - a0.x, me(admin).z - a0.z) }
  const slow = await run()
  admin.send({ type: 'admin', action: 'speed', value: 3 }); await wait(200)
  const fast = await run()
  assert.ok(fast > slow * 2, `3x speed: ${slow.toFixed(1)} -> ${fast.toFixed(1)}`)
  admin.send({ type: 'admin', action: 'speed', value: 1 })
  admin.send({ type: 'admin', action: 'speed', value: 9 }); await until(() => admin.errors.length >= 1)
  // Teleport next to a player.
  admin.send({ type: 'admin', action: 'teleport', target: player.id })
  await until(() => Math.hypot(me(admin).x - me(player).x, me(admin).z - me(player).z) < 3)
  // Audit log has the staff commands, without secrets.
  await until(() => admin.staff.audit.some(r => r.command === 'teleport' && r.actor === admin.id))
  for (const c of ['fly', 'speed', 'teleport']) assert.ok(admin.staff.audit.some(r => r.command === c && r.actor === admin.id), c + ' audited')
  // Aim assist: refused while a regular participant is in the room (the shot goes where the client aimed: away from the player).
  admin.send({ type: 'arena', action: 'join', kind: 'mayhem' }); player.send({ type: 'arena', action: 'join', kind: 'mayhem' })
  await until(() => admin.arena.find(v => v.kind === 'mayhem')?.players.length === 2)
  admin.send({ type: 'arena', action: 'ready', kind: 'mayhem', value: true }); player.send({ type: 'arena', action: 'ready', kind: 'mayhem', value: true })
  await until(() => admin.arena.find(v => v.kind === 'mayhem')?.phase === 'playing', 12000)
  await wait(2300)
  const view = () => admin.arena.find(v => v.kind === 'mayhem')
  for (let i = 0; i < 4; i++) { admin.send({ type: 'arena', action: 'fire', yaw: Math.PI, pitch: 0, assist: true }); await wait(450) }
  await wait(1200)
  const victim = view().players.find(p => p.id === player.id)
  assert.equal(victim.hp, 100, 'assist was ignored: the shots went where the client aimed')
  // Flight is refused during a match.
  admin.send({ type: 'admin', action: 'fly', value: true })
  await until(() => admin.errors.some(e => e.includes('비행')))
})
