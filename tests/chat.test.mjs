import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { Festival } from '../src/festival-server.ts'

test('chat channels: near range, team membership, staff-only and admin notices', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  initialize(db)
  db.exec("INSERT INTO people (name) VALUES ('Teacher'),('Star'),('Snow')")
  const f = new Festival(db)
  const poses = [[0, 0], [5, 0], [200, 0]].map(([x, z], i) => ({ id: i + 1, x, y: 0, z, yaw: 0, state: 'idle' }))
  let now = 100000
  const send = (id, msg) => { now += 3000; return f.command(poses[id - 1], id === 1, msg, now, poses, () => {}) }
  const view = id => f.view(now)(id, id === 1, poses[id - 1]).chat.map(c => c.text)
  assert.equal(send(2, { type: 'chat', channel: 'all', text: 'all' }), true)
  assert.equal(send(2, { type: 'chat', channel: 'near', text: 'near' }), true)
  assert.equal(typeof send(2, { type: 'chat', channel: 'team', text: 'team' }), 'string')
  assert.equal(typeof send(2, { type: 'chat', channel: 'staff', text: 'x' }), 'string')
  assert.equal(typeof send(2, { type: 'admin', action: 'staffChat', text: 'x' }), 'string')
  assert.equal(send(1, { type: 'admin', action: 'staffChat', text: 'staff' }), true)
  assert.equal(send(1, { type: 'admin', action: 'announce', text: 'notice' }), true)
  assert.deepEqual(view(2), ['all', 'near', 'notice'])
  assert.deepEqual(view(3), ['all', 'notice'])
  assert.deepEqual(view(1), ['all', 'near', 'staff', 'notice'])
})
