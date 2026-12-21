import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeFrame } from '../src/frames.ts'
import { SEATS, arcade, cafe, nearPortal, nearSeat, portals, standSpots } from '../src/park.ts'
import { places, resolve, height } from '../src/world.ts'
import { enter, launch } from './fixture.mjs'

test('park, café and arcade data: collision-safe seats and portals, 18 portals, stand spots', () => {
  assert.equal(portals.length, 18)
  assert.equal(portals.filter(p => p.arena).length, 3)
  assert.equal(portals.filter(p => p.solo).length, 10)
  assert.equal(new Set(portals.map(p => p.id)).size, 18, 'no id collisions')
  assert.equal(new Set(portals.map(p => p.x.toFixed(1) + ',' + p.z.toFixed(1))).size, 18, 'no overlapping portals')
  assert.ok(SEATS.filter(s => s.kind === 'cafe').length >= 12 && SEATS.filter(s => s.kind === 'bench').length >= 6)
  for (const s of SEATS) assert.ok(standSpots(s).some(q => { const [x, z] = resolve(q.x, q.z, height(q.x, q.z)); return x === q.x && z === q.z }), 'every seat has a free stand spot ' + s.id)
  // The café and arcade doors are walkable (a player can walk in).
  assert.deepEqual(resolve(cafe.x + cafe.hw, cafe.z, 0), [cafe.x + cafe.hw, cafe.z])
  assert.deepEqual(resolve(arcade.x, arcade.z + arcade.hd, 0), [arcade.x, arcade.z + arcade.hd])
  // Walls are solid.
  const [wx, wz] = resolve(cafe.x, cafe.z + cafe.hd, 0)
  assert.notEqual(wz, cafe.z + cafe.hd)
  assert.ok(nearPortal(portals[3].x, portals[3].z)?.id === 'quiz')
  assert.ok(nearSeat(SEATS[0].x, SEATS[0].z))
  assert.equal(places.length, 24)
})

test('players walk into the café, sit once per chair, a second player is refused, standing frees it', { timeout: 60000 }, async t => {
  const { origin, stop } = await launch(3189)
  const peers = []
  t.after(async () => { for (const p of peers) p.ws.terminate(); await stop() })
  for (let i = 0; i < 2; i++) {
    const s = await enter(origin, i)
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: s.cookie } })
    const p = { ...s, ws, poses: [], errors: [], send: m => ws.send(JSON.stringify(m)) }
    ws.on('message', (buf, binary) => {
      if (binary) Object.assign(p, decodeFrame(buf))
      else { const m = JSON.parse(buf); if (m.error) p.errors.push(m.error) }
    })
    peers.push(p)
    await once(ws, 'open')
  }
  const me = p => p.poses.find(q => q.id === p.id)
  async function walkTo(p, x, z) {
    for (let i = 0; i < 400; i++) {
      const m = me(p)
      if (m && Math.hypot(m.x - x, m.z - z) < .35) return
      const dx = x - (m?.x ?? 0), dz = z - (m?.z ?? 0), d = Math.hypot(dx, dz) || 1
      p.send({ type: 'input', x: dx / d, z: dz / d, run: false, jump: false })
      await wait(60)
    }
    assert.fail('could not reach ' + x + ',' + z + ' at ' + JSON.stringify(me(p)))
  }
  const cafeIndex = places.findIndex(p => p.name === '크리스마스 카페')
  for (const p of peers) { await wait(900); p.send({ type: 'travel', index: cafeIndex }) }
  await wait(600)
  const target = SEATS.find(s => s.kind === 'cafe' && s.id === SEATS.filter(x => x.kind === 'cafe').at(-1).id)
  const behind = standSpots(target)[0]
  for (const p of peers) {
    await walkTo(p, cafe.x + cafe.hw + 1.5, cafe.z)
    await walkTo(p, cafe.x + cafe.hw - 1.2, cafe.z)
  }
  await walkTo(peers[0], behind.x + 3, behind.z)
  await walkTo(peers[0], behind.x, behind.z)
  peers[0].send({ type: 'sit' })
  await wait(500)
  assert.equal(me(peers[0]).state, 'sit')
  const chair = SEATS.find(s => Math.hypot(s.x - me(peers[0]).x, s.z - me(peers[0]).z) < .05)
  assert.equal(chair.id, target.id, 'seated exactly on the chair')
  // The second player stands at the very same spot and is refused.
  await walkTo(peers[1], behind.x + 3, behind.z)
  await walkTo(peers[1], behind.x, behind.z)
  const before = peers[1].errors.length
  peers[1].send({ type: 'sit' })
  await wait(500)
  assert.notEqual(me(peers[1]).state, 'sit')
  assert.ok(peers[1].errors.length > before, 'occupied chair is refused')
  // Seated players stay put when idle, and moving input stands them up on a free spot.
  await wait(2800)
  assert.equal(me(peers[0]).state, 'sit')
  peers[0].send({ type: 'sit' })
  await wait(500)
  assert.notEqual(me(peers[0]).state, 'sit')
  assert.ok(Math.hypot(me(peers[0]).x - chair.x, me(peers[0]).z - chair.z) > .8)
})
