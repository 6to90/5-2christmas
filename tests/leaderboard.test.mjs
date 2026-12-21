import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { allGames, compose, rankGame, leaderboard, TOTAL_GAMES } from '../src/leaderboard.ts'

test('18 games; ties share rank; points are rank based, never raw-score sums', () => {
  assert.equal(TOTAL_GAMES, 18)
  assert.equal(new Set(allGames).size, 18)
  const r = rankGame([{ game: 'roll', player: 1, metric: 900 }, { game: 'roll', player: 2, metric: 900 }, { game: 'roll', player: 3, metric: 100 }, { game: 'roll', player: 4, metric: 0 }])
  assert.deepEqual(r.map(e => [e.id, e.rank]), [[1, 1], [2, 1], [3, 3]])
  assert.equal(r[0].points, r[1].points)
  assert.ok(r[0].points > r[2].points)
  assert.ok(r[0].points <= 100)
})
test('one game cannot dominate the overall board: breadth beats a huge score in a single game', () => {
  const metrics = []
  metrics.push({ game: 'roll', player: 1, metric: 1_000_000 }) // grinder: only one game, enormous raw score
  for (const g of allGames.slice(0, 6)) metrics.push({ game: g, player: 2, metric: 50 }, { game: g, player: 3, metric: 10 })
  const { overall } = compose(metrics, new Map())
  assert.equal(overall[0].id, 2)
  assert.ok(overall.find(o => o.id === 1).points < overall[0].points)
  assert.equal(overall.find(o => o.id === 2).played, 6)
})
test('leaderboard from SQLite: solo best, arena podium points, badges, wins, plays, recent, ties', () => {
  const db = new DatabaseSync(':memory:')
  initialize(db)
  db.exec("INSERT INTO people (name) VALUES ('A'),('B'),('C')")
  const solo = db.prepare('INSERT INTO solo_results(player,game,at,score,level) VALUES(?,?,?,?,0)')
  solo.run(1, 'roll', 1, 500); solo.run(1, 'roll', 2, 800); solo.run(2, 'roll', 3, 800); solo.run(3, 'rhythm', 4, 90)
  const arena = db.prepare('INSERT INTO arena_results(match,kind,at,id,rank,score,winner) VALUES(?,?,?,?,?,?,?)')
  arena.run(1, 'mayhem', 5, 2, 1, 9, 1); arena.run(1, 'mayhem', 5, 3, 2, 4, 0); arena.run(2, 'mayhem', 9, 2, 1, 7, 1)
  db.exec("INSERT INTO festival_badges VALUES('teams',1),('quiz',3)")
  const lb = leaderboard(db)
  assert.equal(lb.total, 18)
  assert.deepEqual(lb.boards.roll.map(e => [e.id, e.metric, e.rank]), [[1, 800, 1], [2, 800, 1]], 'best record, tie shares rank 1')
  assert.deepEqual(lb.boards.mayhem.map(e => [e.id, e.metric]), [[2, 6], [3, 2]])
  assert.equal(lb.boards.snow[0].id, 1, 'teams badge counts for the snowball festival game')
  const b = lb.overall.find(o => o.id === 2)
  assert.equal(b.plays, 3); assert.ok(b.wins >= 2)
  assert.equal(lb.recent[0].game, 'mayhem')
  assert.equal(lb.overall[0].place, 1)
})
