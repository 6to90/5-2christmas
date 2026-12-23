import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import {
  actions,
  boundary,
  ROADS,
  district,
  onIce,
  arrival,
  places,
  ORNAMENTS,
  resolve,
  height,
  stallSigns,
  counterAt,
  blocks,
  cabs,
} from '../src/world.ts'
import { encodeFrame, decodeFrame } from '../src/frames.ts'

test('26 → 40 preserves identities, sessions, events and constraints on restart', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE people(id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 26), name TEXT UNIQUE COLLATE NOCASE, invite TEXT UNIQUE, session TEXT UNIQUE, expires INTEGER);
    CREATE TABLE votes(id INTEGER REFERENCES people,category INTEGER,candidate INTEGER REFERENCES people,PRIMARY KEY(id,category));
    CREATE TABLE letters(id INTEGER PRIMARY KEY REFERENCES people,icon INTEGER,message TEXT);
    CREATE TABLE memories(id INTEGER PRIMARY KEY REFERENCES people,title TEXT,story TEXT);
    INSERT INTO people VALUES (26,'snow','invite','session',123);
    INSERT INTO votes VALUES (26,0,26);
    INSERT INTO letters VALUES(26,1,'letter');
    INSERT INTO memories VALUES(26,'title','story');`)
  initialize(db)
  initialize(db)
  assert.deepEqual(
    {
      ...db.prepare('SELECT * FROM people JOIN votes USING(id) JOIN letters USING(id) JOIN memories USING(id)').get(),
    },
    {
      id: 26,
      name: 'snow',
      invite: 'invite',
      session: 'session',
      expires: 123,
      category: 0,
      candidate: 26,
      icon: 1,
      message: 'letter',
      title: 'title',
      story: 'story',
    },
  )
  const insert = db.prepare('INSERT INTO people(name) VALUES(?)')
  for (let i = 27; i <= 40; i++) assert.equal(insert.run('n' + i).lastInsertRowid, i)
  assert.throws(() => insert.run('n41'), /CHECK/)
  assert.throws(() => db.exec('INSERT INTO votes VALUES(26,1,41)'), /FOREIGN KEY/)
  db.close()
})
test('40 complete poses fit in 402 bytes at original precision', () => {
  const poses = Array.from({ length: 40 }, (_, i) => ({
    id: i + 1,
    x: -205,
    y: 13.21,
    z: 205,
    yaw: -3.14,
    state: actions[i % actions.length],
  }))
  const frame = encodeFrame(205.66, poses)
  assert.equal(frame.length, 402)
  assert.deepEqual(decodeFrame(Buffer.from(frame)), { train: 205.66, poses })
})
test('40 distinct landing places per landmark, 48 usable counters, solid shops and cabs', () => {
  assert.equal(ORNAMENTS.length, 40)
  for (let i = 1; i < places.length; i++) {
    const positions = []
    for (let j = 0; j < 40; j++) {
      const slot = arrival(i, positions)
      assert.ok(positions.every((p) => Math.hypot(p.x - slot.x, p.z - slot.z) > 0.92))
      assert.deepEqual(resolve(slot.x, slot.z, height(slot.x, slot.z)), [slot.x, slot.z])
      positions.push(slot)
    }
  }
  assert.equal(stallSigns.length, 48)
  for (const [i, s] of stallSigns.entries()) {
    const x = s.x + Math.sin(s.yaw) * (s.s + 1.2),
      z = s.z + Math.cos(s.yaw) * (s.s + 1.2)
    assert.deepEqual(resolve(x, z, height(x, z)), [x, z])
    assert.equal(counterAt(x, z), i)
  }
  for (const { x, y, z } of [...blocks, ...cabs]) assert.notDeepEqual(resolve(x, z, y), [x, z])
})

test('Continuous walkway from Midtown to Winter Village with through lanes and a loop on both sides', () => {
  function walk(ax, az, bx, bz) {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) * 4)
    for (let i = 0; i <= steps; i++) {
      const x = ax + ((bx - ax) * i) / steps,
        z = az + ((bz - az) * i) / steps
      assert.deepEqual(boundary(x, z), [x, z])
      assert.deepEqual(resolve(x, z, height(x, z)), [x, z])
    }
  }
  const path = ROADS.market.pts
  for (let i = 1; i < path.length; i++) walk(...path[i - 1], ...path[i])
  for (let i = -9; i <= 9; i++) walk(district.x + i, 175, district.x + i, 268)
  for (const side of [-1, 1]) {
    for (const offset of [26, 50]) {
      const x = district.x + side * offset
      walk(10, 205, x, 205)
      walk(x, 205, x, 270)
      walk(x, 270, 10, 270)
    }
  }
  assert.ok(onIce(10, 235))
  assert.deepEqual(boundary(10, 301), [10, 296])
  assert.deepEqual(boundary(0, -210), [0, -205])
})
