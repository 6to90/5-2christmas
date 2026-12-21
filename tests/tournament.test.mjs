import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Tournament, chunk, points } from '../src/tournament.ts'

test('26 players rotate into balanced groups of at most 8 and everyone plays once', () => {
  const ids = Array.from({ length: 26 }, (_, i) => i + 1)
  const groups = chunk(ids)
  assert.deepEqual(groups.map(g => g.length), [7, 7, 6, 6])
  assert.deepEqual(groups.flat().sort((a, b) => a - b), ids)
  assert.ok(groups.every(g => g.length <= 8 && g.length >= 2))
  assert.deepEqual(chunk([1, 2, 3]).map(g => g.length), [3])
})
test('tournament scores 3/2/1 by rank, ties share points, and finishes after the last group', () => {
  const t = new Tournament('heist', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.equal(t.groups.length, 2)
  t.begin()
  t.record([{ rank: 1, id: 1, score: 5, team: 1, extra: 0 }, { rank: 1, id: 3, score: 5, team: 1, extra: 0 }, { rank: 3, id: 5, score: 1, team: 2, extra: 0 }, { rank: 4, id: 7, score: 0, team: 2, extra: 0 }])
  assert.equal(t.done, false)
  assert.equal(t.score.get(1), 3); assert.equal(t.score.get(3), 3); assert.equal(t.score.get(5), 1); assert.equal(t.score.get(7), 0)
  t.begin(); t.skip()
  assert.equal(t.done, true)
  assert.equal(t.view().points[0].pts, 3)
  assert.equal(points(9), 0)
})
