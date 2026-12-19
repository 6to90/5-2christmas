import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { Festival } from '../src/festival-server.ts'
import { arena, raceGates, raceLaps, treasures } from '../src/festival.ts'
import { clearVehicle, Fleet } from '../src/vehicles.ts'
import { blocked, height, ROADS, TRAIN_DWELL, TRAIN_PERIOD, TRAIN_STOP, trainDistance } from '../src/world.ts'

function setup(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  initialize(db)
  db.exec("INSERT INTO people (name) VALUES ('Teacher'),('Star'),('Snow')")
  const f = new Festival(db)
  const poses = [1, 2, 3].map(id => ({ id, x: 0, y: 0, z: 0, yaw: 0, state: 'idle' }))
  let now = 100000
  const effects = []
  const send = (id, msg) => f.command(poses[id - 1], id === 1, msg, now, poses, effect => effects.push(effect))
  const step = ms => { now += ms; f.tick(now, poses, () => {}) }
  const view = id => f.view(now)(id, id === 1)
  const start = (kind, ids = [2, 3]) => {
    assert.equal(send(1, { type: 'admin', action: 'lobby', kind }), true)
    step(500)
    for (const id of ids) assert.equal(send(id, { type: 'festival', action: 'join' }), true)
    assert.equal(send(1, { type: 'admin', action: 'start' }), true)
    step(5000)
  }
  return { db, f, poses, send, step, view, start, effects }
}

test('old three-category ballots survive the eight-category migration', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  initialize(db)
  db.exec(`INSERT INTO people(name) VALUES ('Star'),('Snow');
    DROP TABLE votes;
    CREATE TABLE votes(id INTEGER REFERENCES people, category INTEGER CHECK(category BETWEEN 0 AND 2),
      candidate INTEGER REFERENCES people, PRIMARY KEY(id,category));
    INSERT INTO votes VALUES(1,2,2);`)
  initialize(db)
  initialize(db)
  assert.deepEqual({ ...db.prepare('SELECT * FROM votes').get() }, { id: 1, category: 2, candidate: 2 })
  db.exec('INSERT INTO votes VALUES(1,7,2)')
  assert.throws(() => db.exec('INSERT INTO votes VALUES(1,7,1)'), /UNIQUE/)
  assert.throws(() => db.exec('INSERT INTO votes VALUES(1,8,1)'), /CHECK/)
})

test('drivable parking and circuit, exclusive occupancy, recovery and train dwell', () => {
  const fleet = new Fleet()
  const points = ROADS.circuit.pts
  for (const v of fleet.vehicles) assert.ok(clearVehicle(v, v.x, v.z, v.yaw, fleet.vehicles))
  for (const [i, [x, z]] of points.slice(0, -1).entries()) {
    const [nx, nz] = points[i + 1]
    assert.ok(clearVehicle(fleet.vehicles[0], x, z, Math.atan2(nx - x, nz - z), []))
  }
  for (const index of [0, 3, 6]) {
    const v = fleet.vehicles[index]
    const p = { id: 1, x: v.x, z: v.z, y: height(v.x, v.z), yaw: 0, state: 'idle' }
    assert.equal(fleet.board(p, index), true)
    assert.equal(fleet.board({ ...p, id: 2 }, index), false)
    for (let i = 0; i < 20; i++) fleet.step(v, p, 1, 0.25, false, 1 / 30)
    assert.equal(p.state, 'drive')
    assert.ok(v.speed >= 2, 'vehicle can leave its parking bay')
    assert.equal(fleet.leave(p, false), false)
    assert.equal(fleet.leave(p, true), true)
    assert.equal(v.driver, 0)
    assert.ok(!blocked(p.x, p.z, p.y))
  }
  assert.equal(trainDistance(0), TRAIN_STOP)
  assert.equal(trainDistance(TRAIN_DWELL / 2), TRAIN_STOP)
  assert.ok(trainDistance(TRAIN_DWELL + 1) > TRAIN_STOP)
  assert.equal(trainDistance(TRAIN_PERIOD + 0.1), TRAIN_STOP)
})

test('race requires ordered drivable gates and persists a two-lap finish', t => {
  const { db, poses, start, step, view } = setup(t)
  const racer = poses[1]
  const [x, z] = raceGates[0]
  Object.assign(racer, { x, z, state: 'drive' })
  start('race', [2])
  const [ax, az] = raceGates[3]
  Object.assign(racer, { x: ax, z: az })
  step(100)
  assert.equal(view(2).event.scores[0].checkpoint, 1)
  assert.ok(view(2).event.dispute)
  Object.assign(racer, { x, z })
  step(100)
  const fleet = new Fleet()
  const car = fleet.vehicles[0]
  const route = ROADS.circuit.pts.slice(0, -1)
  const [nx, nz] = route[1]
  Object.assign(car, { x, z, yaw: Math.atan2(nx - x, nz - z), driver: racer.id })
  let waypoint = 1
  for (let i = 0; i < 3600 && view(2).event.phase === 'running'; i++) {
    if (Math.hypot(route[waypoint][0] - car.x, route[waypoint][1] - car.z) < 1.6) {
      waypoint = (waypoint + 1) % route.length
    }
    const [tx, tz] = route[waypoint]
    const desired = Math.atan2(tx - car.x, tz - car.z) - car.yaw
    const steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(desired), Math.cos(desired)) * 3.8))
    fleet.step(car, racer, 0.43, steer, false, 0.033)
    step(33)
  }
  const event = view(2).event
  assert.equal(event.phase, 'finished')
  assert.deepEqual(event.winners, [2])
  assert.equal(event.scores[0].lap, raceLaps)
  assert.ok(event.scores[0].finish > 30000)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM race_records').get().n, 1)
})

test('team hits, personal treasures, and quiz scoring use server phase and player state', t => {
  const { start, send, step, view, poses, effects } = setup(t)
  start('teams')
  step(2100)
  Object.assign(poses[1], { x: arena.x - 3, z: arena.z, y: 0 })
  Object.assign(poses[2], { x: arena.x + 3, z: arena.z, y: 0 })
  for (let i = 0; i < 3; i++) {
    assert.equal(send(2, { type: 'festival', action: 'throw', yaw: Math.PI / 2 }), true)
    step(710)
  }
  assert.deepEqual(view(2).event.teamScore, [1, 0])
  assert.equal(view(2).event.scores[1].health, 3)
  assert.equal(effects.length, 3)
  assert.equal(send(1, { type: 'admin', action: 'stop' }), true)
  assert.deepEqual(view(3).event.winners, [2])

  step(500)
  start('treasure')
  assert.equal(typeof send(2, { type: 'festival', action: 'collect', index: 0 }), 'string')
  Object.assign(poses[1], { ...treasures[0], y: height(treasures[0].x, treasures[0].z) })
  assert.equal(send(2, { type: 'festival', action: 'collect', index: 0 }), true)
  assert.equal(typeof send(2, { type: 'festival', action: 'collect', index: 0 }), 'string')
  assert.deepEqual(view(2).event.scores[0].found, [0])
  assert.deepEqual(view(3).event.scores[0].found, [])
  send(1, { type: 'admin', action: 'stop' })
  step(500)
  start('quiz')
  const q = view(2).event.question
  assert.ok(q && !('answer' in q))
  assert.equal(view(2).moderation, undefined)
  assert.equal(send(2, { type: 'festival', action: 'answer', question: q.id, answer: 2 }), true)
  assert.equal(typeof send(2, { type: 'festival', action: 'answer', question: q.id, answer: 2 }), 'string')
  assert.equal(view(3).event.scores[0].score, 1)
  step(18000)
  assert.notEqual(view(2).event.question.id, q.id)
})

test('private moderation, synchronized publication and joint trophies', t => {
  const { db, f, send, step, view } = setup(t)
  assert.equal(typeof send(3, { type: 'admin', action: 'voting', value: 'open' }), 'string')
  assert.equal(send(2, { type: 'wall', action: 'write', text: '메리 크리스마스', anonymous: true }), true)
  assert.equal(view(3).wall.length, 0)
  const [wall] = view(1).moderation.wall
  assert.equal(wall.author, 'Star')
  assert.equal(send(1, { type: 'admin', action: 'approveWall', index: wall.id }), true)
  assert.deepEqual(view(3).wall, [{ id: wall.id, author: '익명', text: '메리 크리스마스', pending: false }])
  assert.equal(send(3, { type: 'wall', action: 'report', index: wall.id }), true)
  assert.equal(view(1).moderation.wall[0].reports, 1)
  assert.equal(send(2, { type: 'chat', text: '안녕' }), true)
  assert.equal(typeof send(2, { type: 'chat', text: '도배' }), 'string')
  const admin = (action, value) => {
    step(500)
    assert.equal(send(1, { type: 'admin', action, value, index: 7 }), true)
  }
  admin('voting', 'open')
  db.exec('INSERT INTO votes VALUES(2,7,2),(3,7,3)')
  assert.deepEqual(f.publicRecords(), [])
  admin('voting', 'ended')
  admin('ceremony', 'intro')
  admin('ceremony', 'nominees')
  admin('ceremony', 'reveal')
  admin('ceremony', 'pause')
  step(6000)
  assert.deepEqual(view(3).trophies, [])
  admin('ceremony', 'resume')
  step(5000)
  assert.deepEqual(view(3).ceremony.winners, [2, 3])
  assert.deepEqual(view(3).trophies.map(row => ({ ...row })), [{ id: 2, category: 7 }, { id: 3, category: 7 }])
})
