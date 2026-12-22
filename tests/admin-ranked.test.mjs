import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeFrame } from '../src/frames.ts'
import { bryant, skateStart } from '../src/park.ts'
import { places } from '../src/world.ts'
import { enter, launch } from './fixture.mjs'

test('staff speed/fly tools cannot be used for ranked activity: skate runs and event joins are refused while a tool is on', { timeout: 90000 }, async t => {
  const { origin, stop } = await launch(3167)
  const s = await enter(origin, 0)
  const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie: s.cookie } })
  const a = { poses: [], errors: [], skate: [] }
  t.after(async () => { ws.terminate(); await stop() })
  ws.on('message', (buf, binary) => {
    if (binary) a.poses = decodeFrame(buf).poses
    else { const m = JSON.parse(buf); if (m.error) a.errors.push(m.error); if (m.skate) a.skate.push(m.skate) }
  })
  await once(ws, 'open')
  const send = m => ws.send(JSON.stringify(m))
  const me = () => a.poses.find(p => p.id === s.id)
  const until = async f => { const end = Date.now() + 8000; while (!f()) { if (Date.now() > end) assert.fail(String(f)); await wait(30) } }
  async function goTo(x, z, tol = 1) {
    for (let i = 0; i < 600; i++) {
      const m = me()
      if (m && Math.hypot(m.x - x, m.z - z) < tol) return
      const dx = x - (m?.x ?? 0), dz = z - (m?.z ?? 0), d = Math.hypot(dx, dz) || 1
      send({ type: 'input', x: dx / d, z: dz / d, run: false, jump: false }); await wait(50)
    }
    assert.fail('could not reach')
  }
  await until(() => me())
  await wait(900); send({ type: 'travel', index: places.findIndex(p => p.name === '브라이언트 파크 스케이트장') }); await wait(500)
  await goTo(bryant.x, bryant.z - bryant.d / 2 - 2.5); await goTo(bryant.x - 6, bryant.z - 3); await goTo(skateStart.x, skateStart.z)
  // Skaters glide: brake against the current velocity until nearly still next to the start line.
  for (let i = 0; i < 200; i++) {
    const m0 = me(); await wait(120); const m1 = me()
    const vx = (m1.x - m0.x) / .12, vz = (m1.z - m0.z) / .12, v = Math.hypot(vx, vz)
    if (v < .6) break
    send({ type: 'input', x: -vx / v, z: -vz / v, run: false, jump: false })
  }
  await goTo(skateStart.x, skateStart.z, 2.5)
  send({ type: 'admin', action: 'speed', value: 2 }); await wait(200)
  send({ type: 'skate', action: 'start' })
  await until(() => a.errors.some(e => e.includes('도구를 끄면')))
  assert.ok(!a.skate.some(x => x.run), 'no run was started with the speed tool on')
  send({ type: 'admin', action: 'speed', value: 1 }); await wait(200)
  send({ type: 'skate', action: 'start' })
  await until(() => a.skate.some(x => x.run))
  // While a run is active the tools cannot be switched on at all (speed, fly and teleport are all refused).
  const e0 = a.errors.length
  send({ type: 'admin', action: 'speed', value: 3 }); send({ type: 'admin', action: 'fly', value: true }); send({ type: 'admin', action: 'teleport', target: 999 })
  await until(() => a.errors.length >= e0 + 3)
  assert.ok(a.errors.slice(e0).every(e => e.includes('기록 도전')), JSON.stringify(a.errors.slice(e0)))
  assert.ok(!a.skate.some(x => x.run === null), 'the run was not voided because nothing could be switched on')
  send({ type: 'skate', action: 'cancel' }); await until(() => a.skate.at(-1).run === null)
  // With no run active the tool may be switched on, but then event participation is refused.
  send({ type: 'admin', action: 'speed', value: 3 }); await wait(250)
  const before = a.errors.length
  send({ type: 'festival', action: 'join' }); await until(() => a.errors.length > before && a.errors.at(-1).includes('도구를 끄고'))
})
