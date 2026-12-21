import type { Arena, ArenaKind } from './arena'

export type ArenaView = ReturnType<Arena['view']>
// Latest arena views from the server (10 Hz) with a tiny subscribe API for both React DOM and R3F components.
let views: ArenaView[] = []
let tour: ReturnType<import('./tournament').Tournament['view']> | null = null
let received = 0
const listeners = new Set<() => void>()
export const arenaStore = {
  set(next: ArenaView[], t: typeof tour = null) { views = next; tour = t; received = performance.now(); listeners.forEach(l => l()) },
  get: () => views,
  tournament: () => tour,
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
  // Server clock offset so countdown/timer use server time, not the client clock.
  age: () => performance.now() - received,
  mine(id: number): ArenaView | undefined { return views.find(v => v.players.some(p => p.id === id)) },
  kind(kind: ArenaKind): ArenaView | undefined { return views.find(v => v.kind === kind) },
}
