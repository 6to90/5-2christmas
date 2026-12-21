import { MAX_PLAYERS, type ArenaKind, type Result } from './arena.ts'

// Rotating tournament: everyone is split into balanced groups of at most 8 that play the same arena game one after another.
export function chunk(ids: number[], size = MAX_PLAYERS) {
  const groups = Math.ceil(ids.length / size)
  const out: number[][] = Array.from({ length: groups }, () => [])
  ids.forEach((id, i) => out[i % groups].push(id)) // balanced: 26 -> 7,7,6,6
  return out
}
export const points = (rank: number) => (rank === 1 ? 3 : rank === 2 ? 2 : rank === 3 ? 1 : 0)

export class Tournament {
  kind: ArenaKind
  groups: number[][]
  round = 0 // index of the group that plays (or just played)
  running = false // a group is currently in the arena
  score = new Map<number, number>()
  done = false
  constructor(kind: ArenaKind, ids: number[]) {
    this.kind = kind
    this.groups = chunk(ids)
    this.groups.forEach(g => g.forEach(id => this.score.set(id, 0)))
  }
  current() { return this.groups[this.round] ?? [] }
  begin() { this.running = true; return this.current() }
  record(result: Result[]) {
    for (const r of result) this.score.set(r.id, (this.score.get(r.id) ?? 0) + points(r.rank))
    this.running = false
    this.round++
    if (this.round >= this.groups.length) this.done = true
  }
  // Group fell apart (everyone left or match cancelled): skip it rather than stall the tournament.
  skip() { this.running = false; this.round++; if (this.round >= this.groups.length) this.done = true }
  view() {
    return { kind: this.kind, round: Math.min(this.round + 1, this.groups.length), rounds: this.groups.length, running: this.running, done: this.done,
      group: this.current(), points: [...this.score].map(([id, pts]) => ({ id, pts })).sort((a, b) => b.pts - a.pts || a.id - b.id) }
  }
}
