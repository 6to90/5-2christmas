// Ten single-player arcade games. Every game is a deterministic function of (seed, level, input log):
// the client plays locally with run(), the server re-runs the same function on the submitted log to verify the score.
export type SoloId = 'roll' | 'rhythm' | 'chimney' | 'runner' | 'circuit' | 'match' | 'cookie' | 'toss' | 'wrap' | 'carol'
export type Log = number[][]
export type Outcome<S = Cfg> = { score: number; over: boolean; won: boolean; state: S }
type Cfg = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- per-game config is private to each game module

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T,>(r: () => number, list: readonly T[]) => list[Math.floor(r() * list.length)]
function bad(): never { throw Error('bad log') }
const int = (v: unknown) => Number.isInteger(v)
/** Common log checks: array of int arrays, non-decreasing timestamps within the time limit. */
export function checkLog(log: unknown, limit: number, width: number, max: number): asserts log is Log {
  if (!Array.isArray(log) || log.length > max) bad()
  let last = 0
  for (const e of log as unknown[]) {
    if (!Array.isArray(e) || e.length !== width || !e.every(int)) bad()
    if (e[0] < last || e[0] < 0 || e[0] > limit) bad()
    last = e[0]
  }
}

// ============ 09 SNOWMAN ROLL ============
const ROLL = { L: 260, limit: 120000, dt: 0.05, vmax: 14, lives: 3 }
function rollMake(seed: number): Cfg {
  const r = rng(seed)
  const patches: { z: number; x: number }[] = [], rocks: { z: number; x: number; r: number }[] = []
  for (let z = 12; z < ROLL.L - 10; z += 7 + r() * 4) patches.push({ z, x: (r() - .5) * 7 })
  for (let z = 30; z < ROLL.L - 10; z += 14 + r() * 8) rocks.push({ z, x: (r() - .5) * 7, r: .8 + r() * 1 })
  return { ...ROLL, patches, rocks }
}
function rollRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, ROLL.limit, 2, 400)
  for (const e of log) if (e[1] < -1 || e[1] > 1) bad()
  const gone = new Set<number>(), smashed = new Set<number>()
  let z = 0, x = 0, v = 0, size = 1, lives = c.lives, dir = 0, i = 0, t = 0, crashes = 0, won = false, over = false
  const end = Math.min(until, ROLL.limit)
  for (t = 0; t < end && !over; t += ROLL.dt * 1000) {
    while (i < log.length && log[i][0] <= t) dir = log[i++][1]
    v = Math.min(ROLL.vmax, v + 4 * ROLL.dt)
    z += v * ROLL.dt
    x = Math.max(-4, Math.min(4, x + dir * 5 * ROLL.dt))
    c.patches.forEach((p: Cfg, k: number) => { if (!gone.has(k) && Math.abs(p.z - z) < 1 && Math.abs(p.x - x) < 1 + size * .3) { gone.add(k); size += .15 } })
    c.rocks.forEach((rk: Cfg, k: number) => {
      if (smashed.has(k) || over || Math.abs(rk.z - z) >= .8 || Math.abs(rk.x - x) >= rk.r * .5 + size * .35) return
      if (size >= rk.r * 1.2) { smashed.add(k); size = Math.max(1, size - .1) } // big enough: smash it
      else { // destroyed: restart from the last checkpoint, small again
        crashes++; lives--
        if (lives <= 0) over = true
        else { z = Math.floor(z / 90) * 90; v = 0; size = 1; smashed.add(k) }
      }
    })
    if (z >= c.L) { won = true; over = true }
  }
  const time = t / 1000
  const score = won ? Math.max(300, 1000 + Math.round(size * 100) - Math.floor(time * 4)) : Math.round(Math.min(z, c.L) * 2)
  return { score, over: over || t >= ROLL.limit, won, state: { z, x, v, size, lives, crashes, t } }
}

// ============ 10 SNOWFLAKE RHYTHM ============
const RHY = { limit: 50000, lanes: 4 }
function rhythmMake(seed: number): Cfg {
  const r = rng(seed)
  const notes: { t: number; lane: number; orn: boolean }[] = []
  for (let t = 2000; t < 42000; t += 400 + Math.floor(r() * 3) * 100) notes.push({ t, lane: Math.floor(r() * RHY.lanes), orn: r() < .2 })
  return { notes }
}
function rhythmRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, RHY.limit, 2, 600)
  for (const e of log) if (e[1] < 0 || e[1] >= RHY.lanes) bad()
  const used = new Set<number>()
  const count = { perfect: 0, great: 0, good: 0, miss: 0 }
  let score = 0, combo = 0, best = 0
  const mult = () => 1 + Math.min(combo, 40) / 40
  const award = (kind: 'perfect' | 'great' | 'good', orn: boolean) => {
    score += Math.round({ perfect: 100, great: 70, good: 40 }[kind] * (orn ? 1.5 : 1) * mult())
    count[kind]++; combo++; best = Math.max(best, combo)
  }
  let missed = 0
  const flushMisses = (now: number) => {
    for (const [k, n] of c.notes.entries()) if (!used.has(k) && n.t + 150 < now) { used.add(k); count.miss++; combo = 0; missed++ }
  }
  for (const [t, lane] of log) {
    if (t > until) break
    flushMisses(t)
    let hit = -1, gap = 151
    for (const [k, n] of c.notes.entries()) if (!used.has(k) && n.lane === lane && Math.abs(n.t - t) <= 150 && Math.abs(n.t - t) < gap) { hit = k; gap = Math.abs(n.t - t) }
    if (hit < 0) { combo = 0; continue } // stray press
    used.add(hit)
    award(gap <= 40 ? 'perfect' : gap <= 80 ? 'great' : 'good', c.notes[hit].orn)
  }
  flushMisses(Math.min(until, RHY.limit))
  return { score, over: until >= RHY.limit, won: false, state: { ...count, combo, best, missed } }
}

// ============ 11 CHIMNEY CATCH ============
const CH = { limit: 30000, dt: 0.05, speed: 7, width: 8, fall: 10 }
function chimneyMake(seed: number): Cfg {
  const r = rng(seed)
  const items: { t: number; x: number; speed: number; kind: 'gift' | 'coal' | 'snowball' | 'firework' }[] = []
  for (let t = 600; t < 29000; t += 450) {
    const k = r()
    items.push({ t, x: r() * CH.width, speed: 4 + r() * 2, kind: k < .55 ? 'gift' : k < .75 ? 'coal' : k < .9 ? 'snowball' : 'firework' })
  }
  const wind = [0, 1, 2].map(() => (r() < .5 ? -1 : 1) * (1 + r() * 1.5)) // 15-20s, 20-25s, 25-30s
  return { items, wind }
}
export const windAt = (c: Cfg, ms: number) => (ms < 15000 ? 0 : c.wind[Math.min(2, Math.floor((ms - 15000) / 5000))])
/** Where and when an item reaches the chimney line (wind pushes it sideways after 15s). */
export function landing(c: Cfg, it: { t: number; x: number; speed: number }) {
  const t = it.t + (CH.fall / it.speed) * 1000
  let x = it.x
  for (let s = it.t; s < t; s += 50) x += windAt(c, s) * .05
  return { t, x: Math.max(0, Math.min(CH.width, x)) }
}
function chimneyRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, CH.limit, 2, 300)
  for (const e of log) if (e[1] < -1 || e[1] > 1) bad()
  const steps = Math.floor(Math.min(until, CH.limit) / 50)
  const path: number[] = []
  let bx = CH.width / 2, dir = 0, i = 0
  for (let s = 0; s <= steps; s++) {
    while (i < log.length && log[i][0] <= s * 50) dir = log[i++][1]
    bx = Math.max(0, Math.min(CH.width, bx + dir * CH.speed * CH.dt))
    path.push(bx)
  }
  const lands = c.items.map((it: { t: number; x: number; speed: number; kind: string }) => ({ it, ...landing(c, it) })).filter((l: Cfg) => l.t <= Math.min(until, CH.limit)).sort((a: Cfg, b: Cfg) => a.t - b.t)
  let score = 0, streak = 0, gifts = 0, hits = 0
  for (const l of lands) {
    const caught = Math.abs(path[Math.min(path.length - 1, Math.floor(l.t / 50))] - l.x) < .7
    if (l.it.kind === 'gift') {
      if (caught) { streak++; gifts++; score += 10 + Math.min(streak, 5) * 2 } else streak = 0
    } else if (caught) { streak = 0; hits++; score -= l.it.kind === 'firework' ? 25 : 15 }
  }
  return { score: Math.max(0, score), over: until >= CH.limit, won: false, state: { x: path[path.length - 1], streak, gifts, hits, t: steps * 50 } }
}

// ============ 12 RUDOLPH RUNNER ============
const RUN = { limit: 60000, lanes: 3, gap: 150 }
const dist = (t: number) => 12 * t + .2 * t * t // metres, t in seconds
const timeAt = (d: number) => (-12 + Math.sqrt(144 + .8 * d)) / .4
function runnerMake(seed: number): Cfg {
  const r = rng(seed)
  const rows: { d: number; obstacles: { lane: number; kind: 'tree' | 'rock' | 'pit' }[]; cane: number }[] = []
  for (let d = 40; d < 1500; d += 16 + Math.floor(r() * 10)) {
    const lanes = [0, 1, 2].sort(() => r() - .5)
    const n = r() < .35 ? 2 : 1 // never block all three lanes
    rows.push({ d, obstacles: lanes.slice(0, n).map(lane => ({ lane, kind: pick(r, ['tree', 'rock', 'pit'] as const) })), cane: lanes[n] })
  }
  return { rows }
}
function runnerRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, RUN.limit, 2, 300)
  let prev = -1e9
  for (const e of log) { if (e[1] < 0 || e[1] >= RUN.lanes || e[0] - prev < RUN.gap) bad(); prev = e[0] }
  const laneAt = (ms: number) => { let l = 1; for (const e of log) { if (e[0] <= ms) l = e[1]; else break } return l }
  let canes = 0, over = false, hitAt = -1
  const horizon = Math.min(until, RUN.limit)
  for (const row of c.rows) {
    const ms = timeAt(row.d) * 1000
    if (ms > horizon) break
    const lane = laneAt(ms)
    if (row.obstacles.some((o: Cfg) => o.lane === lane)) { over = true; hitAt = ms; break }
    if (row.cane === lane) canes++
  }
  const endMs = over ? hitAt : horizon
  const metres = Math.floor(dist(endMs / 1000))
  return { score: metres + 25 * canes, over: over || until >= RUN.limit, won: !over && until >= RUN.limit, state: { metres, canes, lane: laneAt(endMs), crashed: over, t: endMs } }
}

// ============ 13 CHRISTMAS LIGHT CIRCUIT ============
const N = 1, E = 2, S = 4, W = 8
const CIR = { limit: 300000, sizes: [4, 5, 6], mult: [1, 1.5, 2] }
const rot = (m: number) => ((m << 1) | (m >> 3)) & 15 // 90 degrees clockwise (N->E->S->W)
function circuitSolved(seed: number, level: number) {
  const n = CIR.sizes[level], r = rng(seed)
  const mask = Array(n * n).fill(0), seen = new Set<number>([0]), frontier: number[] = [0]
  const dirs: [number, number, number, number][] = [[0, -1, N, S], [1, 0, E, W], [0, 1, S, N], [-1, 0, W, E]]
  while (frontier.length) { // randomised Prim: always yields a spanning tree, i.e. a solvable circuit
    const k = Math.floor(r() * frontier.length), cell = frontier[k], cx = cell % n, cy = Math.floor(cell / n)
    const options = dirs.map(([dx, dy, a, b]) => ({ nx: cx + dx, ny: cy + dy, a, b })).filter(o => o.nx >= 0 && o.ny >= 0 && o.nx < n && o.ny < n && !seen.has(o.ny * n + o.nx))
    if (!options.length) { frontier.splice(k, 1); continue }
    const o = options[Math.floor(r() * options.length)], next = o.ny * n + o.nx
    mask[cell] |= o.a; mask[next] |= o.b; seen.add(next); frontier.push(next)
  }
  return { n, mask, r }
}
function circuitParts(seed: number, level: number) {
  const { n, mask, r } = circuitSolved(seed, level)
  let turns: number[]
  do turns = mask.map(() => Math.floor(r() * 4)); while (turns.every(t => t === 0))
  return { n, mask, turns }
}
function circuitMake(seed: number, level = 0): Cfg {
  const { n, mask, turns } = circuitParts(seed, level)
  const tiles = mask.map((m, i) => { let v = m; for (let k = 0; k < turns[i]; k++) v = rot(v); return v })
  return { n, tiles, level, source: 0 }
}
/** Taps that solve the puzzle (undo the scramble). Test/bot helper; never sent to clients. */
export function circuitTaps(seed: number, level: number) {
  const { turns } = circuitParts(seed, level)
  return turns.flatMap((t, i) => Array.from({ length: (4 - t) % 4 }, () => i))
}
export function lit(n: number, tiles: number[]) {
  const on = new Set<number>([0]), queue = [0]
  while (queue.length) {
    const c = queue.pop()!, x = c % n, y = Math.floor(c / n)
    const look = (nx: number, ny: number, mine: number, theirs: number) => {
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) return
      const k = ny * n + nx
      if (tiles[c] & mine && tiles[k] & theirs && !on.has(k)) { on.add(k); queue.push(k) }
    }
    look(x, y - 1, N, S); look(x + 1, y, E, W); look(x, y + 1, S, N); look(x - 1, y, W, E)
  }
  return on
}
function circuitRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, CIR.limit, 2, 800)
  const tiles = [...c.tiles as number[]]
  let moves = 0, solvedAt = -1
  for (const [t, idx] of log) {
    if (t > until) break
    if (idx < 0 || idx >= tiles.length) bad()
    if (solvedAt >= 0) break
    tiles[idx] = rot(tiles[idx]); moves++
    if (lit(c.n, tiles).size === tiles.length) solvedAt = t
  }
  const won = solvedAt >= 0
  const score = won ? Math.round(Math.max(100, 1000 - moves * 8 - Math.floor(solvedAt / 1000) * 3) * CIR.mult[c.level]) : 0
  return { score, over: won || until >= CIR.limit, won, state: { tiles, moves, lit: [...lit(c.n, tiles)], solvedAt } }
}

// ============ 14 STOCKING MATCH ============
const MAT = { limit: 300000, pairs: [6, 8, 12], mult: [1, 1.5, 2], symbols: ['🧦', '🎁', '🍪', '🎄', '🔔', '⛄', '🦌', '⭐', '🕯️', '🍬', '❄️', '🧣'] }
function matchMake(seed: number, level = 1): Cfg {
  const r = rng(seed), pairs = MAT.pairs[level]
  const deck = Array.from({ length: pairs * 2 }, (_, i) => i >> 1)
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]] }
  return { deck, level, symbols: MAT.symbols.slice(0, pairs) }
}
function matchRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, MAT.limit, 2, 400)
  const matched = new Set<number>()
  let first = -1, moves = 0, doneAt = -1
  for (const [t, idx] of log) {
    if (t > until || doneAt >= 0) break
    if (idx < 0 || idx >= c.deck.length) bad()
    if (matched.has(idx) || idx === first) continue
    if (first < 0) { first = idx; continue }
    moves++
    if (c.deck[first] === c.deck[idx]) { matched.add(first); matched.add(idx); if (matched.size === c.deck.length) doneAt = t }
    first = -1
  }
  const won = doneAt >= 0, pairs = c.deck.length / 2
  const score = won ? Math.round(Math.max(50, pairs * 100 - moves * 10 - Math.floor(doneAt / 1000) * 2) * MAT.mult[c.level]) : 0
  return { score, over: won || until >= MAT.limit, won, state: { matched: [...matched], first, moves } }
}

// ============ 15 COOKIE MEMORY ============
const COO = { limit: 300000, rounds: 30 }
const cookieReveal = (round: number) => 800 + round * 600
function cookieMake(seed: number): Cfg { const r = rng(seed); return { seq: Array.from({ length: COO.rounds }, () => Math.floor(r() * 4)) } }
function cookieRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, COO.limit, 2, 600)
  let round = 1, idx = 0, start = 0, failed = false
  for (const [t, cookie] of log) {
    if (t > until || failed || round > COO.rounds) break
    if (cookie < 0 || cookie > 3 || t < start + cookieReveal(round)) bad() // cannot press while the pattern is still shown
    if (cookie !== c.seq[idx]) { failed = true; break }
    if (++idx === round) { round++; idx = 0; start = t }
  }
  const done = round - 1
  return { score: done * 100, over: failed || round > COO.rounds || until >= COO.limit, won: round > COO.rounds, state: { round, idx, failed, showFrom: start, reveal: cookieReveal(round) } }
}

// ============ 16 PRESENT TOSS ============
const TOSS = { limit: 180000, throws: 5, radius: 1.4 }
function tossMake(seed: number): Cfg {
  const r = rng(seed)
  return { shots: Array.from({ length: TOSS.throws }, () => ({ d: 12 + r() * 14, wind: (r() - .5) * 6 })) }
}
export function flight(c: Cfg, i: number, angle: number, power: number) {
  const a = angle * Math.PI / 180, wind = c.shots[i].wind, dt = .01
  let x = 0, y = 1, vx = power * Math.cos(a), vy = power * Math.sin(a)
  const path: [number, number][] = [[0, 1]]
  for (let s = 0; s < 3000; s++) {
    x += vx * dt; y += vy * dt; vx += wind * dt; vy -= 9.8 * dt
    if (s % 5 === 0) path.push([x, y])
    if (y <= 0) break
  }
  return { x, path }
}
function tossRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, TOSS.limit, 3, TOSS.throws)
  let score = 0, goals = 0, n = 0
  const results: { x: number; d: number; goal: boolean }[] = []
  for (const [t, angle, power] of log) {
    if (t > until) break
    if (angle < 10 || angle > 80 || power < 8 || power > 30) bad()
    const { x } = flight(c, n, angle, power), d = Math.abs(x - c.shots[n].d), goal = d <= TOSS.radius
    score += goal ? 60 + Math.round(40 * (1 - d / TOSS.radius)) : Math.round(30 * Math.max(0, 1 - (d - TOSS.radius) / 8))
    if (goal) goals++
    results.push({ x, d, goal }); n++
  }
  return { score, over: n >= TOSS.throws || until >= TOSS.limit, won: goals > 0, state: { thrown: n, goals, results } }
}

// ============ 17 SANTA WRAP RUSH ============
const WRAP = { orders: 8, window: 10000, limit: 80000 }
function wrapMake(seed: number): Cfg {
  const r = rng(seed)
  return { orders: Array.from({ length: WRAP.orders }, () => ({ size: Math.floor(r() * 3), ribbon: Math.floor(r() * 4), card: Math.floor(r() * 3) })) }
}
function wrapRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, WRAP.limit, 4, 40)
  let i = 0, start = 0, streak = 0, score = 0, perfect = 0
  const lapse = (now: number) => { while (i < WRAP.orders && now > start + WRAP.window) { i++; start += WRAP.window; streak = 0 } }
  for (const [t, size, ribbon, card] of log) {
    if (t > until) break
    lapse(t)
    if (i >= WRAP.orders) break
    const o = c.orders[i]
    if (o.size === size && o.ribbon === ribbon && o.card === card) {
      streak++; perfect++
      score += 100 + 20 * Math.min(streak - 1, 5) + Math.floor((start + WRAP.window - t) / 200)
    } else streak = 0
    i++; start = t
  }
  lapse(Math.min(until, WRAP.limit))
  return { score, over: i >= WRAP.orders || until >= WRAP.limit, won: perfect > 0, state: { order: i, start, streak, perfect } }
}

// ============ 18 CAROL & TREE MEMORY QUIZ ============
const QZ = { questions: 6, lens: [4, 4, 5, 5, 6, 6], note: 700, limit: 240000 }
export const quizSymbols = ['🔔', '🎄', '⭐', '🎁', '🧦', '❄️']
function quizMake(seed: number): Cfg {
  const r = rng(seed)
  const qs = QZ.lens.map(len => {
    const seq = Array.from({ length: len }, () => Math.floor(r() * 6))
    const ask = Math.floor(r() * len), correct = seq[ask]
    const options = [correct]
    while (options.length < 4) { const o = Math.floor(r() * 6); if (!options.includes(o)) options.push(o) }
    options.sort(() => r() - .5)
    return { seq, ask, options }
  })
  return { qs }
}
export const quizShow = (len: number) => 500 + len * QZ.note
function quizRun(c: Cfg, log: Log, until: number): Outcome {
  checkLog(log, QZ.limit, 2, QZ.questions)
  let score = 0, start = 0, right = 0, n = 0
  for (const [t, choice] of log) {
    if (t > until) break
    if (choice < 0 || choice > 3) bad()
    const q = c.qs[n], shownEnd = start + quizShow(q.seq.length)
    if (t < shownEnd) bad() // cannot answer while the pattern plays
    if (q.options[choice] === q.seq[q.ask]) { right++; score += 100 + Math.max(0, Math.floor((8000 - (t - shownEnd)) / 80)) }
    n++; start = t
  }
  return { score, over: n >= QZ.questions || until >= QZ.limit, won: right > 0, state: { question: n, start, right } }
}

type Game = { name: string; blurb: string; limit: number; levels: number; make: (seed: number, level?: number) => Cfg; run: (c: Cfg, log: Log, until: number) => Outcome }
export const solo: Record<SoloId, Game> = {
  roll: { name: 'SNOWMAN ROLL', blurb: '←/→ 로 눈덩이를 굴려 눈을 모으고 바위를 피해 결승선까지! 크게 자라면 바위를 부술 수 있어요.', limit: ROLL.limit, levels: 1, make: rollMake, run: rollRun },
  rhythm: { name: 'SNOWFLAKE RHYTHM', blurb: 'D F J K (모바일은 레인 터치)로 판정선에 닿는 눈송이를 잡아요. 오너먼트는 1.5배!', limit: RHY.limit, levels: 1, make: rhythmMake, run: rhythmRun },
  chimney: { name: 'CHIMNEY CATCH', blurb: '←/→ 로 바구니를 움직여 선물을 받고 석탄·눈덩이·폭죽을 피해요. 15초 뒤엔 바람이 불어요.', limit: CH.limit, levels: 1, make: chimneyMake, run: chimneyRun },
  runner: { name: 'RUDOLPH RUNNER', blurb: '←/→ 로 3개 레인을 옮겨 장애물을 피하고 지팡이 사탕을 모아요. 점점 빨라져요!', limit: RUN.limit, levels: 1, make: runnerMake, run: runnerRun },
  circuit: { name: 'LIGHT CIRCUIT', blurb: '타일을 눌러 돌려서 모든 전구에 불을 켜요. 적게, 빨리 풀수록 높은 점수!', limit: CIR.limit, levels: 3, make: circuitMake, run: circuitRun },
  match: { name: 'STOCKING MATCH', blurb: '카드를 뒤집어 같은 그림을 찾아요. 적은 시도로 빨리 끝낼수록 높은 점수!', limit: MAT.limit, levels: 3, make: matchMake, run: matchRun },
  cookie: { name: 'COOKIE MEMORY', blurb: '쿠키가 빛나는 순서를 기억해서 똑같이 눌러요. 라운드마다 하나씩 길어져요.', limit: COO.limit, levels: 1, make: cookieMake, run: cookieRun },
  toss: { name: 'PRESENT TOSS', blurb: '각도와 힘을 정해 바람을 이겨 선물을 양말에 넣어요. 5번 던질 수 있어요.', limit: TOSS.limit, levels: 1, make: tossMake, run: tossRun },
  wrap: { name: 'SANTA WRAP RUSH', blurb: '주문서대로 상자 크기·리본·카드를 골라 10초 안에 포장해요. 연속 성공 보너스!', limit: WRAP.limit, levels: 1, make: wrapMake, run: wrapRun },
  carol: { name: 'CAROL & TREE QUIZ', blurb: '차례로 보여 주는 장식과 소리를 기억하고 질문에 답해요. 빠를수록 보너스!', limit: QZ.limit, levels: 1, make: quizMake, run: quizRun },
}
export const soloIds = Object.keys(solo) as SoloId[]
export const SOLO_MAX_LOG = 800
