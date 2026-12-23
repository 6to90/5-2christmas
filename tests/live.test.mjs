import { decodeFrame } from '../src/frames.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { launch, invites } from './fixture.mjs'
import { getSpawns, places, resolve, height, blocked, hallAt } from '../src/world.ts'
import { input, movement } from '../src/input.ts'

test('spawn, travel, collision and direction', () => {
  const spawns = getSpawns()
  assert.equal(spawns.length, 40)
  assert.equal(places.length, 23)
  assert.match(places[19].name, /Fifth Avenue/)
  assert.deepEqual(places.slice(20).map(p => p.name), ['센트럴 파크', '크리스마스 카페', '갤럭시 레이싱 서킷'])
  for (const { x, z } of [...spawns, ...places]) assert.deepEqual(resolve(x, z, height(x, z)), [x, z])
  assert.ok(blocked(0, 0, 2))
  const wall = hallAt(12, 0)
  assert.ok(blocked(wall.x, wall.z, 2))
  assert.ok(!blocked(45, -36, 1))
  input.joyY = 1
  assert.equal(movement().z, -1)
  input.joyX = 1
  assert.ok(Math.hypot(movement().x, movement().z) <= 1)
})
async function until(check, ms = 5000) {
  const end = performance.now() + ms
  while (!check()) {
    if (performance.now() > end) assert.fail('timeout ' + check)
    await delay(12)
  }
}
test('single room integration', { timeout: 60000 }, async (t) => {
  const { origin, stop, child } = await launch(3188)
  const peers = []
  t.after(async () => {
    for (const c of peers) c.ws.terminate()
    await stop()
  })
  const login = (name, code, from = origin) =>
    fetch(origin + '/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: from },
      body: JSON.stringify({ name, code }),
    })
  const connect = async (cookie) => {
    const ws = new WebSocket(origin.replace('http', 'ws') + '/live', { origin, headers: { cookie } })
    const peer = { ws, cookie, send: (m) => ws.send(JSON.stringify(m)), errors: 0, poses: [] }
    ws.on('message', (buf, binary) => {
      const m = binary ? decodeFrame(buf) : JSON.parse(buf)
      if (m.error) peer.errors++
      if (m.poses) peer.poses = m.poses
      if (m.records) peer.records = m.records
      if (m.festival) peer.festival = m.festival
      if (m.vehicles) peer.vehicles = m.vehicles
    })
    await once(ws, 'open')
    return peer
  }
  assert.equal((await login('a', invites[0], 'https://invalid.example')).status, 403)
  assert.equal((await login('a'.repeat(21), invites[0])).status, 400)
  const unauth = new WebSocket(origin.replace('http', 'ws') + '/live', { origin })
  const [err] = await once(unauth, 'error')
  assert.match(err.message, /403/)
  for (const n of [2, 5, 10, 26, 32, 40]) {
    while (peers.length < n) {
      const i = peers.length
      const res = await login('guest' + i, invites[i])
      assert.equal(res.status, 201)
      const cookie = res.headers.get('set-cookie')
      assert.match(cookie, /HttpOnly; SameSite=Strict/)
      peers.push(await connect(cookie.split(';')[0]))
      if (!i) {
        assert.equal((await login('Guest0', invites[1])).status, 409)
        assert.equal((await login('other', invites[0])).status, 409)
      }
    }
    const first = peers[0],
      last = peers.at(-1)
    await until(() => peers.every((p) => p.poses.length === n))
    const self = () => last.poses.find((p) => p.id === 1)
    if (n === 2) {
      first.send({ type: 'input', x: 999, z: 0, run: true, jump: false })
      first.send({ type: 'vote', index: 0, candidate: 33 })
      first.send({ type: 'memory', title: 'x'.repeat(31), story: 'test' })
      first.send({ type: 'letter', id: 2, index: 0, message: 'test' })
      first.send({ type: 'letter', index: 5, message: '   \n  ' })
      first.send({ type: 'ride' })
      await until(() => first.errors === 6)
      assert.equal(self().z, 22)
      last.send({ type: 'admin', action: 'voting', value: 'open' })
      await until(() => last.errors === 1)
      assert.equal(last.festival?.moderation, undefined)
      first.send({ type: 'admin', action: 'voting', value: 'open' })
      await until(() => last.festival?.voting === 'open')
    }
    const z = self().z,
      start = performance.now()
    const move = { type: 'input', x: 0, z: -1, run: true, jump: true }
    for (const c of peers) c.send(move)
    await until(() => self().state === 'jump' && self().y > 0)
    const ms = Math.round(performance.now() - start)
    for (let i = 0; i < 9; i++) {
      for (const c of peers) c.send({ ...move, jump: false })
      await delay(66)
    }
    for (const c of peers) c.send({ ...move, z: 0, jump: false })
    await until(() => self().state === 'idle')
    assert.ok(z - self().z < 11 && self().z >= 5.54)
    assert.equal(first.poses.find((p) => p.id === 1).z, self().z)
    if (n === 2) assert.ok(self().z < z)
    for (const c of peers) {
      c.send({ type: 'letter', index: 2, message: '안녕' })
      c.send({ type: 'memory', title: '행사', story: '좋았다' })
    }
    await until(() =>
      peers.every(
        (c) => c.records && !c.records.voted.length && c.records.letters.length === n && c.records.memories.length === n,
      ),
    )
    const errors = first.errors
    first.send({ type: 'vote', index: 0, candidate: 2 })
    await until(() => first.errors > errors)
    assert.equal(first.records.ranks.length, 0)
    first.send({ type: 'wave' })
    await until(() => self().state === 'wave')
    const usage = execFileSync('ps', ['-o', 'rss=,%cpu=', '-p', String(child.pid)], { encoding: 'utf8' }).trim()
    console.log({ clients: n, inputToPeerMs: ms, rssKiB_cpuPercent: usage })
    last.ws.close()
    await until(() => first.poses.length === n - 1)
    peers[n - 1] = await connect(last.cookie)
    await until(() => first.poses.length === n && !!peers[n - 1].records)
    await delay(1850)
  }
  const p = peers[0]
  for (const index of [8, 2, 3, 4, 5, 1, 6, 7, 9, 10, 11, 12, 0]) {
    p.send({ type: 'travel', index })
    const dest = places[index]
    await until(() => peers[1].poses.some((v) => v.id === 1 && Math.hypot(v.x - dest.x, v.z - dest.z) < 0.1))
    await delay(810)
  }
  const replacement = await connect(p.cookie)
  await until(() => p.ws.readyState === 3)
  peers[0] = replacement
  await until(() => replacement.poses.length === 40)
  replacement.send({ type: 'admin', action: 'voting', value: 'ended' })
  await until(() => peers[1].festival?.voting === 'ended')
  const priorErrors = peers[1].errors
  peers[1].send({ type: 'admin', action: 'externalWinners', index: 0, winners: [2] })
  await until(() => peers[1].errors > priorErrors)
  replacement.send({ type: 'admin', action: 'externalWinners', index: 0, winners: [1] })
  await until(() => replacement.festival?.moderation?.awardWinners?.[0]?.includes(1))
  assert.equal(peers[1].festival.moderation, undefined)
  assert.deepEqual(peers[1].records.ranks, [])
  replacement.send({ type: 'admin', action: 'ceremony', value: 'intro', index: 0 })
  await until(() => peers[1].festival?.ceremony.phase === 'intro')
  replacement.send({ type: 'admin', action: 'ceremony', value: 'nominees' })
  await until(() => peers[1].festival?.ceremony.phase === 'nominees')
  replacement.send({ type: 'admin', action: 'ceremony', value: 'reveal' })
  await until(() => peers[1].festival?.ceremony.phase === 'countdown')
  assert.deepEqual(peers[1].records.ranks, [])
  await until(() => peers[1].festival?.ceremony.phase === 'winner', 7000)
  assert.deepEqual(peers[1].festival.trophies, [{ id: 1, category: 0 }])
  assert.deepEqual(peers[1].records.ranks, [{ candidate: 1, category: 0 }])
})

test('temporary SQLite restart and full station ride', { timeout: 90000 }, async (t) => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const dir = await mkdtemp(tmpdir() + '/village-')
  const file = dir + '/test.sqlite'
  let server = await launch(3189, file)
  const { origin } = server
  let ws
  t.after(async () => {
    ws?.terminate()
    await server.stop()
    await rm(dir, { recursive: true })
  })
  const res = await fetch(origin + '/session', {
    method: 'POST',
    headers: { Origin: origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: '기차', code: invites[0] }),
  })
  assert.equal(res.status, 201)
  const cookie = res.headers.get('set-cookie').split(';')[0]
  let state = {},
    records
  async function open() {
    ws = new WebSocket(origin.replace('http', 'ws') + '/live', { origin, headers: { cookie } })
    ws.on('message', (data, binary) => {
      const m = binary ? decodeFrame(data) : JSON.parse(data)
      if (m.poses) state = m.poses[0]
      if (m.records) records = m.records
    })
    await once(ws, 'open')
  }
  await open()
  ws.send(JSON.stringify({ type: 'letter', index: 5, message: '저장' }))
  await until(() => records?.letters.length === 1)
  ws.close()
  await once(ws, 'close')
  await server.stop()
  server = await launch(3189, file)
  records = undefined
  await open()
  await until(() => records?.letters[0]?.message === '저장')
  assert.equal(records.letters[0].icon, 5)
  assert.equal(records.people.find(person => person.id === records.letters[0].id).name, '기차')
  ws.send(JSON.stringify({ type: 'travel', index: 5 }))
  await until(() => state.x === -62)
  ws.send(JSON.stringify({ type: 'ride' }))
  await until(() => state.state === 'ride', 38000)
  await until(() => state.z <= -80, 24000)
  await until(() => state.state === 'idle' && state.z === -48, 30000)
})

test('invalid payloads, rate limits and sessions', async (t) => {
  const { origin, stop } = await launch(3190, ':memory:', 5000)
  t.after(stop)
  const post = (body) =>
    fetch(origin + '/session', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body,
    })
  assert.equal((await post('{')).status, 400)
  assert.equal((await post('x'.repeat(1025))).status, 413)
  const res = await post(JSON.stringify({ name: '만료검사', code: invites[0] }))
  assert.equal(res.status, 201)
  const cookie = res.headers.get('set-cookie').split(';')[0]
  const open = async () => {
    const ws = new WebSocket(origin.replace('http', 'ws') + '/live', { origin, headers: { cookie } })
    await once(ws, 'open')
    return ws
  }
  const big = await open()
  big.send('x'.repeat(4097))
  assert.equal((await once(big, 'close'))[0], 1009)
  const burst = await open()
  for (let i = 0; i < 45; i++) burst.send('{}')
  assert.equal((await once(burst, 'close'))[0], 1008)
  for (let i = 0; i < 87; i++) await post('{}')
  assert.equal((await post('{}')).status, 429)
  assert.equal((await fetch(origin + '/session', { headers: { cookie } })).ok, true)
})

test('authenticated websocket tickets are short-lived and single-use', async (t) => {
  const { origin, stop } = await launch(3191)
  t.after(stop)
  const login = await fetch(origin + '/session', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '티켓검사' }),
  })
  assert.equal(login.status, 201)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const session = await fetch(origin + '/session', { headers: { cookie } })
  const { ticket } = await session.json()
  assert.match(ticket, /^[\w-]{43}$/)

  const url = origin.replace('http', 'ws') + '/live?ticket=' + encodeURIComponent(ticket)
  const ws = new WebSocket(url, { origin })
  await once(ws, 'open')
  ws.close()
  await once(ws, 'close')

  const reused = new WebSocket(url, { origin })
  const [error] = await once(reused, 'error')
  assert.match(error.message, /403/)
})
