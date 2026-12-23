import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { HttpLiveSocket } from '../src/http-live-server.ts'
import { decodeFrame } from '../src/frames.ts'
import { launch, enter } from './fixture.mjs'
import { WebSocket } from 'ws'
import { once } from 'node:events'

test('HTTP transport coalesces snapshots, queues control messages and drains on poll', () => {
  const ws = new HttpLiveSocket(randomUUID())
  const messages = []
  ws.on('message', (msg, binary) => messages.push([msg.toString(), binary]))
  ws.send('first')
  ws.send(new Uint8Array([1, 2]))
  ws.send(new Uint8Array([3, 4]))
  const result = ws.poll(['hello'])
  assert.deepEqual(messages, [['hello', false]])
  assert.deepEqual(result.messages, ['first'])
  assert.deepEqual(Buffer.from(result.frame, 'base64'), Buffer.from([3, 4]))
  assert.deepEqual(ws.poll([]), { close: null, frame: null, messages: [] })
  ws.close(4004)
  assert.equal(ws.poll([]).close, 4004)
})
test('HTTP transport preserves existing authentication and serves 26 clients in one world', { timeout: 60000 }, async t => {
  const { origin, stop } = await launch(3196)
  t.after(stop)
  const poll = (cookie, data, from = origin) => fetch(origin + '/live/poll', {
    method: 'POST',
    headers: { Origin: from, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(data),
  })
  const token = async cookie => (await (await fetch(origin + '/session', { headers: { Cookie: cookie } })).json()).ticket
  assert.equal((await poll(null, { id: randomUUID(), messages: [] })).status, 401)
  const members = await Promise.all(Array.from({ length: 26 }, (_, i) => enter(origin, i)))
  const peers = await Promise.all(members.map(async m => ({ ...m, pollId: randomUUID(), ticket: await token(m.cookie) })))
  assert.equal((await poll(peers[0].cookie, { id: randomUUID(), ticket: peers[0].ticket, messages: [] }, 'https://untrusted.invalid')).status, 403)
  const started = await Promise.all(peers.map(p => poll(p.cookie, { id: p.pollId, ticket: p.ticket, messages: [] })))
  assert.ok(started.every(r => r.ok))
  const read = async (p, messages = []) => {
    const res = await poll(p.cookie, { id: p.pollId, messages })
    assert.equal(res.status, 200)
    const v = await res.json()
    assert.equal(v.close, null)
    return v.frame ? decodeFrame(Buffer.from(v.frame, 'base64')) : null
  }
  for (let round = 0; round < 18; round++) {
    await delay(160)
    const all = await Promise.all(peers.map(p => read(p)))
    assert.ok(all.every(v => v?.poses.length === 26))
  }
  await delay(250)
  const after = await Promise.all(peers.map(p => read(p, [JSON.stringify({ type: 'input', x: 1, z: 0, run: false, jump: false })])))
  assert.ok(after.every(v => v?.poses.length === 26))
  // Switching the same identity to WebSocket terminates its old poll stream.
  const p = peers[0]
  const ws = new WebSocket(origin.replace('http', 'ws') + '/live?ticket=' + encodeURIComponent(await token(p.cookie)), { origin })
  t.after(() => ws.terminate())
  await once(ws, 'open')
  const retired = await (await poll(p.cookie, { id: p.pollId, messages: [] })).json()
  assert.equal(retired.close, 4001)
})

test('actual HTTP client receives world snapshots and sends movement through server', { timeout: 45000 }, async t => {
  const { origin, stop } = await launch(3201)
  t.after(stop)
  const { cookie, id } = await enter(origin, 1)
  const ticket = (await (await fetch(origin + '/session', { headers: { Cookie: cookie } })).json()).ticket
  const { HttpLiveClient } = await import('../src/http-live-client.ts')
  const nativeFetch = globalThis.fetch
  const nativeWindow = globalThis.window
  const nativeClose = globalThis.CloseEvent
  globalThis.window = { setTimeout, clearTimeout }
  if (!nativeClose) globalThis.CloseEvent = class extends Event {
    constructor(type, options) { super(type); this.code = options.code }
  }
  globalThis.fetch = (path, options) => nativeFetch(origin + path, {
    ...options, headers: { ...options.headers, Cookie: cookie, Origin: origin },
  })
  const transport = new HttpLiveClient(ticket)
  let packets = 0
  let pose
  let close
  transport.onmessage = e => {
    if (typeof e.data === 'string') return
    const received = decodeFrame(new Uint8Array(e.data))
    pose = received.poses.find(p => p.id === id)
    packets++
  }
  transport.onclose = e => { close = e.code }
  try {
    for (let n = 0; n < 20 && packets < 3; n++) await delay(250)
    assert.ok(packets >= 3)
    assert.equal(transport.readyState, 1)
    const initial = { ...pose }
    for (let n = 0; n < 15; n++) {
      transport.send(JSON.stringify({ type: 'input', x: 1, z: 0, run: false, jump: false }))
      await delay(100)
    }
    assert.equal(close, undefined)
    assert.ok(Math.hypot(pose.x - initial.x, pose.z - initial.z) > 0.5)
  } finally {
    transport.close()
    globalThis.fetch = nativeFetch
    globalThis.window = nativeWindow
    globalThis.CloseEvent = nativeClose
  }
})
