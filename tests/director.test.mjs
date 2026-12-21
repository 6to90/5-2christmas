import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { Festival } from '../src/festival-server.ts'
import { itinerary, raceGates } from '../src/festival.ts'
import { letterCommand, letterRecords } from '../src/letters.ts'

function setup(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  initialize(db)
  db.exec("INSERT INTO people(name) VALUES('Host'),('Snow'),('Star')")
  const peers = [1, 2, 3].map(id => ({ id, x: 0, y: 0, z: 0, yaw: 0, state: 'idle' }))
  let game = new Festival(db)
  let time = 1000000
  const view = () => game.view(time)(2, false)
  const send = (i, msg) => game.command(peers[i - 1], i === 1, msg, time, peers, () => {})
  const admin = (action, fields = {}) => send(1, { type: 'admin', action, ...fields })
  return {
    db, peers, view, send, admin,
    get game() { return game },
    now: () => time,
    restart() { game = new Festival(db) },
    direct: (value, fields) => admin('director', { value, revision: game.director.revision, ...fields }),
    advance(ms) { time += ms; return game.tick(time, peers, () => {}) },
  }
}

test('calendar rejects stale commands and persists paused countdown, scores and answer deadlines', t => {
  const ctx = setup(t)
  const { now, direct, view, send, admin, advance } = ctx
  const steps = [{ kind: 'quiz', title: '퀴즈', seconds: 120 }]
  assert.equal(typeof direct('save', { steps, starts: now() - 1, automatic: true }), 'string')
  assert.equal(direct('save', { steps, starts: now() + 60000, automatic: true }), true)
  assert.match(view().director.notice, /1분/)
  advance(50000)
  assert.match(view().director.notice, /10초/)
  advance(10000)
  assert.equal(view().director.phase, 'running')
  assert.equal(send(2, { type: 'festival', action: 'join' }), true)
  assert.equal(admin('start'), true)
  advance(2000)
  const remaining = view().director.ends - now()
  assert.equal(direct('pause'), true)
  const revision = view().director.revision
  ctx.restart()
  advance(90000)
  assert.equal(view().event.phase, 'countdown')
  assert.equal(ctx.game.frozen(2), true)
  assert.equal(direct('extend', { seconds: 60 }), true)
  assert.equal(typeof direct('extend', { seconds: 60, revision }), 'string')
  assert.equal(direct('resume'), true)
  assert.equal(view().director.ends - now(), remaining + 60000)
  assert.equal(view().event.ends - now(), 3000)
  advance(3000)
  const q = view().event.question
  assert.equal(q.answer, undefined)
  const answer = { type: 'festival', action: 'answer', question: q.id, answer: 2 }
  assert.equal(send(2, answer), true)
  ctx.restart()
  assert.equal(typeof send(2, answer), 'string')
  assert.equal(view().event.scores[0].score, 1)
  assert.equal(admin('pause'), true)
  advance(20000)
  assert.equal(view().event.question.id, q.id)
  assert.equal(admin('resume'), true)
  advance(18000)
  assert.equal(view().event.previous.correct, q.choices[2])
  assert.equal(typeof send(2, answer), 'string')
  assert.equal(direct('cancel'), true)
  ctx.restart()
  assert.equal(view().director.phase, 'cancelled')
  assert.equal(view().event.phase, 'cancelled')
})

test('candidate lists, joint result snapshots, manual entrance, one award and deferred unlock survive restarts', t => {
  const ctx = setup(t)
  const { admin, direct, db, send, view, now, advance } = ctx
  const present = value => admin('ceremony', { index: 8, value, manual: true })
  assert.equal(typeof send(2, { type: 'admin', action: 'director', value: 'start', revision: 0 }), 'string')
  assert.equal(typeof send(2, { type: 'admin', action: 'unlock', value: 'open' }), 'string')
  assert.equal(admin('category', { index: 8, name: '빛나는 별', candidates: [2, 3] }), true)
  assert.equal(admin('voting', { value: 'open' }), true)
  assert.equal(ctx.game.vote(1, 8, 1), 0)
  assert.equal(ctx.game.vote(1, 8, 3), 1)
  assert.equal(ctx.game.vote(2, 8, 2), 1)
  assert.equal(ctx.game.vote(1, 8, 2), 0)
  assert.equal(admin('voting', { value: 'ended' }), true)
  assert.equal(ctx.game.vote(3, 8, 3), 0)
  db.exec('INSERT INTO extra_votes VALUES(3,8,2)')
  ctx.restart()
  assert.equal(view().categories[8].name, '빛나는 별')
  assert.equal(present('intro'), true)
  assert.equal(present('nominees'), true)
  assert.deepEqual(view().ceremony.nominees, [2, 3])
  assert.equal(present('reveal'), true)
  advance(4999)
  ctx.restart()
  assert.deepEqual(view().ceremony.winners, [])
  assert.equal(view().snapshot, undefined)
  advance(1)
  assert.deepEqual(view().ceremony.winners, [2, 3])
  assert.deepEqual(view().trophies, [])
  assert.equal(present('entrance'), true)
  assert.equal(present('trophy'), true)
  assert.equal(typeof present('trophy'), 'string')
  assert.equal(typeof present('intro'), 'string')
  ctx.restart()
  assert.equal(view().trophies.length, 2)
  assert.equal(admin('unlock', { value: 'schedule', at: now() + 2000 }), true)
  advance(3000)
  assert.equal(ctx.game.unlocked, false)
  assert.equal(admin('unlock', { value: 'delay' }), true)
  assert.equal(present('finale'), true)
  assert.equal(present('end'), true)
  assert.equal(admin('unlock', { value: 'schedule', at: now() + 1000 }), true)
  ctx.restart()
  assert.equal(advance(1000), true)
  assert.equal(ctx.game.unlocked, true)
  ctx.restart()
  assert.equal(ctx.game.unlocked, true)
  assert.equal(typeof admin('unlock', { value: 'delay' }), 'string')
  assert.equal(direct('start'), true)
})

test('short automatic festival runs all slots with isolated participants, voting, awards, mail and finale', t => {
  const ctx = setup(t)
  const { direct, view, send, peers, db, now, advance } = ctx
  const steps = itinerary.map(s => ({ ...s, seconds: s.kind === 'awards' ? 250 : 20 }))
  assert.equal(direct('save', { starts: now() + 1000, steps, automatic: true }), true)
  assert.equal(letterCommand(db, 2, false, { type: 'letter', index: 2, recipient: 3, message: '즐거운 축제' }, false), true)
  const ran = new Set()
  const phases = new Set()
  let slot = -1
  for (let i = 0; i < 500; i++) {
    advance(1000)
    const { director, event, ceremony } = view()
    if (director.phase === 'completed') break
    const { kind } = steps[director.index]
    phases.add(ceremony.phase)
    if (slot !== director.index) {
      slot = director.index
      if (event?.phase === 'lobby') {
        for (const p of peers.slice(1)) {
          if (kind === 'race') Object.assign(p, { state: 'drive', x: raceGates[0][0], z: raceGates[0][1] })
          else p.state = 'idle'
          assert.equal(send(p.id, { type: 'festival', action: 'join' }), true)
        }
      }
      if (kind === 'vote') {
        for (let n = 0; n < 8; n++) assert.equal(ctx.game.vote(2, n, 3), 1)
      }
      if (kind === 'close') assert.equal(ctx.game.vote(3, 0, 2), 0)
      if (kind === 'awards') ctx.restart()
      if (kind === 'unlock') assert.equal(letterRecords(db, ctx.game.unlocked)(3).direct[0].message, '즐거운 축제')
    }
    if (event?.phase === 'running') ran.add(event.kind)
  }
  ctx.restart()
  assert.equal(view().director.phase, 'completed')
  assert.equal(view().ceremony.phase, 'ended')
  assert.deepEqual([...ran], ['snow', 'race', 'treasure', 'quiz', 'dance'])
  assert.deepEqual([...phases], ['idle', 'opening', 'intro', 'nominees', 'countdown', 'winner', 'finale', 'ended'])
  assert.equal(view().trophies.length, 8)
  assert.equal(view().unlocked, true)
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(), undefined)
})
