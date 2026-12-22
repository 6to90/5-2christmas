import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Voice, cleanSignal, voiceCap } from '../src/voice.ts'

function setup() {
  const poses = new Map(), teams = new Map(), muted = new Set()
  for (let i = 1; i <= 12; i++) poses.set(i, { id: i, x: i === 12 ? 500 : i, z: 0 })
  const v = new Voice({ pose: id => poses.get(id), team: id => teams.get(id) ?? 0, muted: id => muted.has(id) })
  return { v, poses, teams, muted }
}
test('voice links only enabled, unmuted, near or same-team users and caps fan-out', () => {
  const { v, teams, muted } = setup()
  for (let i = 1; i <= 12; i++) v.enable(i, true, 0)
  assert.equal(v.canLink(1, 12), false)
  teams.set(1, 1); teams.set(12, 1)
  assert.equal(v.canLink(1, 12), true)
  assert.equal(v.peers(1)[0], 12, 'team mates come first')
  assert.equal(v.peers(1).length, voiceCap)
  muted.add(2)
  assert.equal(v.canLink(1, 2), false)
  v.enable(3, false, 0)
  assert.equal(v.canLink(1, 3), false)
  assert.equal(v.canLink(1, 1), false)
})
test('one-speaker floor: exclusive, released on leave, expiry and mode change', () => {
  const { v } = setup()
  v.enable(1, true, 0); v.enable(2, true, 0)
  assert.equal(typeof v.request(1, 0), 'string', 'no floor in free mode')
  v.setMode('one', 0)
  assert.equal(v.request(1, 0), true)
  assert.equal(typeof v.request(2, 1), 'string')
  v.leave(1, 2)
  assert.equal(v.speaker, 0)
  assert.equal(v.request(2, 3), true)
  v.tick(3 + 30001)
  assert.equal(v.speaker, 0)
  assert.equal(v.request(2, 40000), true)
  v.setMode('free', 40001)
  assert.equal(v.speaker, 0)
})
test('signal relay keeps only whitelisted fields and rejects junk', () => {
  assert.deepEqual(cleanSignal({ type: 'offer', sdp: 'v=0', gen: 2, evil: 'x' }), { type: 'offer', sdp: 'v=0', gen: 2 })
  assert.equal(cleanSignal({ type: 'offer', sdp: 'x'.repeat(3501) }), null)
  assert.equal(cleanSignal({ type: 'bye', sdp: 'v=0' }), null)
  assert.equal(cleanSignal([]), null)
  assert.deepEqual(cleanSignal({ candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0, extra: 1 }),
    { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0, gen: 0 })
})

test('linkable lists everyone permitted (uncapped) and drops muted users so established calls are revoked', () => {
  const { v, muted } = setup()
  for (let i = 1; i <= 11; i++) v.enable(i, true, 0)
  assert.equal(v.peers(1).length, voiceCap)
  assert.equal(v.linkable(1).length, 10)
  muted.add(5)
  assert.ok(!v.linkable(1).includes(5) && !v.linkable(5).includes(1))
})
