import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeFrame, encodeFrame } from '../src/frames.ts'
import { occupiedSeat, renderRider, rideCommand, rideLabel, seats, stepRider, trainPhase } from '../src/train.ts'
import { blocked, TRAIN_PERIOD, TRAIN_STOP, trainDistance, trainPose, updateTrain } from '../src/world.ts'

const passenger = id => ({
  pose: { id, x: -62, z: -48, y: 0, yaw: 0, state: 'idle' },
  ride: null, dx: 0, dz: 0, jump: false, last: 0,
})
const period = TRAIN_PERIOD * 1000
function tick(peers, now) {
  updateTrain(trainDistance(now / 1000))
  for (const p of peers) if (p.ride) assert.ok(stepRider(p, peers, now, 1 / 30, true))
}

test('32 exclusive seats, station phases, synchronized curves and platform exit', () => {
  assert.deepEqual([1, 2, 3].map(i => seats.filter(s => s.car === i).length), [12, 8, 12])
  assert.deepEqual([period - 500, 0, 300, 900, 2800, 3400, 5000].map(trainPhase), [
    'APPROACHING', 'STOPPED', 'DOORS_OPEN', 'BOARDING', 'DOORS_CLOSING', 'DEPARTING', 'MOVING',
  ])
  const peers = Array.from({ length: 33 }, (_, i) => passenger(i + 1))
  const reserve = (p, index) => rideCommand(p, { index }, peers, period - 100)
  assert.ok(reserve(peers[0], 33))
  assert.ok(reserve(peers[0], '1'))
  assert.equal(reserve(peers[0], 1), undefined)
  assert.ok(reserve(peers[1], 1))
  assert.equal(reserve(peers[0]), undefined)
  assert.equal(peers[0].ride, null)
  for (const p of peers.slice(0, 32)) assert.equal(reserve(p), undefined)
  assert.ok(reserve(peers[32]))
  peers.pop()
  tick(peers, period + 200)
  assert.ok(peers.every(p => p.pose.state === 'wait'))
  tick(peers, period + 950)
  assert.ok(peers.every(p => p.pose.state === 'ride'))
  assert.equal(rideLabel(peers[0].pose, TRAIN_STOP), '열차 하차')
  const ids = new Set(peers.map(p => p.ride.seat))
  assert.equal(ids.size, 32)
  for (let t = period + 3000; t < 2 * period; t += 150) {
    tick(peers, t)
    const { train, poses } = decodeFrame(encodeFrame(trainDistance(t / 1000), peers.map(p => p.pose)))
    updateTrain(train + .6)
    for (const pose of poses) {
      const seat = occupiedSeat(pose, train)
      assert.equal(seat.id, peers[pose.id - 1].ride.seat)
      const world = renderRider(pose, train)
      const car = trainPose[seat.car]
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
      assert.ok(Math.abs(world.x - car.x - seat.x * c - seat.z * s) < .02)
      assert.ok(Math.abs(world.z - car.z - seat.z * c + seat.x * s) < .02)
      assert.equal(world.yaw, car.yaw)
    }
  }
  tick(peers, 2 * period + 800)
  for (const p of peers) {
    assert.equal(p.ride, null)
    assert.equal(p.pose.state, 'idle')
    assert.ok(!blocked(p.pose.x, p.pose.z, p.pose.y))
  }
  assert.equal(new Set(peers.map(p => p.pose.x + ',' + p.pose.z)).size, 32)
})

test('manual boarding, walk between coaches, release/reseat, disconnect and exit', () => {
  const a = passenger(1), b = passenger(2)
  const peers = [a, b]
  const command = (p, now, index) => rideCommand(p, { index, action: 'board' }, peers, now)
  assert.equal(command(a, 1000, 1), undefined)
  assert.equal(command(b, 1000, 2), undefined)
  tick(peers, 1050)
  tick(peers, 6000)
  assert.ok(command(a, 6000, 24))
  assert.equal(command(a, 6000), undefined)
  assert.equal(command(b, 6000), undefined)
  assert.equal(command(b, 6000, 1), undefined)
  assert.ok(command(a, 6000, 1))
  assert.ok(command(a, 6000, 31))
  peers.pop()
  assert.equal(command(a, 6000, 1), undefined)
  assert.equal(command(a, 6000), undefined)
  for (let t = 6000; t < 12600; t += 1000 / 30) {
    const car = trainPose[a.ride.car]
    a.dx = -Math.sin(car.yaw) * 11
    a.dz = -Math.cos(car.yaw) * 11
    a.jump = true
    const { x, z } = a.pose
    tick(peers, t)
    assert.equal(a.jump, false)
    assert.equal(a.pose.state, 'aisle')
    assert.equal(a.pose.y, 1.28)
    assert.ok(Math.hypot(x - a.pose.x, z - a.pose.z) < 1.1)
  }
  assert.equal(a.ride.car, 3)
  assert.equal(command(a, 13000), undefined)
  tick(peers, 13100)
  assert.ok(a.ride.seat >= 21)
  assert.ok(rideLabel(a.pose, trainDistance(13.1)).includes('3호차'))
  tick(peers, period + 900)
  assert.equal(a.pose.state, 'ride')
  assert.equal(command(a, period + 1000), undefined)
  tick(peers, period + 1033)
  assert.equal(a.ride, null)
  assert.equal(a.pose.z, -48)
})
