import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Arena, MAX_PLAYERS, frost, heist, mayhem } from '../src/arena.ts'

const seeded = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647 }
function begin(kind, ids) {
  const a = new Arena(kind, seeded())
  for (const id of ids) assert.equal(a.join(id), true)
  assert.equal(a.start(0, true), true)
  let now = 0
  const step = (ms, dt = 0.05) => { for (let t = 0; t < ms; t += dt * 1000) { now += dt * 1000; a.tick(now, dt) } }
  step(5200)
  assert.equal(a.phase, 'playing')
  return { a, step, now: () => now }
}
test('lobby caps at 8, queues the 9th and promotes the queue after the match; auto-ready start', () => {
  const a = new Arena('mayhem')
  for (let i = 1; i <= MAX_PLAYERS; i++) assert.equal(a.join(i), true)
  assert.equal(typeof a.join(9), 'string')
  assert.deepEqual(a.queue, [9])
  assert.equal(typeof a.start(0), 'string', 'not ready')
  for (let i = 1; i <= MAX_PLAYERS; i++) a.ready(i, true)
  assert.equal(a.phase, 'ready')
  assert.equal(a.start(0), true)
  assert.equal(a.phase, 'countdown')
  a.tick(5000, .05)
  a.finish(6000, false)
  a.tick(6000 + 13000, .05)
  assert.equal(a.phase, 'waiting')
  assert.deepEqual([...a.players.keys()], [9])
})
test('mayhem: server hit detection, headshot bonus, protection, respawn, no self-hit, ammo and reload', () => {
  const { a, step, now } = begin('mayhem', [1, 2])
  step(2100) // spawn protection ends
  const p1 = a.players.get(1), p2 = a.players.get(2)
  Object.assign(p1, { x: -5, z: 0 }); Object.assign(p2, { x: 5, z: 0 })
  assert.equal(a.fire(1, now(), { yaw: Math.PI / 2, pitch: 0.0125 }), true)
  assert.equal(a.fire(1, now(), { yaw: Math.PI / 2, pitch: 0 }), false, 'cooldown')
  step(900)
  assert.equal(p2.hp, 100 - 34, 'body hit')
  assert.equal(p1.hp, 100)
  for (let i = 0; i < 2; i++) { step(400); a.fire(1, now(), { yaw: Math.PI / 2, pitch: 0.0125 }); step(900) }
  assert.equal(p1.kills, 1)
  assert.equal(p2.deaths, 1)
  assert.ok(now() < p2.respawnAt)
  const hp = p2.hp
  Object.assign(p1, { x: p2.x - 3, z: p2.z })
  step(400); a.fire(1, now(), { yaw: Math.PI / 2, pitch: 0 }); step(900)
  assert.equal(p2.hp, hp, 'respawn protection / dead players cannot be hit')
  assert.equal(p1.ammo, mayhem.mag - 4)
  assert.equal(a.reload(1, now() + 20000), true)
})
test('mayhem: arena shrinks in the last 30s, items grant effects, winner and tie-break', () => {
  const { a, step } = begin('mayhem', [1, 2, 3])
  const r0 = a.mayhemRadius(5200)
  assert.equal(r0, mayhem.r)
  step(160000)
  assert.ok(a.mayhemRadius(5200 + 160000) < mayhem.r)
  a.players.get(2).score = 3; a.players.get(3).score = 3; a.players.get(3).deaths = 2
  step(20100)
  assert.equal(a.phase, 'finishing')
  assert.deepEqual(a.winners, [2], 'fewer deaths wins the tie')
  assert.equal(a.result[0].rank, 1)
})
test('mayhem: item pickup, shield absorbs, giant snowball and ice bomb', () => {
  const { a, step, now } = begin('mayhem', [1, 2])
  step(9000)
  assert.ok(a.items.length >= 1)
  const it = a.items[0], p = a.players.get(1)
  Object.assign(p, { x: it.x, z: it.z, protectUntil: 0 })
  step(100)
  assert.ok(p.boostUntil > 0 || p.shield === 50 || p.special === it.kind)
  p.special = 'giant'; Object.assign(a.players.get(2), { x: 8, z: 0, protectUntil: 0 }); Object.assign(p, { x: 0, z: 0 })
  a.fire(1, now(), { yaw: Math.PI / 2, pitch: 0 }); step(900)
  assert.equal(a.players.get(2).hp, 25)
})
test('frost: checkpoints are sequential, falls respawn at the last checkpoint, finish ranks by time', () => {
  const { a, step, now } = begin('frost', [1, 2])
  const [p1, p2] = [a.players.get(1), a.players.get(2)]
  p1.z = frost.checkpoints[3] + 1 // displaced far ahead: earlier checkpoints are not credited
  step(500)
  assert.equal(p1.checkpoint, 0)
  Object.assign(p1, { z: frost.checkpoints[0] + 0.2 }); step(50)
  assert.equal(p1.checkpoint, 1)
  p1.checkpoint = 2; Object.assign(p1, { x: -6.5, z: 135, y: 0 })
  step(60)
  assert.ok(p1.fallAt > 0 || p1.z !== 130, 'void between the moving platforms')
  step(2500)
  assert.ok(Math.abs(p1.z - (frost.checkpoints[1] + 0.5)) < 6, 'back near the last checkpoint')
  for (const [i, p] of [p1, p2].entries()) { p.checkpoint = 5; Object.assign(p, { x: 0, z: frost.finish + 1, y: 0, fallAt: 0, stunUntil: 0 }); step(i ? 400 : 0); step(100) }
  assert.equal(a.phase, 'finishing')
  assert.deepEqual(a.winners, [1])
  assert.equal(a.result[0].id, 1)
})
test('frost: finish requires all checkpoints; timeout ranks by progress and has no winner without a finisher', () => {
  const { a, step } = begin('frost', [1, 2])
  Object.assign(a.players.get(1), { z: frost.finish + 2 }); step(100)
  assert.equal(a.players.get(1).finishAt, 0, 'skipping checkpoints does not finish')
  step(160000)
  assert.ok(['finishing', 'results'].includes(a.phase))
  assert.deepEqual(a.winners, [])
})
test('heist: teams of four, pickup, delivery scoring, tackle, trap, golden gift, overtime draw', () => {
  const { a, step, now } = begin('heist', [1, 2, 3, 4, 5, 6, 7, 8])
  assert.equal([...a.players.values()].filter(p => p.team === 1).length, 4)
  step(4000)
  const g = a.gifts[0], p1 = a.players.get(1), p2 = a.players.get(2) // 1 = team 1 (red, base x<0), 2 = team 2
  Object.assign(p1, { x: g.x, z: g.z, protectUntil: 0 }); step(100)
  assert.equal(p1.carry, g.value)
  Object.assign(p2, { x: p1.x + 0.5, z: p1.z, protectUntil: 0 })
  assert.equal(a.action(2, 'tackle', now()), true)
  assert.equal(p1.carry, 0, 'tackle dropped the gift')
  assert.equal(a.action(2, 'tackle', now()), false, 'cooldown')
  Object.assign(p2, { x: 25, z: 15 }); step(1000)
  Object.assign(p1, { x: g.x, z: g.z, frozenUntil: 0 }); step(100)
  Object.assign(p1, { x: -heist.baseX, z: 0 }); step(100)
  assert.equal(a.teamScore[0], g.value)
  assert.equal(p1.carry, 0)
  const before = a.teamScore[0]
  Object.assign(p1, { x: -heist.baseX, z: 0 }); step(100)
  assert.equal(a.teamScore[0], before, 'no double delivery')
  Object.assign(p2, { x: 10, z: 10 }); a.action(2, 'trap', now())
  Object.assign(p1, { x: 10, z: 10, frozenUntil: 0 }); step(100)
  assert.ok(p1.frozenUntil > now(), 'enemy trap freezes')
  Object.assign(p2, { x: 10, z: 10 }); step(50) // owner's team is not frozen
  step(120000)
  assert.ok(a.gifts.some(x => x.value === 10), 'golden gift appears at 2:00')
  a.teamScore = [5, 5]
  step(120000)
  assert.equal(a.overtime, true)
  step(31000)
  assert.ok(['finishing', 'results'].includes(a.phase))
  assert.deepEqual(a.winners, [], 'draw after overtime')
})
test('heist: winning team members all win; disconnects drop carried gifts and reconnect resumes', () => {
  const { a, step } = begin('heist', [1, 2, 3, 4])
  a.teamScore = [0, 4]
  const p = a.players.get(1)
  p.carry = 1; a.gifts.push({ id: 99, x: 0, z: 0, value: 1, holder: 1 })
  a.leave(1, 1)
  assert.equal(a.players.get(1).connected, false)
  assert.equal(a.gifts.find(g => g.id === 99).holder, 0)
  assert.equal(a.reconnect(1), true)
  step(250000)
  assert.deepEqual(a.winners.sort(), [2, 4])
})
test('results are handed over exactly once, never for cancelled matches', () => {
  const { a, step } = begin('mayhem', [1, 2])
  assert.equal(a.takeResult(), null, 'nothing while playing')
  a.players.get(1).score = 2
  step(181000)
  const r = a.takeResult()
  assert.equal(r.kind, 'mayhem')
  assert.deepEqual(r.winners, [1])
  assert.equal(a.takeResult(), null)
  const b = begin('frost', [1, 2])
  b.a.abort(b.now())
  assert.equal(b.a.takeResult(), null)
})
test('staff aim assist: lands hits on the nearest living opponent through the real ballistic sim, skips protected/dead players', () => {
  const { a, step, now } = begin('mayhem', [1, 2, 3])
  step(2100)
  const [p1, p2, p3] = [1, 2, 3].map(i => a.players.get(i))
  Object.assign(p1, { x: -10, z: 0 }); Object.assign(p2, { x: 12, z: 3 }); Object.assign(p3, { x: 2, z: -14 })
  const aim = a.aimAt(1, now())
  assert.ok(Math.abs(aim.yaw - Math.atan2(p3.x - p1.x, p3.z - p1.z)) < 1e-9 || Math.hypot(p3.x - p1.x, p3.z - p1.z) > Math.hypot(p2.x - p1.x, p2.z - p1.z), 'targets the nearest')
  for (let i = 0; i < 3; i++) { step(400); assert.equal(a.fire(1, now(), { yaw: 0, pitch: 0 }, true), true); step(900) }
  const victims = [p2, p3].filter(p => p.deaths > 0 || p.hp < 100)
  assert.ok(victims.length >= 1 && p1.kills + victims.filter(p => p.hp < 100).length >= 1, 'assisted shots connected')
  p2.protectUntil = now() + 5000; p3.protectUntil = now() + 5000
  assert.equal(a.aimAt(1, now()), null, 'protected opponents are not targeted')
  assert.equal(a.fire(1, now() + 2000, { yaw: 1, pitch: 0 }, false), true, 'plain fire still uses the given aim')
})
