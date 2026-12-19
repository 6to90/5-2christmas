import type { DatabaseSync } from 'node:sqlite'
import { arena, danceFloor, games, raceGates, raceLaps, raceStartRadius, treasures,
  type AdminQuestion, type Ceremony, type FestivalEffect, type FestivalView, type GameKind, type Phase, type Score } from './festival.ts'
import { awards, blocked, height, ROADS, ROAD_SUBDIVISIONS, type Pose } from './world.ts'

export const validText = (s: unknown, n: number): s is string =>
  typeof s === 'string' && !!s.trim() && s.length <= n && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s.replace(/[\t\r\n]/g, ''))
const integer = (v: unknown, limit = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < limit
const near = (p: { x: number; z: number }, x: number, z: number, r: number) => Math.hypot(p.x - x, p.z - z) < r
const snow = (kind: GameKind) => kind === 'snow' || kind === 'teams'
const makeScore = (id: number, team: number): Score => ({ id, team, score: 0, health: 3, lap: 0, checkpoint: 1, finish: 0, found: [] })
const controlError = '현재 단계에서는 실행할 수 없어요.'
const durations = { snow: 90000, teams: 90000, race: 150000, treasure: 150000, quiz: 18000, dance: 90000 }
const seedQuestions = [
  ['크리스마스는 몇 월 며칠인가요?', ['12월 1일', '12월 24일', '12월 25일', '12월 31일'], 2],
  ['미드타운 광장의 소원 트리에 걸 수 있는 것은?', ['편지', '자동차', '기차표', '신호등'], 0],
  ['뉴욕 맨해튼에 있는 이 게임의 마켓 이름은?', ['센트럴 파크', '브라이언트 파크', '배터리 파크', '유니언 스퀘어'], 1],
] as const

type Match = {
  kind: GameKind
  phase: Phase
  ends: number
  started: number
  scores: Map<number, Score>
  winners: number[]
  questions: AdminQuestion[]
  questionIndex: number
  answered: Set<number>
  offTrack: Set<number>
  shields: Map<number, number>
  teamScore: [number, number]
}
type WallRow = { id: number; author: number; name: string; text: string; anonymous: number; approved: number; reports: number }

function onLeg(p: Pose, gate: number) {
  const offset = (gate + raceGates.length - 1) % raceGates.length * ROAD_SUBDIVISIONS
  const points = ROADS.circuit.pts
  for (let i = offset; i < offset + ROAD_SUBDIVISIONS; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1]
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)))
    if (near(p, ax + t * dx, az + t * dz, 5.8)) return true
  }
  return false
}

export class Festival {
  voting: FestivalView['voting']
  ceremony: Ceremony = { phase: 'idle', category: 0, ends: 0, pausedAt: 0, effect: 0, nominees: [], winners: [] }
  match: Match | null = null
  chat: FestivalView['chat'] = []
  errors = 0
  private cooldown = new Map<string, number>()

  constructor(privateDb: DatabaseSync) {
    this.db = privateDb
    const voting = this.db.prepare("SELECT value FROM festival_settings WHERE key='voting'").get()?.value
    this.voting = voting === 'open' || voting === 'ended' ? voting : 'closed'
    if (!this.db.prepare('SELECT 1 FROM quiz LIMIT 1').get()) {
      const add = this.db.prepare('INSERT INTO quiz(text,choices,answer) VALUES(?,?,?)')
      for (const [text, choices, answer] of seedQuestions) add.run(text, JSON.stringify(choices), answer)
    }
  }
  private db: DatabaseSync

  private spend(key: string, id: number, now: number, interval: number) {
    const k = key + id
    if (now < (this.cooldown.get(k) || 0)) return false
    this.cooldown.set(k, now + interval)
    return true
  }

  questions() {
    return this.db.prepare('SELECT * FROM quiz ORDER BY id').all().map(row => ({
      id: Number(row.id), text: String(row.text), choices: JSON.parse(String(row.choices)) as string[], answer: Number(row.answer),
    }))
  }

  publicRecords() {
    return this.db.prepare('SELECT category,id AS candidate FROM trophies ORDER BY category,id').all()
  }

  canTravel(id: number) {
    const m = this.match
    return !m || !m.scores.has(id) || !['countdown', 'running'].includes(m.phase) ||
      !(snow(m.kind) || m.kind === 'race')
  }

  holdRace(id: number) {
    return this.match?.kind === 'race' && this.match.phase === 'countdown' && this.match.scores.has(id)
  }
  canBoard(id: number) {
    const m = this.match
    return !m || !snow(m.kind) || this.canTravel(id)
  }
  dancing(p: Pose) {
    const m = this.match
    return m?.kind === 'dance' && m.phase === 'running' && m.scores.has(p.id) &&
      near(p, danceFloor.x, danceFloor.z, danceFloor.r + 2)
  }

  recover(id: number) {
    const m = this.match
    if (m?.kind === 'race' && m.scores.has(id) && !this.canTravel(id)) m.offTrack.add(id)
  }

  away(id: number) {
    const m = this.match
    if (m && m.scores.has(id)) {
      if (m.phase === 'lobby' || m.phase === 'countdown') m.scores.delete(id)
      else this.recover(id)
    }
  }

  view(now: number) {
    const rows = this.db.prepare(`SELECT w.*,p.name,
      (SELECT COUNT(*) FROM wall_reports r WHERE r.id=w.id) reports
      FROM wall w JOIN people p ON p.id=w.author ORDER BY w.id DESC LIMIT 240`).all() as unknown as WallRow[]
    const trophies = this.db.prepare('SELECT id,category FROM trophies ORDER BY category,id').all() as unknown as FestivalView['trophies']
    const badges = this.db.prepare('SELECT kind,id FROM festival_badges ORDER BY kind').all()
    const raceTimes = new Map(this.db.prepare('SELECT id,MIN(elapsed) time FROM race_records GROUP BY id').all()
      .map(r => [r.id, Number(r.time)]))
    const m = this.match
    const moderation: FestivalView['moderation'] = {
      wall: rows.map(w => ({ id: w.id, author: w.name, text: w.text, pending: !w.approved, reports: w.reports })),
      letters: this.db.prepare('SELECT id,message AS text FROM letters ORDER BY id').all() as unknown as { id: number; text: string }[],
      reports: this.db.prepare('SELECT target,COUNT(*) count FROM player_reports GROUP BY target').all() as unknown as { target: number; count: number }[],
      questions: this.questions(),
      errors: this.errors,
    }
    const q = m?.phase === 'running' ? m.questions[m.questionIndex] : undefined
    const common = {
      now, voting: this.voting, ceremony: this.ceremony, trophies, chat: this.chat,
    }
    return (id: number, admin: boolean): FestivalView => ({
      ...common,
      admin,
      badges: badges.filter(b => b.id === id).map(b => b.kind as GameKind),
      raceBest: raceTimes.get(id) ?? null,
      wall: rows.filter(w => w.approved || w.author === id).slice(0, 36).map(w => ({
        id: w.id, author: w.anonymous ? '익명' : w.name, text: w.text, pending: !w.approved,
      })),
      moderation: admin ? moderation : undefined,
      event: m ? {
        kind: m.kind, phase: m.phase, ends: m.ends, scores: [...m.scores.values()].map(s =>
          s.id === id ? s : { ...s, found: [] }),
        winners: m.winners,
        dispute: m.offTrack.has(id) ? '이전 체크포인트로 돌아가 다시 진입하세요.' : undefined,
        teamScore: m.kind === 'teams' ? m.teamScore : undefined,
        question: q ? { id: q.id, text: q.text, choices: q.choices } : undefined,
        answered: m.answered.has(id),
      } : null,
    })
  }

  command(p: Pose, admin: boolean, msg: Record<string, unknown>, now: number, peers: Pose[], effect: (f: FestivalEffect) => void) {
    const action = msg.action
    const m = this.match
    if (msg.type === 'admin') {
      if (!admin) return '관리자만 실행할 수 있어요.'
      if (action === 'voting' && (msg.value === 'open' || msg.value === 'ended')) {
        if (this.voting === 'ended' || msg.value === this.voting || (msg.value === 'ended' && this.voting !== 'open'))
          return controlError
        this.db.prepare("INSERT OR REPLACE INTO festival_settings VALUES('voting',?)").run(msg.value)
        this.voting = msg.value
        return true
      }
      if (action === 'ceremony') return this.present(msg, now)
      if (action === 'lobby' && typeof msg.kind === 'string' && Object.hasOwn(games, msg.kind)) {
        if (m && m.phase !== 'finished') return controlError
        this.match = { kind: msg.kind as GameKind, phase: 'lobby', ends: 0, started: 0, scores: new Map(), winners: [],
          questions: [], questionIndex: 0, answered: new Set(), offTrack: new Set(), shields: new Map(), teamScore: [0, 0] }
        return true
      }
      if (action === 'start' && m?.phase === 'lobby' && m.scores.size) {
        if (snow(m.kind) && m.scores.size < 2) return '눈싸움에는 두 명 이상 필요해요.'
        if (m.kind === 'quiz') m.questions = this.questions()
        m.phase = 'countdown'
        m.ends = now + 5000
        return true
      }
      if (action === 'stop' && m && m.phase !== 'finished') {
        if (m.phase === 'running') this.finish(m)
        else { m.phase = 'finished'; m.ends = 0 }
        return true
      }
      if (integer(msg.index) && (action === 'approveWall' || action === 'deleteWall' || action === 'deleteLetter')) {
        const sql = { approveWall: 'UPDATE wall SET approved=1 WHERE id=?', deleteWall: 'DELETE FROM wall WHERE id=?',
          deleteLetter: 'DELETE FROM letters WHERE id=?' }
        return this.db.prepare(sql[action]).run(msg.index).changes ? true : controlError
      }
      if (integer(msg.index) && action === 'dismissReport') {
        this.db.prepare('DELETE FROM player_reports WHERE target=?').run(msg.index)
        return true
      }
      if (action === 'question' && validText(msg.text, 200) && Array.isArray(msg.choices) &&
          msg.choices.length === 4 && msg.choices.every(s => validText(s, 80)) && integer(msg.answer, 4)) {
        const fields = [msg.text.trim(), JSON.stringify(msg.choices.map(s => s.trim())), msg.answer] as const
        if (integer(msg.index) && msg.index > 0)
          return this.db.prepare('UPDATE quiz SET text=?,choices=?,answer=? WHERE id=?').run(...fields, msg.index).changes ? true : controlError
        if (this.questions().length >= 20) return '문제는 20개까지 추가할 수 있어요.'
        this.db.prepare('INSERT INTO quiz(text,choices,answer) VALUES(?,?,?)').run(...fields)
        return true
      }
      return controlError
    }
    if (msg.type === 'wall') {
      if (action === 'report' && integer(msg.index) && this.spend('wallReport', p.id, now, 500)) {
        this.db.prepare('INSERT OR IGNORE INTO wall_reports SELECT id,? FROM wall WHERE id=? AND approved=1 AND author<>?')
          .run(p.id, msg.index, p.id)
        return true
      }
      if (action !== 'write' || !validText(msg.text, 240) || typeof msg.anonymous !== 'boolean') return controlError
      if (!this.spend('wallWrite', p.id, now, 6000) ||
          Number(this.db.prepare('SELECT COUNT(*) AS n FROM wall WHERE author=?').get(p.id)?.n) >= 6)
        return '메시지는 잠시 간격을 두고 최대 여섯 개 작성할 수 있어요.'
      this.db.prepare('INSERT INTO wall(author,text,anonymous) VALUES(?,?,?)').run(p.id, msg.text.trim(), Number(msg.anonymous))
      return true
    }
    if (msg.type === 'chat') {
      if (!validText(msg.text, 140) || !this.spend('chat', p.id, now, 2000)) return '2초 간격으로 140자까지 보낼 수 있어요.'
      this.chat = [...this.chat.slice(-19), { id: p.id, text: msg.text.trim() }]
      return true
    }
    if (msg.type === 'report') {
      if (!integer(msg.target) || msg.target === p.id || !this.spend('report', p.id, now, 1000)) return controlError
      this.db.prepare('INSERT OR IGNORE INTO player_reports SELECT id,? FROM people WHERE id=?').run(p.id, msg.target)
      return true
    }
    if (msg.type !== 'festival') return
    if (!m) return '현재 진행 중인 축제가 없어요.'
    if (action === 'join' && m.phase === 'lobby') {
      if (m.kind === 'race' && (p.state !== 'drive' || !near(p, ...raceGates[0], raceStartRadius)))
        return '차량을 타고 출발선에 모여 주세요.'
      if (m.scores.has(p.id)) return true
      const count = [...m.scores.values()].reduce((n, s) => n + (s.team === 1 ? 1 : -1), 0)
      m.scores.set(p.id, makeScore(p.id, m.kind === 'teams' ? (count <= 0 ? 1 : 2) : 0))
      return true
    }
    const s = m.scores.get(p.id)
    if (action === 'leave' && m.phase === 'lobby') { m.scores.delete(p.id); return true }
    if (!s || m.phase !== 'running' || now >= m.ends) return controlError
    if (action === 'collect' && m.kind === 'treasure' && integer(msg.index, treasures.length)) {
      const { x, z } = treasures[msg.index]
      if (p.state === 'drive' || p.state === 'ride' || s.found.includes(msg.index) || !near(p, x, z, 3) ||
          Math.abs(p.y - height(x, z)) > 2) return '보물 바로 앞에서 찾아보세요.'
      s.found.push(msg.index)
      s.score = s.found.length
      return true
    }
    if (action === 'answer' && m.kind === 'quiz' && integer(msg.answer, 4)) {
      const q = m.questions[m.questionIndex]
      if (!q || msg.question !== q.id || m.answered.has(p.id)) return controlError
      m.answered.add(p.id)
      if (q.answer === msg.answer) s.score++
      return true
    }
    if (action === 'dance' && m.kind === 'dance' && near(p, danceFloor.x, danceFloor.z, danceFloor.r + 2) &&
        p.state !== 'drive' && p.state !== 'ride' && integer(msg.index, 2)) return true
    if (action === 'throw' && snow(m.kind) && near(p, arena.x, arena.z, arena.r) && p.state !== 'drive' &&
        typeof msg.yaw === 'number' && Number.isFinite(msg.yaw) && Math.abs(msg.yaw) <= Math.PI &&
        this.spend('throw', p.id, now, 700)) {
      const dx = Math.sin(msg.yaw), dz = Math.cos(msg.yaw)
      const y = p.y + 1.25
      let end = 18
      for (let d = 1; d < end; d += 0.8) {
        if (blocked(p.x + dx * d, p.z + dz * d, y)) end = d
      }
      let target: Pose | undefined
      for (const peer of peers) {
        const victim = m.scores.get(peer.id)
        if (!victim || peer.id === p.id || (s.team && s.team === victim.team) ||
            now < (m.shields.get(peer.id) || 0) || !near(peer, arena.x, arena.z, arena.r) || Math.abs(peer.y - p.y) > 1.8) continue
        const x = peer.x - p.x, z = peer.z - p.z, along = x * dx + z * dz
        if (along > 0 && along < end && Math.abs(x * dz - z * dx) < 1.05) { target = peer; end = along }
      }
      effect({ kind: 'throw', x: p.x, y, z: p.z, toX: p.x + dx * end, toY: y, toZ: p.z + dz * end })
      if (target) {
        const victim = m.scores.get(target.id)!
        if (--victim.health === 0) {
          this.spawn(target, victim, now)
          s.score++
          if (s.team) m.teamScore[s.team - 1]++
        }
      }
      return true
    }
    return controlError
  }

  private present(msg: Record<string, unknown>, now: number) {
    const c = this.ceremony
    const value = msg.value
    if (value === 'pause' && c.phase !== 'idle' && c.phase !== 'ended' && !c.pausedAt) { c.pausedAt = now; return true }
    if (value === 'resume' && c.pausedAt) {
      if (c.ends) c.ends += now - c.pausedAt
      c.pausedAt = 0
      return true
    }
    if (value === 'end' && c.phase !== 'idle' && c.phase !== 'ended') {
      Object.assign(c, { phase: 'ended', ends: 0, pausedAt: 0, nominees: [], winners: [] })
      return true
    }
    if (c.pausedAt || this.voting !== 'ended') return controlError
    if (value === 'intro' && ['idle', 'winner', 'intro', 'ended'].includes(c.phase) && integer(msg.index, awards.length)) {
      Object.assign(c, { phase: 'intro', category: msg.index, ends: 0, nominees: [], winners: [] })
      return true
    }
    if (value === 'nominees' && c.phase === 'intro') {
      c.nominees = this.db.prepare('SELECT id FROM people ORDER BY name').all().map(row => Number(row.id))
      c.phase = 'nominees'
      return true
    }
    if (value === 'reveal' && c.phase === 'nominees') {
      c.phase = 'countdown'
      c.ends = now + 5000
      return true
    }
    if (value === 'celebrate' && c.phase === 'winner') { c.effect = now; return true }
    if (value === 'finale' && c.phase === 'winner') {
      Object.assign(c, { phase: 'finale', ends: now + 5000, winners: [], nominees: [], effect: 0 })
      return true
    }
    return controlError
  }

  private spawn(p: Pose, s: Score, now: number) {
    const angle = (p.id * 2.399963 + now / 800) % (2 * Math.PI)
    const x = arena.x + 8.5 * Math.sin(angle), z = arena.z + 8.5 * Math.cos(angle)
    Object.assign(p, { x, z, y: height(x, z), yaw: angle + Math.PI, state: 'idle' })
    s.health = 3
    this.match?.shields.set(p.id, now + 2000)
  }

  tick(now: number, peers: Pose[], unmount: (id: number) => void) {
    const c = this.ceremony
    let recordsChanged = false
    if (!c.pausedAt && c.ends && now >= c.ends) {
      if (c.phase === 'countdown') {
        this.db.prepare(`INSERT OR IGNORE INTO trophies SELECT ?,candidate FROM votes
           WHERE category=? GROUP BY candidate HAVING COUNT(*) =
           (SELECT MAX(total) FROM (SELECT COUNT(*) total FROM votes WHERE category=? GROUP BY candidate))`)
          .run(c.category, c.category, c.category)
        c.winners = this.db.prepare('SELECT id FROM trophies WHERE category=? ORDER BY id').all(c.category).map(r => Number(r.id))
        c.phase = 'winner'
        recordsChanged = true
      }
      c.effect = now
      c.ends = 0
    }
    const m = this.match
    if (!m) return recordsChanged
    if (m.phase === 'countdown' && now >= m.ends) {
      m.phase = 'running'
      m.started = now
      m.ends = now + durations[m.kind]
      for (const p of peers) {
        const s = m.scores.get(p.id)
        if (!s) continue
        if (snow(m.kind)) { unmount(p.id); this.spawn(p, s, now) }
        if (m.kind === 'race' && (p.state !== 'drive' || !near(p, ...raceGates[0], raceStartRadius))) m.offTrack.add(p.id)
      }
    }
    if (m.phase !== 'running') return recordsChanged
    if (now >= m.ends) {
      if (m.kind === 'quiz' && m.questionIndex + 1 < m.questions.length) {
        m.questionIndex++
        m.answered.clear()
        m.ends = now + durations.quiz
      } else this.finish(m)
      return recordsChanged
    }
    for (const p of peers) {
      const s = m.scores.get(p.id)
      if (!s) continue
      if (snow(m.kind) && !near(p, arena.x, arena.z, arena.r)) {
        const dx = p.x - arena.x, dz = p.z - arena.z
        const k = (arena.r - 0.3) / Math.hypot(dx, dz)
        p.x = arena.x + dx * k
        p.z = arena.z + dz * k
      }
      if (m.kind !== 'race' || s.finish) continue
      const previous = (s.checkpoint + raceGates.length - 1) % raceGates.length
      if (p.state !== 'drive' || (!onLeg(p, s.checkpoint) && !near(p, ...raceGates[previous], previous === 0 ? raceStartRadius : 4.5))) {
        m.offTrack.add(p.id)
      } else if (m.offTrack.has(p.id) && near(p, ...raceGates[previous], 4)) {
        m.offTrack.delete(p.id)
      } else if (!m.offTrack.has(p.id) && near(p, ...raceGates[s.checkpoint], 3.5)) {
        s.score++
        if (s.checkpoint === 0 && ++s.lap === raceLaps) {
          s.finish = now - m.started
          this.db.prepare('INSERT OR IGNORE INTO race_records VALUES(?,?,?)').run(p.id, s.finish, now)
        }
        s.checkpoint = (s.checkpoint + 1) % raceGates.length
      }
    }
    if (m.kind === 'race' && [...m.scores.values()].every(s => s.finish)) this.finish(m)
    return recordsChanged
  }

  private finish(m: Match) {
    m.phase = 'finished'
    m.ends = 0
    const scores = [...m.scores.values()]
    if (m.kind === 'race') {
      const first = Math.min(...scores.map(s => s.finish || Infinity))
      m.winners = scores.filter(s => s.finish === first).map(s => s.id)
    } else if (m.kind === 'teams') {
      const best = Math.max(...m.teamScore)
      m.winners = scores.filter(s => best > 0 && m.teamScore[s.team - 1] === best).map(s => s.id)
    } else if (m.kind !== 'dance') {
      const best = Math.max(...scores.map(s => s.score))
      m.winners = scores.filter(s => best > 0 && s.score === best).map(s => s.id)
    }
    if (m.winners.length) {
      const add = this.db.prepare('INSERT OR IGNORE INTO festival_badges VALUES(?,?)')
      for (const id of m.winners) add.run(m.kind, id)
    }
  }
}
