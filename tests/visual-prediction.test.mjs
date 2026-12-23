import { test } from 'node:test'
import assert from 'node:assert/strict'
import { predictedWalk } from '../src/visual-prediction.ts'
import { getSpawns, height } from '../src/world.ts'
import { input, movement } from '../src/input.ts'

test('prediction cannot consume jump or move the server pose', () => {
  input.jump = true
  movement(false, false)
  assert.equal(input.jump, true)
  movement()
  assert.equal(input.jump, false)
  const p = getSpawns()[0]
  const original = [p.x, p.z]
  let x = p.x, z = p.z
  for (let i = 0; i < 90; i++) [x, z] = predictedWalk(x, z, height(p.x, p.z), p.x, p.z, 1, 0, true, 1/60)
  assert.ok(Math.hypot(x-p.x, z-p.z) <= 2.101)
  assert.deepEqual([p.x, p.z], original)
})
