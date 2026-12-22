import type { DatabaseSync } from 'node:sqlite'
import { initializeLetters, letterReports } from './letters.ts'
import { chatRange, itinerary, program, type Director, type Category, arena, danceFloor, games, raceGates, raceLaps, raceStartRadius, treasures,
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
  pausedAt: number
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
  ceremony: Ceremony = { phase: 'idle', category: 0, ends: 0, pausedAt: 0, effect: 0, lighting: true, manual: false, changedAt: 0, presentation: 'reveal', presented: [], nominees: [], winners: [] }
  match: Match | null = null
  chat: (FestivalView['chat'][number] & { x: number; z: number; team: number })[] = []
  errors = 0
  private cooldown = new Map<string, number>()

  constructor(privateDb: DatabaseSync) {
    this.db = privateDb
    initializeLetters(this.db)
    this.db.exec(`CREATE TABLE IF NOT EXISTS extra_votes(id INTEGER REFERENCES people, category INTEGER CHECK(category BETWEEN 8 AND 23),
      candidate INTEGER REFERENCES people, PRIMARY KEY(id,category))`)
    const voting = this.db.prepare("SELECT value FROM festival_settings WHERE key='voting'").get()?.value
    this.voting = voting === 'open' || voting === 'ended' ? voting : 'closed'
    const saved = this.db.prepare("SELECT value FROM festival_settings WHERE key='director'").get()
    if (saved) {
      const state = JSON.parse(String(saved.value))
      this.director = state.director
      this.ceremony = state.ceremony
      this.categories = state.categories
      this.snapshot = state.snapshot
      this.voting = state.voting
      this.unlockAt = state.unlockAt
      this.released = state.released
      const m = state.match
      this.match = m && { ...m, scores: new Map(m.scores), answered: new Set(m.answered),
        shields: new Map(m.shields), offTrack: new Set(m.offTrack) }
    } else if (this.voting === 'ended') this.closeVoting()
    this.director.rehearsal = process.env.GAME_REHEARSAL === '1' && process.env.GAME_DB === ':memory:'
    if (!this.db.prepare('SELECT 1 FROM quiz LIMIT 1').get()) {
      const add = this.db.prepare('INSERT INTO quiz(text,choices,answer) VALUES(?,?,?)')
      for (const [text, choices, answer] of seedQuestions) add.run(text, JSON.stringify(choices), answer)
    }
  }
  private db: DatabaseSync

  director: Director = {
    phase: 'draft', steps: itinerary, revision: 0, starts: 0, started: 0, ends: 0, pausedAt: 0, index: -1,
    automatic: false, rehearsal: false, announcement: '',
  }
  categories: Category[] = awards.map(name => ({ name, candidates: [] }))
  private snapshot: number[][] = []
  private unlockAt = 0
  private released = false
  get unlocked() { return this.released }

  private save() {
    const m = this.match
    const value = JSON.stringify({
      director: this.director, ceremony: this.ceremony, categories: this.categories, snapshot: this.snapshot,
      voting: this.voting, unlockAt: this.unlockAt, released: this.released,
      match: m && { ...m, scores: [...m.scores], offTrack: [...m.offTrack], answered: [...m.answered], shields: [...m.shields] },
    })
    this.db.prepare("INSERT OR REPLACE INTO festival_settings VALUES('director',?)").run(value)
  }

  ballots() {
    return this.db.prepare('SELECT id,category FROM votes UNION ALL SELECT id,category FROM extra_votes').all()
  }

  vote(id: number, index: number, candidate: number) {
    if (this.voting !== 'open' || !integer(index, this.categories.length) || !integer(candidate)) return 0
    const { candidates } = this.categories[index]
    if (candidates.length && !candidates.includes(candidate)) return 0
    const table = index < awards.length ? 'votes' : 'extra_votes'
    return this.db.prepare(`INSERT OR IGNORE INTO ${table} SELECT ?,?,id FROM people WHERE id=?`)
      .run(id, index, candidate).changes
  }

  private closeVoting() {
    const rows = this.db.prepare(`SELECT category, candidate, COUNT(*) n FROM
      (SELECT * FROM votes UNION ALL SELECT * FROM extra_votes)
      GROUP BY category,candidate ORDER BY n DESC,candidate`).all()
    this.snapshot = this.categories.map((_, index) => {
      const group = rows.filter(row => row.category === index)
      return group.filter(row => row.n === group[0].n).map(row => Number(row.candidate))
    })
    this.voting = 'ended'
  }

  private editCategory(msg: Record<string, unknown>) {
    const { index, name, candidates } = msg
    if (this.voting !== 'closed' || !integer(index, Math.min(24, this.categories.length + 1)) ||
        !validText(name, 30) || !Array.isArray(candidates) || candidates.length > 40 ||
        new Set(candidates).size !== candidates.length || this.categories.some((a, i) => i !== index && a.name === name.trim()))
      return controlError
    const ids = new Set(this.db.prepare('SELECT id FROM people').all().map(row => row.id))
    if (!candidates.every(id => integer(id) && ids.has(id)) || this.ballots().some(row => row.category === index)) return controlError
    this.categories[index] = { name: name.trim(), candidates }
    return true
  }

  frozen(id: number) {
    return !!this.match?.pausedAt && this.match.scores.has(id)
  }

  exclude(id: number) {
    const m = this.match
    const score = m?.scores.get(id)
    if (!m || !score || m.phase === 'finished' || m.phase === 'cancelled') return
    if (score.team) m.teamScore[score.team - 1] -= score.score
    m.scores.delete(id)
    this.save()
  }

  private lobby(kind: GameKind) {
    this.match = { kind, phase: 'lobby', ends: 0, pausedAt: 0, started: 0, scores: new Map(), winners: [],
      questions: [], questionIndex: 0, answered: new Set(), offTrack: new Set(), shields: new Map(), teamScore: [0, 0] }
  }

  private countdown(m: Match, now: number) {
    if (m.kind === 'quiz') m.questions = this.questions()
    m.phase = 'countdown'
    m.ends = now + 5000
  }

  private pause(now: number) {
    const m = this.match
    if (m && !['finished', 'cancelled'].includes(m.phase) && !m.pausedAt) m.pausedAt = now
    const c = this.ceremony
    if (!['idle', 'ended'].includes(c.phase) && !c.pausedAt) c.pausedAt = now
  }
  private resume(now: number) {
    const m = this.match
    if (m?.pausedAt) {
      const elapsed = now - m.pausedAt
      if (m.ends) m.ends += elapsed
      if (m.started) m.started += elapsed
      for (const [id, end] of m.shields) m.shields.set(id, end + elapsed)
      m.pausedAt = 0
    }
    const c = this.ceremony
    if (c.pausedAt) {
      if (c.ends) c.ends += now - c.pausedAt
      c.changedAt += now - c.pausedAt
      if (c.effect) c.effect += now - c.pausedAt
      c.pausedAt = 0
    }
  }

  private activate(index: number, now: number, cancel = false) {
    const d = this.director
    const m = this.match
    if (m && !['finished', 'cancelled'].includes(m.phase)) {
      if (m.phase === 'running' && !cancel) this.finish(m)
      else Object.assign(m, { phase: 'cancelled', pausedAt: 0, ends: 0 })
    }
    if (!['ended', 'idle'].includes(this.ceremony.phase))
      this.present({ value: 'end' }, now)
    d.index = index
    d.started = now
    d.pausedAt = 0
    d.revision++
    const step = d.steps[index]
    if (!step) {
      d.phase = cancel ? 'cancelled' : 'completed'
      d.ends = 0
      return
    }
    d.phase = 'running'
    d.ends = now + step.seconds * 1000
    const k = step.kind
    if (Object.hasOwn(games, k)) this.lobby(k as GameKind)
    else if (k === 'vote' && this.voting === 'closed') this.voting = 'open'
    else if (k === 'close' || k === 'awards') {
      if (this.voting !== 'ended') this.closeVoting()
      if (k === 'awards' && this.ceremony.phase === 'idle') Object.assign(this.ceremony, { phase: 'opening', changedAt: now })
    } else if (k === 'unlock' && !cancel && !this.unlockAt && this.ceremony.phase === 'ended') this.released = true
  }

  private direct(msg: Record<string, unknown>, now: number) {
    const d = this.director
    if (msg.revision !== d.revision) return '진행 상태가 바뀌었어요. 다시 확인해 주세요.'
    const { value, steps, starts, automatic } = msg
    const running = d.phase === 'running'
    const paused = d.phase === 'paused'
    if (value === 'announce' && validText(msg.text, 120)) d.announcement = msg.text.trim()
    else if (value === 'clear') d.announcement = ''
    else if (value === 'save' && !running && !paused &&
        (!this.match || ['finished', 'cancelled'].includes(this.match.phase)) &&
        ['idle', 'ended'].includes(this.ceremony.phase) && Array.isArray(steps) && steps.length && steps.length <= 32 &&
        integer(starts, 4102444800000) && (!starts || starts > now) && typeof automatic === 'boolean' &&
        steps.every(s => s && typeof s.kind === 'string' && Object.hasOwn(program, s.kind) &&
          validText(s.title, 32) && integer(s.seconds, 86401) && s.seconds >= 10)) {
      d.steps = steps.map(({ kind, title, seconds }) => ({ kind, title: title.trim(), seconds }))
      d.starts = starts
      d.automatic = automatic
      d.phase = starts && automatic ? 'scheduled' : 'ready'
      d.index = -1
      d.started = d.ends = 0
    } else if (value === 'start' && ['draft', 'ready', 'scheduled'].includes(d.phase) &&
        (!this.match || ['finished', 'cancelled'].includes(this.match.phase)) &&
        ['idle', 'ended'].includes(this.ceremony.phase)) {
      d.starts = now
      this.activate(0, now)
      return true
    } else if (value === 'pause' && running && now < d.ends) {
      d.phase = 'paused'
      d.pausedAt = now
      this.pause(now)
    } else if (value === 'resume' && paused) {
      d.started += now - d.pausedAt
      d.ends += now - d.pausedAt
      d.pausedAt = 0
      d.phase = 'running'
      this.resume(now)
    } else if (value === 'extend' && (running || paused) && integer(msg.seconds, 3601) && msg.seconds > 0) {
      d.ends += msg.seconds * 1000
      if (this.match?.phase === 'running') this.match.ends += msg.seconds * 1000
    } else if (value === 'previous' && running && d.index > 0 &&
        !['vote', 'close', 'unlock', 'awards'].includes(d.steps[d.index - 1].kind)) {
      this.activate(d.index - 1, now, true)
      return true
    } else if ((value === 'next' || value === 'skip') && running) {
      this.activate(d.index + 1, now, value === 'skip')
      return true
    } else if ((value === 'stop' || value === 'cancel') && (running || paused)) {
      this.activate(d.steps.length, now, value === 'cancel')
      return true
    } else if (value === 'cancel' && ['scheduled', 'ready'].includes(d.phase)) d.phase = 'cancelled'
    else return controlError
    d.revision++
    return true
  }

  private schedule(now: number) {
    const d = this.director
    const running = d.phase === 'running' || d.phase === 'paused'
    const current = d.steps[d.index], next = d.steps[d.index + 1]
    const left = Math.ceil(((current ? d.ends : d.starts) - (d.pausedAt || now)) / 1000)
    const countdown = left <= 10 ? left + '초' : left <= 60 ? '1분' : '5분'
    const soon = next && (d.phase === 'scheduled' || (d.automatic && now - d.started >= 10000)) && left > 0 && left <= 300 && (current || d.phase === 'scheduled')
    const notice = d.phase === 'paused' ? '일시정지 · ' + current.title :
      soon ? next.title + ' · ' + countdown + ' 이내' : running ? current.title :
      d.phase === 'completed' ? '행사 종료' : ''
    const kind = (soon ? next : current)?.kind
    const place = kind === 'race' ? 14 : kind === 'vote' ? 7 : kind === 'unlock' || kind === 'explore' ? 0 :
      kind === 'awards' || kind === 'photo' || kind === 'opening' ? 16 : kind === 'quiz' ? 15 : 13
    return { ...d, notice, place }
  }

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
    return !m || !m.scores.has(id) || (!m.pausedAt && (!['countdown', 'running'].includes(m.phase) ||
      !(snow(m.kind) || m.kind === 'race')))
  }

  holdRace(id: number) {
    return this.frozen(id) || this.match?.kind === 'race' && this.match.phase === 'countdown' && this.match.scores.has(id)
  }
  canBoard(id: number) {
    const m = this.match
    return !this.frozen(id) && (!m || !snow(m.kind) || this.canTravel(id))
  }
  dancing(p: Pose) {
    const m = this.match
    return !m?.pausedAt && m?.kind === 'dance' && m.phase === 'running' && m.scores.has(p.id) &&
      near(p, danceFloor.x, danceFloor.z, danceFloor.r + 2)
  }

  recover(id: number) {
    const m = this.match
    if (m?.kind === 'race' && m.scores.has(id) && !this.canTravel(id)) m.offTrack.add(id)
  }

  arcadeChampions() {
    return this.db.prepare('SELECT id,SUM(winner) wins FROM arena_results GROUP BY id HAVING wins>0 ORDER BY wins DESC,id LIMIT 5').all()
      .map(r => ({ id: Number(r.id), wins: Number(r.wins) }))
  }

  /** True while this player holds a score in a festival match that has not finished. */
  inMatch(id: number) {
    const m = this.match
    return !!m && m.scores.has(id) && !['finished', 'cancelled'].includes(m.phase)
  }

  teamOf(id: number) {
    return this.match?.scores.get(id)?.team ?? 0
  }

  away(id: number) {
    const m = this.match
    if (m && m.scores.has(id)) {
      this.recover(id)
      this.save()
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
      letters: letterReports(this.db),
      reports: this.db.prepare('SELECT target,COUNT(*) count FROM player_reports GROUP BY target').all() as unknown as { target: number; count: number }[],
      questions: this.questions(),
      errors: this.errors,
    }
    const q = m?.phase === 'running' ? m.questions[m.questionIndex] : undefined
    const previous = m?.questions[m.questionIndex - (m.phase === 'finished' ? 0 : 1)]
    const common = {
      categories: this.categories, director: this.schedule(now), unlocked: this.unlocked, unlockAt: this.unlockAt,
      now, voting: this.voting, ceremony: this.ceremony, trophies, arcade: this.arcadeChampions(),
    }
    return (id: number, admin: boolean, me?: Pose): FestivalView => ({
      ...common,
      chat: this.chat.filter(c => c.ch === 'all' || c.ch === 'notice' || (c.ch === 'staff' && admin) ||
        (c.ch === 'near' && !!me && Math.hypot(c.x - me.x, c.z - me.z) <= chatRange) ||
        (c.ch === 'team' && c.team !== 0 && c.team === this.match?.scores.get(id)?.team))
        .map(({ id, text, ch, at }) => ({ id, text, ch, at })),
      admin,
      badges: badges.filter(b => b.id === id).map(b => b.kind as GameKind),
      raceBest: raceTimes.get(id) ?? null,
      wall: rows.filter(w => w.approved || w.author === id).slice(0, 36).map(w => ({
        id: w.id, author: w.anonymous ? '익명' : w.name, text: w.text, pending: !w.approved,
      })),
      moderation: admin ? moderation : undefined,
      event: m ? {
        kind: m.kind, phase: m.phase, ends: m.ends, pausedAt: m.pausedAt,
        previous: previous ? { text: previous.text, correct: previous.choices[previous.answer] } : undefined,
        scores: [...m.scores.values()].map(s =>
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
    const result = this.apply(p, admin, msg, now, peers, effect)
    if (result === true && (msg.type === 'admin' || (msg.type === 'festival' && msg.action !== 'dance'))) this.save()
    return result
  }

  private apply(p: Pose, admin: boolean, msg: Record<string, unknown>, now: number, peers: Pose[], effect: (f: FestivalEffect) => void) {
    const action = msg.action
    const m = this.match
    if (msg.type === 'admin') {
      if (!admin) return '관리자만 실행할 수 있어요.'
      if (action === 'director') return this.direct(msg, now)
      if ((action === 'announce' || action === 'staffChat') && validText(msg.text, 140)) {
        this.chat = [...this.chat.slice(-59), { id: p.id, text: msg.text.trim(), at: now, x: p.x, z: p.z, team: 0,
          ch: action === 'announce' ? 'notice' : 'staff' }]
        return true
      }
      if (action === 'unlock' && !this.unlocked) {
        if (msg.value === 'open' && ['idle', 'ended'].includes(this.ceremony.phase)) {
          this.released = true
          this.unlockAt = 0
        } else if (msg.value === 'schedule' && integer(msg.at, 4102444800000) && msg.at > now) this.unlockAt = msg.at
        else if (msg.value === 'delay') this.unlockAt = -1
        else return controlError
        return true
      }
      if (action === 'category') return this.editCategory(msg)
      if (action === 'voting' && (msg.value === 'open' || msg.value === 'ended')) {
        if (this.voting === 'ended' || msg.value === this.voting || (msg.value === 'ended' && this.voting !== 'open'))
          return controlError
        if (msg.value === 'ended') this.closeVoting()
        else this.voting = 'open'
        return true
      }
      if (this.director.phase === 'paused' && ['ceremony', 'lobby', 'start', 'resume', 'stop'].includes(String(action)))
        return controlError
      if (action === 'ceremony') {
        if (this.director.phase === 'scheduled' || (m && !['finished', 'cancelled'].includes(m.phase))) return controlError
        return this.present(msg, now)
      }
      if (action === 'lobby' && typeof msg.kind === 'string' && Object.hasOwn(games, msg.kind)) {
        if ((m && !['finished', 'cancelled'].includes(m.phase)) || !['idle', 'ended'].includes(this.ceremony.phase) ||
            this.director.phase === 'scheduled') return controlError
        this.lobby(msg.kind as GameKind)
        return true
      }
      if (m && !['finished', 'cancelled'].includes(m.phase)) {
        if (action === 'pause' && !m.pausedAt) { this.pause(now); return true }
        if (action === 'resume' && m.pausedAt) { this.resume(now); return true }
        if (action === 'cancel') { Object.assign(m, { phase: 'cancelled', ends: 0, pausedAt: 0 }); return true }
      }
      if (action === 'start' && m?.phase === 'lobby' && !m.pausedAt && m.scores.size) {
        if (snow(m.kind) && m.scores.size < 2) return '눈싸움에는 두 명 이상 필요해요.'
        this.countdown(m, now)
        return true
      }
      if (action === 'stop' && m && !['finished', 'cancelled'].includes(m.phase)) {
        if (m.phase === 'running') this.finish(m)
        else { m.phase = 'finished'; m.ends = m.pausedAt = 0 }
        return true
      }
      if (integer(msg.index) && (action === 'approveWall' || action === 'deleteWall')) {
        const sql = { approveWall: 'UPDATE wall SET approved=1 WHERE id=?', deleteWall: 'DELETE FROM wall WHERE id=?' }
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
      const ch = msg.channel ?? 'all'
      const team = this.match?.scores.get(p.id)?.team ?? 0
      if (ch !== 'all' && ch !== 'near' && ch !== 'team') return controlError
      if (ch === 'team' && !team) return '경기 팀에 참가한 뒤 팀 채팅을 쓸 수 있어요.'
      this.chat = [...this.chat.slice(-59), { id: p.id, text: msg.text.trim(), ch, at: now, x: p.x, z: p.z, team }]
      return true
    }
    if (msg.type === 'report') {
      if (!integer(msg.target) || msg.target === p.id || !this.spend('report', p.id, now, 1000)) return controlError
      this.db.prepare('INSERT OR IGNORE INTO player_reports SELECT id,? FROM people WHERE id=?').run(p.id, msg.target)
      return true
    }
    if (msg.type !== 'festival') return
    if (!m) return '현재 진행 중인 축제가 없어요.'
    if (m.pausedAt) return controlError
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
      c.changedAt += now - c.pausedAt
      c.pausedAt = 0
      return true
    }
    if (value === 'end' && c.phase !== 'idle' && c.phase !== 'ended') {
      if (c.phase === 'winner' && c.presentation !== 'trophy') this.grantTrophy(now)
      Object.assign(c, { phase: 'ended', ends: 0, pausedAt: 0, nominees: [], winners: [] })
      return true
    }
    if (c.pausedAt || this.voting !== 'ended') return controlError
    if (value === 'lights') { c.lighting = !c.lighting; return true }
    if (value === 'entrance' && c.phase === 'winner' && c.presentation === 'reveal') {
      c.presentation = 'entrance'
      c.changedAt = now
      return true
    }
    if (value === 'trophy' && c.phase === 'winner' && c.presentation === 'entrance') {
      this.grantTrophy(now)
      return true
    }
    if (c.phase === 'winner' && c.presentation !== 'trophy') return controlError
    if (value === 'intro' && ['idle', 'winner', 'opening', 'intro', 'ended'].includes(c.phase) &&
        integer(msg.index, this.categories.length) && !c.presented.includes(msg.index) &&
        !(c.phase === 'intro' && c.category === msg.index)) {
      Object.assign(c, { phase: 'intro', changedAt: now, effect: 0, category: msg.index, ends: 0, nominees: [], winners: [] })
      return true
    }
    if (value === 'nominees' && c.phase === 'intro') {
      const candidates = this.categories[c.category].candidates
      c.nominees = candidates.length ? candidates : this.db.prepare('SELECT id FROM people ORDER BY name').all().map(row => Number(row.id))
      c.phase = 'nominees'
      c.changedAt = now
      return true
    }
    if (value === 'reveal' && c.phase === 'nominees') {
      c.phase = 'countdown'
      c.manual = msg.manual === true
      c.ends = now + 5000
      return true
    }
    if (value === 'celebrate' && c.phase === 'winner' && now - c.effect > 1000) { c.effect = now; return true }
    if (value === 'finale' && c.phase === 'winner') {
      Object.assign(c, { phase: 'finale', changedAt: now, ends: now + 5000, winners: [], nominees: [], effect: 0 })
      return true
    }
    return controlError
  }

  private grantTrophy(now: number) {
    const c = this.ceremony
    this.db.prepare('INSERT OR IGNORE INTO trophies SELECT ?,value FROM json_each(?)')
      .run(c.category, JSON.stringify(c.winners))
    c.presentation = 'trophy'
    c.effect = c.changedAt = now
  }

  private advanceAwards(now: number) {
    const c = this.ceremony
    const d = this.director
    if (c.pausedAt || d.phase !== 'running' || !d.automatic || d.steps[d.index].kind !== 'awards') return
    const elapsed = now - c.changedAt
    const next = this.categories.findIndex((_, i) => !c.presented.includes(i))
    const length = d.steps[d.index].seconds * 1000 / this.categories.length
    if ((c.phase === 'opening' && elapsed >= 4000) ||
      (c.phase === 'winner' && c.presentation === 'trophy' && elapsed >= Math.max(4000, length - 28000))) {
      this.present(next < 0 ? { value: 'finale' } : { value: 'intro', index: next }, now)
    } else if (c.phase === 'intro' && elapsed >= 3000) this.present({ value: 'nominees' }, now)
    else if (c.phase === 'nominees' && elapsed >= 5000) this.present({ value: 'reveal', manual: true }, now)
    else if (c.phase === 'winner' && c.presentation === 'reveal' && elapsed >= 3000) this.present({ value: 'entrance' }, now)
    else if (c.phase === 'winner' && c.presentation === 'entrance' && elapsed >= 6000) this.present({ value: 'trophy' }, now)
    else if (c.phase === 'finale' && elapsed >= 10000) this.present({ value: 'end' }, now)
    else return
    this.save()
  }

  private spawn(p: Pose, s: Score, now: number) {
    const angle = (p.id * 2.399963 + now / 800) % (2 * Math.PI)
    const x = arena.x + 8.5 * Math.sin(angle), z = arena.z + 8.5 * Math.cos(angle)
    Object.assign(p, { x, z, y: height(x, z), yaw: angle + Math.PI, state: 'idle' })
    s.health = 3
    this.match?.shields.set(p.id, now + 2000)
  }

  tick(now: number, peers: Pose[], unmount: (id: number) => void) {
    const d = this.director
    const released = this.released
    const revision = d.revision
    if (d.phase === 'scheduled' && now >= d.starts) this.activate(0, now)
    else if (d.phase === 'running' && d.automatic && now >= d.ends &&
        (d.steps[d.index].kind !== 'awards' || this.ceremony.phase === 'ended')) this.activate(d.index + 1, now)
    const wasAwarding = this.ceremony.phase === 'winner' && this.ceremony.presentation !== 'trophy'
    this.advanceAwards(now)
    const c = this.ceremony
    if (d.phase !== 'paused' && this.unlockAt > 0 && now >= this.unlockAt && ['idle', 'ended'].includes(c.phase)) {
      this.released = true
      this.unlockAt = 0
    }
    let recordsChanged = released !== this.released || (wasAwarding && c.presentation === 'trophy')
    if (released !== this.released || revision !== d.revision) this.save()
    if (!c.pausedAt && c.ends && now >= c.ends) {
      if (c.phase === 'countdown') {
        c.winners = this.snapshot[c.category]
        c.presented.push(c.category)
        c.phase = 'winner'
        c.changedAt = now
        c.presentation = 'reveal'
        if (!c.manual) this.grantTrophy(now)
        recordsChanged = !c.manual || recordsChanged
      } else c.effect = now
      c.ends = 0
      this.save()
    }
    const m = this.match
    if (!m || m.pausedAt) return recordsChanged
    if (m.phase === 'lobby' && d.automatic && d.phase === 'running' && d.steps[d.index].kind === m.kind &&
        now >= d.started + Math.min(60000, d.steps[d.index].seconds * 250) && now + 5000 < d.ends &&
        m.scores.size >= (snow(m.kind) ? 2 : 1)) {
      this.countdown(m, now)
      this.save()
    }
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
      this.save()
    }
    if (m.phase !== 'running') return recordsChanged
    if (now >= m.ends) {
      if (m.kind === 'quiz' && m.questionIndex + 1 < m.questions.length) {
        m.questionIndex++
        m.answered.clear()
        m.ends = now + durations.quiz
      } else this.finish(m)
      this.save()
      return recordsChanged
    }
    let changed = false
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
        if (!m.offTrack.has(p.id)) changed = true
        m.offTrack.add(p.id)
      } else if (m.offTrack.has(p.id) && near(p, ...raceGates[previous], 4)) {
        changed = true
        m.offTrack.delete(p.id)
      } else if (!m.offTrack.has(p.id) && near(p, ...raceGates[s.checkpoint], 3.5)) {
        changed = true
        s.score++
        if (s.checkpoint === 0 && ++s.lap === raceLaps) {
          s.finish = now - m.started
          this.db.prepare('INSERT OR IGNORE INTO race_records VALUES(?,?,?)').run(p.id, s.finish, now)
        }
        s.checkpoint = (s.checkpoint + 1) % raceGates.length
      }
    }
    if (m.kind === 'race' && [...m.scores.values()].every(s => s.finish)) { this.finish(m); changed = true }
    if (changed) this.save()
    return recordsChanged
  }

  private finish(m: Match) {
    m.phase = 'finished'
    m.ends = m.pausedAt = 0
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
