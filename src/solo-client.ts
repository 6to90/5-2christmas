import type { SoloId } from './solo'
import type { Leaderboard } from './leaderboard'

export type Session = { game: SoloId; seed: number; level: number; limit: number }
export type Result = { game: SoloId; score: number; won: boolean; best: number }
let active: Session | null = null
let result: Result | null = null
let board: Leaderboard | null = null
let version = 0
const listeners = new Set<() => void>()
const emit = () => { version++; listeners.forEach(l => l()) }
export const soloStore = {
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
  snapshot: () => version,
  active: () => active,
  result: () => result,
  board: () => board,
  started(s: Session) { active = s; result = null; emit() },
  finished(r: Result) { result = r; emit() },
  close() { active = null; result = null; emit() },
  leaderboard(b: Leaderboard) { board = b; emit() },
}
if (typeof window !== 'undefined') Object.assign(window, { __solo: soloStore }) // diagnostics for QA
