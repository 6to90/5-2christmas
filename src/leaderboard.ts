import type { DatabaseSync } from 'node:sqlite'
import { soloIds } from './solo.ts'

// CHRISTMAS LEADERBOARD. Raw scores of different games are never added together: each game ranks its own players
// (best record per player), a rank becomes 0-100 points, and the overall score is the mean over all 18 games, so
// repeating one game cannot dominate and unplayed games count as zero.
export const festivalGames = ['snow', 'race', 'treasure', 'quiz', 'dance'] as const
export const arenaGames = ['mayhem', 'frost', 'heist'] as const
export const allGames: string[] = [...festivalGames, ...arenaGames, ...soloIds]
export const TOTAL_GAMES = allGames.length // 18
const MIN_FIELD = 8 // a lone player in a game does not get the full 100

export type Metric = { game: string; player: number; metric: number }
export type Entry = { id: number; metric: number; rank: number; points: number }

export function rankGame(rows: Metric[]): Entry[] {
  const list = rows.filter(r => r.metric > 0).sort((a, b) => b.metric - a.metric || a.player - b.player)
  const field = Math.max(list.length, MIN_FIELD)
  return list.map(r => {
    const rank = 1 + list.filter(o => o.metric > r.metric).length // ties share a rank
    return { id: r.player, metric: r.metric, rank, points: Math.round(100 * (1 - (rank - 1) / field) * 10) / 10 }
  })
}

export function compose(metrics: Metric[], plays: Map<number, number>) {
  const boards: Record<string, Entry[]> = {}
  for (const g of allGames) boards[g] = rankGame(metrics.filter(m => m.game === g))
  const players = new Set<number>(metrics.map(m => m.player))
  const overall = [...players].map(id => {
    const mine = allGames.map(g => boards[g].find(e => e.id === id))
    const points = mine.reduce((n, e) => n + (e?.points ?? 0), 0) / TOTAL_GAMES
    return { id, points: Math.round(points * 10) / 10, played: mine.filter(Boolean).length, wins: mine.filter(e => e?.rank === 1).length, plays: plays.get(id) ?? 0 }
  }).sort((a, b) => b.points - a.points || b.played - a.played || a.id - b.id)
  // Competition ranking: equal points and equal games played share a place.
  const ranked = overall.map((o, i) => ({ ...o, place: 1 + overall.filter(p => p.points > o.points || (p.points === o.points && p.played > o.played)).length, i }))
  return { boards, overall: ranked.map(({ i, ...o }) => o) }
}

export function leaderboard(db: DatabaseSync) {
  const metrics: Metric[] = []
  const plays = new Map<number, number>()
  const bump = (id: number, n: number) => plays.set(id, (plays.get(id) ?? 0) + n)
  for (const r of db.prepare('SELECT player,game,MAX(score) best,COUNT(*) n FROM solo_results GROUP BY player,game').all()) {
    metrics.push({ game: String(r.game), player: Number(r.player), metric: Number(r.best) }); bump(Number(r.player), Number(r.n))
  }
  // Arena: podium points of every match (3/2/1), so winning repeatedly counts but a single lucky score cannot dominate.
  for (const r of db.prepare(`SELECT id,kind,SUM(CASE rank WHEN 1 THEN 3 WHEN 2 THEN 2 WHEN 3 THEN 1 ELSE 0 END) pts,COUNT(*) n FROM arena_results GROUP BY id,kind`).all()) {
    metrics.push({ game: String(r.kind), player: Number(r.id), metric: Number(r.pts) }); bump(Number(r.id), Number(r.n))
  }
  for (const r of db.prepare('SELECT kind,id FROM festival_badges').all()) {
    metrics.push({ game: r.kind === 'teams' ? 'snow' : String(r.kind), player: Number(r.id), metric: 1 })
  }
  const merged = new Map<string, Metric>()
  for (const m of metrics) { const k = m.game + ':' + m.player; const old = merged.get(k); merged.set(k, old ? { ...old, metric: Math.max(old.metric, m.metric) } : m) }
  const { boards, overall } = compose([...merged.values()], plays)
  const recent = [
    ...db.prepare('SELECT player id,game,score,at FROM solo_results ORDER BY at DESC LIMIT 8').all().map(r => ({ id: Number(r.id), game: String(r.game), score: Number(r.score), at: Number(r.at) })),
    ...db.prepare('SELECT id,kind game,rank score,at FROM arena_results ORDER BY at DESC LIMIT 8').all().map(r => ({ id: Number(r.id), game: String(r.game), score: Number(r.score), at: Number(r.at) })),
  ].sort((a, b) => b.at - a.at).slice(0, 8)
  const top = Object.fromEntries(Object.entries(boards).map(([g, list]) => [g, list.slice(0, 10)]))
  // World events are ranked separately from the 18 minigames, so they never share ids or composite points.
  const times = db.prepare('SELECT player id,MIN(ms) best,COUNT(*) runs FROM skate_records GROUP BY player ORDER BY best,player LIMIT 10').all()
    .map(r => ({ id: Number(r.id), best: Number(r.best), runs: Number(r.runs) }))
  const skate = times.map(t => ({ ...t, rank: 1 + times.filter(o => o.best < t.best).length }))
  return { boards: top, overall, recent, total: TOTAL_GAMES, worldEvents: { skate } }
}
export type Leaderboard = ReturnType<typeof leaderboard>
