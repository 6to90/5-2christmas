import assert from 'node:assert/strict'
import { test } from 'node:test'
import { solo, soloIds, landing, flight, circuitTaps, lit, quizShow, checkLog } from '../src/solo.ts'

const full = (id, c, log) => solo[id].run(c, log, solo[id].limit)

test('rolling snowman: bot using the public sim finishes; ignoring input fails; invalid logs rejected', () => {
  const c = solo.roll.make(11)
  const log = []
  let dir = 0
  for (let t = 0; t < 120000; t += 200) {
    let best = null
    for (const d of [-1, 0, 1]) {
      const trial = [...log, [t, d]], s = solo.roll.run(c, trial, t + 1500).state
      const key = [-s.crashes, s.size, s.z]
      if (!best || key[0] > best.key[0] || (key[0] === best.key[0] && (key[1] > best.key[1] + .01 || (Math.abs(key[1] - best.key[1]) <= .01 && key[2] > best.key[2])))) best = { d, key }
    }
    if (best.d !== dir) { log.push([t, best.d]); dir = best.d }
    if (solo.roll.run(c, log, t).over) break
  }
  const out = full('roll', c, log)
  assert.ok(out.won, 'bot rolled to the finish line: ' + JSON.stringify(out.state))
  assert.ok(out.score >= 300)
  const idle = full('roll', c, [])
  assert.ok(idle.score < out.score)
  assert.throws(() => full('roll', c, [[5, 2]]), /bad log/)
  assert.throws(() => full('roll', c, [[100, 1], [50, 0]]), /bad log/)
})
test('rhythm: perfect timing beats late timing; misses and stray presses are scored; combo multiplies', () => {
  const c = solo.rhythm.make(5)
  const perfect = full('rhythm', c, c.notes.map(n => [n.t, n.lane]))
  assert.equal(perfect.state.miss, 0)
  assert.equal(perfect.state.perfect, c.notes.length)
  const good = full('rhythm', c, c.notes.map(n => [n.t + 120, n.lane]))
  assert.equal(good.state.good, c.notes.length)
  assert.ok(perfect.score > good.score * 2)
  const none = full('rhythm', c, [])
  assert.equal(none.score, 0); assert.equal(none.state.miss, c.notes.length)
  const wrongLane = full('rhythm', c, c.notes.map(n => [n.t, (n.lane + 1) % 4]))
  assert.equal(wrongLane.score, 0)
  const spam = full('rhythm', c, Array.from({ length: 300 }, (_, i) => [2000 + i * 100, 0]))
  assert.ok(spam.score < perfect.score / 3, 'mashing one lane cannot win')
  assert.throws(() => full('rhythm', c, [[0, 9]]), /bad log/)
})
test('chimney: tracking gifts scores; standing still scores less; hazards subtract; wind changes landings', () => {
  const c = solo.chimney.make(3)
  const lands = c.items.filter(i => i.kind === 'gift').map(i => ({ i, ...landing(c, i) })).sort((a, b) => a.t - b.t)
  const log = []
  let dir = 0
  for (let t = 0; t < 30000; t += 50) {
    const target = lands.find(l => l.t > t) ?? lands.at(-1)
    const x = solo.chimney.run(c, log, t).state.x
    const want = Math.abs(target.x - x) < .25 ? 0 : Math.sign(target.x - x)
    if (want !== dir) { log.push([t, want]); dir = want }
  }
  const bot = full('chimney', c, log), idle = full('chimney', c, [])
  assert.ok(bot.score > 150 && bot.score > idle.score * 2, JSON.stringify([bot.score, idle.score]))
  assert.ok(bot.state.gifts > 20)
  const w = c.items[0]
  assert.notEqual(landing(c, { ...w, t: 16000 }).x, landing({ ...c, wind: [0, 0, 0] }, { ...w, t: 16000 }).x)
})
test('runner: dodging bot survives 60s; hitting the first obstacle ends the run early', () => {
  const c = solo.runner.make(9)
  const log = []
  let lane = 1
  for (const row of c.rows) {
    const t = ((-12 + Math.sqrt(144 + .8 * row.d)) / .4) * 1000
    if (t > 60000) break
    const want = row.cane !== undefined && row.cane >= 0 ? row.cane : [0, 1, 2].find(l => !row.obstacles.some(o => o.lane === l))
    if (want !== lane && (!log.length || t - 80 - log.at(-1)[0] >= 150)) { log.push([Math.floor(t - 80), want]); lane = want }
  }
  const bot = full('runner', c, log)
  assert.equal(bot.state.crashed, false, JSON.stringify(bot.state))
  assert.ok(bot.score > 1000 && bot.won && bot.state.canes > 10, JSON.stringify(bot.state))
  const lazy = full('runner', c, [])
  assert.ok(lazy.state.crashed && lazy.score < bot.score)
  assert.throws(() => full('runner', c, [[100, 0], [200, 1]]), /bad log/, 'lane changes faster than 150ms are impossible')
})
test('circuit: generated puzzles are solvable at every level and counts moves/time', () => {
  for (let level = 0; level < 3; level++) for (let seed = 1; seed <= 20; seed++) {
    const c = solo.circuit.make(seed, level)
    assert.notEqual(lit(c.n, c.tiles).size, c.n * c.n, 'starts unsolved')
    const taps = circuitTaps(seed, level)
    const out = full('circuit', c, taps.map((idx, k) => [1000 + k * 300, idx]))
    assert.ok(out.won, `seed ${seed} level ${level} solvable`)
    assert.equal(out.state.moves, taps.length)
    assert.ok(out.score > 0)
  }
  const c = solo.circuit.make(4, 0)
  assert.equal(full('circuit', c, [[100, 0]]).score, 0)
  assert.throws(() => full('circuit', c, [[100, 99]]), /bad log/)
  const slow = full('circuit', c, circuitTaps(4, 0).map((idx, k) => [60000 + k * 300, idx]))
  const fast = full('circuit', c, circuitTaps(4, 0).map((idx, k) => [1000 + k * 300, idx]))
  assert.ok(fast.score > slow.score)
})
test('match: solving flips every pair with minimal moves; mismatches cost; harder boards score more', () => {
  const perfect = level => {
    const c = solo.match.make(7, level)
    const byFace = new Map()
    c.deck.forEach((f, i) => byFace.set(f, [...(byFace.get(f) ?? []), i]))
    const log = [...byFace.values()].flatMap((p, k) => [[1000 + k * 600, p[0]], [1300 + k * 600, p[1]]])
    const out = full('match', c, log)
    assert.ok(out.won); assert.equal(out.state.moves, c.deck.length / 2)
    return out.score
  }
  const [easy, normal, hard] = [0, 1, 2].map(perfect)
  assert.ok(easy < normal && normal < hard, JSON.stringify([easy, normal, hard]))
  const c = solo.match.make(7, 1)
  const other = c.deck.findIndex(f => f !== c.deck[0])
  assert.equal(full('match', c, [[100, 0], [200, other]]).state.moves, 1)
  assert.equal(full('match', c, [[100, 0], [150, 0], [200, 0]]).state.moves, 0, 'same card twice is ignored')
  assert.equal(full('match', c, []).score, 0)
})
test('cookie memory: rounds grow, wrong press fails, pressing during the pattern is rejected', () => {
  const c = solo.cookie.make(2)
  const log = []
  let t = 0
  for (let round = 1; round <= 5; round++) { t += 800 + round * 600 + 100; for (let i = 0; i < round; i++) { log.push([t, c.seq[i]]); t += 50 } }
  const ok = full('cookie', c, log)
  assert.equal(ok.score, 500)
  const wrong = full('cookie', c, [...log, [t + 5000, (c.seq[0] + 1) % 4]])
  assert.equal(wrong.score, 500); assert.ok(wrong.state.failed && wrong.over)
  assert.throws(() => full('cookie', c, [[100, c.seq[0]]]), /bad log/)
})
test('toss: aimed throws score high, bad throws low; wind matters; max five throws', () => {
  const c = solo.toss.make(8)
  const log = []
  let t = 1000
  for (let i = 0; i < 5; i++) {
    let best = { d: 1e9 }
    for (let a = 15; a <= 75; a++) for (let p = 8; p <= 30; p++) { const d = Math.abs(flight(c, i, a, p).x - c.shots[i].d); if (d < best.d) best = { d, a, p } }
    log.push([t, best.a, best.p]); t += 3000
  }
  const aimed = full('toss', c, log)
  assert.ok(aimed.score >= 300 && aimed.state.goals >= 3, JSON.stringify(aimed.state))
  const lousy = full('toss', c, Array.from({ length: 5 }, (_, i) => [1000 + i * 1000, 80, 30]))
  assert.ok(lousy.score < 60)
  assert.notEqual(flight(c, 0, 45, 20).x, flight({ shots: [{ ...c.shots[0], wind: 0 }] }, 0, 45, 20).x)
  assert.throws(() => full('toss', c, [...log, [t, 45, 20]]), /bad log/)
  assert.throws(() => full('toss', c, [[100, 5, 20]]), /bad log/)
})
test('wrap: correct orders with streak bonus; wrong or late orders reset streak and score nothing', () => {
  const c = solo.wrap.make(6)
  const log = c.orders.map((o, i) => [i * 2000 + 1500, o.size, o.ribbon, o.card])
  const perfect = full('wrap', c, log)
  assert.equal(perfect.state.perfect, 8)
  assert.ok(perfect.score > 8 * 100)
  const wrongFirst = full('wrap', c, [[1000, (c.orders[0].size + 1) % 3, c.orders[0].ribbon, c.orders[0].card]])
  assert.equal(wrongFirst.score, 0)
  const late = full('wrap', c, [[10500, c.orders[0].size, c.orders[0].ribbon, c.orders[0].card]])
  assert.equal(late.score === 0 || late.state.perfect === 0, true, 'first order timed out; this answer is for order 2')
  const slow = full('wrap', c, c.orders.map((o, i) => [i * 8000 + 7500, o.size, o.ribbon, o.card]))
  assert.equal(slow.state.perfect, 8)
  assert.ok(slow.score < perfect.score, 'slower answers earn a smaller time bonus')
})
test('carol quiz: correct answers with time bonus; cannot answer during the pattern', () => {
  const c = solo.carol.make(12)
  let t = 0
  const log = c.qs.map(q => { t += quizShow(q.seq.length) + 500; const e = [t, q.options.indexOf(q.seq[q.ask])]; return e })
  const out = full('carol', c, log)
  assert.equal(out.state.right, 6)
  assert.ok(out.score > 6 * 150)
  t = 0
  const wrong = c.qs.map(q => { t += quizShow(q.seq.length) + 500; return [t, (q.options.indexOf(q.seq[q.ask]) + 1) % 4] })
  assert.equal(full('carol', c, wrong).score, 0)
  assert.throws(() => full('carol', c, [[100, 0]]), /bad log/)
})
test('every game is deterministic for a seed, has a rule blurb, and rejects oversized logs', () => {
  assert.equal(soloIds.length, 10)
  for (const id of soloIds) {
    assert.deepEqual(solo[id].make(42, 0), solo[id].make(42, 0))
    assert.notDeepEqual(solo[id].make(42, 0), solo[id].make(43, 0))
    assert.ok(solo[id].blurb.length > 10 && solo[id].limit > 0)
  }
  assert.throws(() => checkLog(Array.from({ length: 5 }, () => [0, 0]), 1000, 2, 4), /bad log/)
  assert.throws(() => checkLog([[2000, 0]], 1000, 2, 4), /bad log/)
  assert.throws(() => checkLog([[1.5, 0]], 1000, 2, 4), /bad log/)
})
