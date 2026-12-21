import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { enter, launch } from './fixture.mjs'
import { decodeFrame } from '../src/frames.ts'
import { danceFloor, treasures } from '../src/festival.ts'
import { parking } from '../src/vehicles.ts'

async function waitFor(check) {
  const deadline = performance.now() + 8000
  while (!check()) {
    if (performance.now() >= deadline) assert.fail(String(check))
    await delay(35)
  }
}

test('two peers share the fleet, moderated wall, edited letters, treasure, quiz and dance', { timeout: 65000 }, async t => {
  const { origin, stop } = await launch(3194)
  const peers = []
  t.after(async () => {
    peers.forEach(p => p.ws.terminate())
    await stop()
  })
  async function connect(i) {
    const { cookie, id } = await enter(origin, i)
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/live', { origin, headers: { cookie } })
    const p = { id, ws, errors: 0, send: m => ws.send(JSON.stringify(m)) }
    ws.on('message', (buf, binary) => {
      if (binary) p.poses = decodeFrame(buf).poses
      else {
        const m = JSON.parse(buf)
        if (m.error) p.errors++
        Object.assign(p, {
          vehicles: m.vehicles ?? p.vehicles, view: m.festival ?? p.view, records: m.records ?? p.records,
          review: m.review ?? p.review, staff: m.staff ?? p.staff,
        })
      }
    })
    peers.push(p)
    await once(ws, 'open')
    return p
  }
  const host = await connect(0), guest = await connect(1)
  const pose = (p, id = p.id) => p.poses?.find(v => v.id === id)
  const within = (p, target, radius) => {
    const at = pose(p)
    return at && Math.hypot(at.x - target.x, at.z - target.z) < radius
  }
  async function walkTo(p, target, radius = 2.7) {
    const deadline = performance.now() + 8000
    while (!within(p, target, radius)) {
      assert.ok(performance.now() < deadline, `Could not walk to ${JSON.stringify(target)}`)
      const at = pose(p), x = target.x - at.x, z = target.z - at.z
      const length = Math.hypot(x, z)
      p.send({ type: 'input', x: x / length, z: z / length, run: true, jump: false })
      await delay(66)
    }
    p.send({ type: 'input', x: 0, z: 0, run: false, jump: false })
  }
  const admin = (action, fields = {}) => host.send({ type: 'admin', action, ...fields })
  const act = (p, action, fields = {}) => p.send({ type: 'festival', action, ...fields })
  const ready = kind => waitFor(() => guest.view?.event?.kind === kind && guest.view.event.phase === 'lobby')
  const join = async () => {
    act(guest, 'join')
    await waitFor(() => guest.view.event.scores.some(s => s.id === guest.id))
  }
  const running = () => waitFor(() => guest.view?.event?.phase === 'running')
  const finished = () => waitFor(() => guest.view?.event?.phase === 'finished')
  await waitFor(() => guest.view && host.view?.admin && guest.poses?.length === 2)

  for (const p of peers) p.send({ type: 'travel', index: 14 })
  await waitFor(() => pose(guest)?.x > 81 && pose(host)?.x > 81)
  await walkTo(host, parking[0])
  await walkTo(guest, parking[0])
  host.send({ type: 'vehicle', index: 0 })
  await waitFor(() => guest.vehicles?.[0].driver === host.id && pose(guest, host.id)?.state === 'drive')
  guest.send({ type: 'vehicle', index: 0 })
  await waitFor(() => guest.errors === 1)
  const parkedZ = guest.vehicles[0].z
  for (let i = 0; i < 12; i++) {
    host.send({ type: 'drive', x: 0, z: 1, brake: false })
    await delay(66)
  }
  await waitFor(() => guest.vehicles[0].z > parkedZ + 1.3)
  host.send({ type: 'vehicle', recover: true })
  await waitFor(() => guest.vehicles[0].driver === 0 && pose(guest, host.id)?.state === 'idle')
  for (const i of [3, 6]) {
    await walkTo(guest, parking[i])
    guest.send({ type: 'vehicle', index: i })
    await waitFor(() => host.vehicles[i].driver === guest.id)
    const z = host.vehicles[i].z
    for (let j = 0; j < 10; j++) {
      guest.send({ type: 'drive', x: 0.1, z: 1, brake: false })
      await delay(66)
    }
    await waitFor(() => host.vehicles[i].z > z + 0.9)
    guest.send({ type: 'vehicle', recover: true })
    await waitFor(() => host.vehicles[i].driver === 0)
  }

  guest.send({ type: 'wall', action: 'write', text: '가나다', anonymous: true })
  await waitFor(() => host.view.moderation.wall.length === 1)
  assert.equal(host.view.wall.length, 0)
  admin('approveWall', { index: host.view.moderation.wall[0].id })
  await waitFor(() => host.view.wall.length === 1)
  assert.equal(host.view.wall[0].author, '익명')
  guest.send({ type: 'letter', index: 2, message: '첫 편지' })
  await waitFor(() => host.records?.letters[0]?.icon === 2)
  assert.equal(host.records.letters[0].message, undefined)
  assert.deepEqual(host.view.moderation.letters, [])
  admin('unlock', { value: 'open' })
  await waitFor(() => host.records?.letters[0]?.message === '첫 편지')
  guest.send({ type: 'letter', index: 4, message: '수정한 편지' })
  await waitFor(() => host.records?.letters[0]?.message === '수정한 편지')
  assert.equal(host.records.letters.length, 1)

  admin('lobby', { kind: 'treasure' })
  await ready('treasure')
  await join()
  admin('start')
  await running()
  guest.send({ type: 'travel', index: 13 })
  await waitFor(() => pose(guest).x > 106)
  await walkTo(guest, treasures[0], 2.3)
  act(guest, 'collect', { index: 0 })
  await waitFor(() => guest.view.event.scores[0].score === 1)
  admin('stop')
  await finished()
  assert.deepEqual(guest.view.badges, ['treasure'])

  admin('lobby', { kind: 'quiz' })
  await ready('quiz')
  await join()
  admin('start')
  await running()
  const question = guest.view.event.question
  assert.equal(question.choices.length, 4)
  assert.equal('answer' in question, false)
  act(guest, 'answer', { question: question.id, answer: 2 })
  await waitFor(() => host.view.event.scores[0].score === 1)
  admin('stop')
  await finished()
  admin('lobby', { kind: 'dance' })
  await ready('dance')
  await join()
  admin('start')
  await running()
  await walkTo(guest, danceFloor)
  act(guest, 'dance', { index: 1 })
  await waitFor(() => pose(host, guest.id)?.state === 'danceSpin')
  assert.equal(guest.errors, 1)

  const recipient = await connect(2)
  const message = '개인 편지 신고 검증'
  guest.send({ type: 'letter', index: 4, recipient: recipient.id, message })
  await waitFor(() => recipient.records?.direct[0]?.message === message)
  recipient.send({ type: 'letter', action: 'report', index: guest.id, recipient: recipient.id, message })
  await waitFor(() => host.view.moderation.letters.length === 1)
  assert.ok(!JSON.stringify([host.records, host.view]).includes(message))
  const index = host.view.moderation.letters[0].id
  admin('reviewLetter', { index })
  await waitFor(() => host.review === message && host.staff.audit.some(row =>
    row.command === 'reviewLetter' && row.target === guest.id && !row.failure))
  assert.ok(!JSON.stringify(host.staff).includes(message))
  admin('deleteLetter', { index })
  await waitFor(() => recipient.records.direct.length === 0)
})
