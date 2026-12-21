import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeFrame } from '../src/frames.ts'
import { occupiedSeat } from '../src/train.ts'
import { TRAIN_STOP } from '../src/world.ts'
import { enter, launch } from './fixture.mjs'

async function until(check, limit = 6000) {
  const end = performance.now() + limit
  while (!check()) {
    if (performance.now() > end) assert.fail(String(check))
    await wait(40)
  }
}

test('26 clients board, observe identical seats and release a disconnected seat', { timeout: 65000 }, async t => {
  const { origin, stop } = await launch(3198)
  const peers = []
  t.after(async () => {
    for (const p of peers) p.ws.terminate()
    await stop()
  })
  async function connect({ id, cookie }) {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie } })
    const p = { id, cookie, ws, errors: [], poses: [], send: msg => ws.send(JSON.stringify(msg)) }
    peers.push(p)
    ws.on('message', (buf, binary) => {
      if (binary) Object.assign(p, decodeFrame(buf))
      else {
        const m = JSON.parse(buf)
        if (m.error) p.errors.push(m.error)
      }
    })
    await once(ws, 'open')
  }
  for (let i = 1; i <= 26; i++) await connect(await enter(origin, i))
  await until(() => peers.every(p => p.poses.length === 26))
  for (const p of peers) p.send({ type: 'travel', index: 5 })
  await until(() => peers[0].poses.every(p => Math.hypot(p.x + 62, p.z + 48) < 4))
  // Reserve while moving to avoid straddling a closing door.
  await until(() => peers[0].train > TRAIN_STOP && peers[0].train < 200, 11000)
  const board = (p, index) => p.send({ type: 'ride', action: 'board', index })
  board(peers[0], 1)
  board(peers[1], 1)
  await until(() => peers[0].errors.length + peers[1].errors.length === 1)
  for (const p of peers) if (p.errors.length || ![peers[0], peers[1]].includes(p)) board(p)
  await until(() => peers.every(p => p.poses.every(v => v.state === 'ride') && p.train > TRAIN_STOP), 41000)
  const occupancy = p => p.poses.map(v => [v.id, occupiedSeat(v, p.train).id])
  const expected = occupancy(peers[0])
  assert.equal(new Set(expected.map(([, seat]) => seat)).size, 26)
  for (const p of peers) assert.deepEqual(occupancy(p), expected)
  assert.equal(peers.flatMap(p => p.errors).length, 1)

  const left = peers.pop()
  left.ws.close()
  await once(left.ws, 'close')
  await until(() => peers.every(p => p.poses.length === 25))
  await connect(left)
  await until(() => peers.every(p => p.poses.find(v => v.id === left.id)?.state === 'idle'))
  for (const p of peers) assert.equal(p.poses.filter(v => v.state === 'ride').length, 25)
})
