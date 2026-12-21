import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SKATE, skateStep } from '../src/skate.ts'
import { bryant, bryantGates, nearSkateStart, onBryantIce, skateCourse, skateStart, SKATE_RADIUS } from '../src/park.ts'
import { onSkate, resolve, height, places } from '../src/world.ts'

const run = (v, want, active, seconds) => { for (let t = 0; t < seconds; t += .05) v = skateStep(v, want, active, .05); return v }
test('skating accelerates gradually, never exceeds the cap, and coasts with low friction', () => {
  let v = { x: 0, z: 0 }
  v = run(v, { x: 0, z: 7 }, true, .3)
  assert.ok(Math.hypot(v.x, v.z) > 1 && Math.hypot(v.x, v.z) < 4, 'ramps up, not instant')
  v = run(v, { x: 0, z: 11 }, true, 6)
  assert.ok(Math.abs(Math.hypot(v.x, v.z) - 11 * SKATE.boost) < .01 && Math.hypot(v.x, v.z) <= SKATE.max)
  const fast = Math.hypot(v.x, v.z)
  const coast = run(v, { x: 0, z: 0 }, false, 2)
  assert.ok(Math.hypot(coast.x, coast.z) > fast * .45, 'keeps most of its speed after 2 s (low friction)')
  const stopped = run(v, { x: 0, z: 0 }, false, 40)
  assert.equal(Math.hypot(stopped.x, stopped.z), 0, 'eventually stops')
})
test('turning has inertia: reversing takes time and the path curves', () => {
  let v = run({ x: 0, z: 0 }, { x: 0, z: 7 }, true, 3)
  const after = run(v, { x: 7, z: 0 }, true, .2)
  assert.ok(after.z > 3 && after.x > 0 && after.x < 6, 'still carrying forward speed while turning right')
  const back = run(v, { x: 0, z: -7 }, true, .5)
  assert.ok(back.z > 0, 'cannot reverse instantly')
  const huge = run({ x: 0, z: 0 }, { x: 0, z: 1000 }, true, 10)
  assert.ok(Math.hypot(huge.x, huge.z) <= SKATE.max + 1e-9)
})
test('Bryant Park rink: skating surface, fence with two walkable gates, race course in order', () => {
  assert.ok(onBryantIce(bryant.x, bryant.z) && onSkate(bryant.x, bryant.z) && !onBryantIce(bryant.x + 30, bryant.z))
  assert.ok(onSkate(10, 235), 'the Winter Village rink skates too')
  for (const g of bryantGates) {
    const inside = { x: g.x + (g.side === 'west' ? 1.5 : 0), z: g.z + (g.side === 'north' ? 1.5 : 0) }
    assert.deepEqual(resolve(g.x, g.z, 0), [g.x, g.z], g.side + ' gate is open')
    assert.deepEqual(resolve(inside.x, inside.z, 0), [inside.x, inside.z])
  }
  // The fence is solid even when jumping (taller than a jump apex).
  for (const [x, z] of [[bryant.x, bryant.z + bryant.d / 2], [bryant.x + bryant.w / 2, bryant.z], [bryant.x + 6, bryant.z + bryant.d / 2]]) {
    const [rx, rz] = resolve(x, z, 1.7)
    assert.ok(Math.hypot(rx - x, rz - z) > .1, 'fence blocks at jump height')
  }
  assert.equal(skateCourse.length, 9)
  assert.ok(nearSkateStart(skateStart.x, skateStart.z) && !nearSkateStart(bryant.x, bryant.z))
  for (const c of skateCourse) assert.ok(onBryantIce(c.x, c.z), 'every checkpoint is on the ice')
  assert.deepEqual(skateCourse.at(-1), skateStart)
  assert.ok(SKATE_RADIUS >= 2)
  assert.equal(places.at(-1).name, '브라이언트 파크 스케이트장')
  const [px, pz] = [places.at(-1).x, places.at(-1).z]
  assert.deepEqual(resolve(px, pz, height(px, pz)), [px, pz], 'arrival spot is walkable')
})
