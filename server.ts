import { initialize } from './src/database.ts'
import { encodeFrame } from './src/frames.ts'
import { Fleet } from './src/vehicles.ts'
import { Festival, validText as valid } from './src/festival-server.ts'
import next from 'next'
import { createServer, type IncomingMessage } from 'node:http'
import { randomBytes, randomInt, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { Arena, arenas as arenaPos, type ArenaKind } from './src/arena.ts'
import { SEATS, nearSeat, standSpots, onBryantIce, nearSkateStart, skateCourse, SKATE_RADIUS } from './src/park.ts'
import { skateStep } from './src/skate.ts'
import { Tournament } from './src/tournament.ts'
import { solo, type SoloId } from './src/solo.ts'
import { leaderboard } from './src/leaderboard.ts'
import { Voice, cleanSignal } from './src/voice.ts'
import { Operations, type Role } from './src/operations.ts'
import { rideCommand, stepRider, type Rider } from './src/train.ts'
import { letterCommand, letterRecords } from './src/letters.ts'
import { DatabaseSync, backup } from 'node:sqlite'
import { WebSocketServer, type WebSocket } from 'ws'
import {
  arrival,
  counterAt,
  type Pose,
  getSpawns,
  height,
  resolve,
  places,
  boundary,
  onSkate,
  trainDistance,
  updateTrain,
  CAPACITY,
} from './src/world.ts'

const dev = process.env.NODE_ENV !== 'production'
const host = process.env.GAME_HOST || '127.0.0.1',
  port = Number(process.env.PORT || 3000)
const app = next({ dev, hostname: host, port })
await app.prepare()
const handle = app.getRequestHandler(),
  upgrade = app.getUpgradeHandler()
const origin = process.env.GAME_ORIGIN || (dev ? 'http://localhost:' + port : '')
const secure = origin.startsWith('https://')
const matchesOrigin = (req: IncomingMessage) =>
  req.headers.origin === origin ||
  (dev && !process.env.GAME_ORIGIN && req.headers.origin === 'http://127.0.0.1:' + port)
if (!URL.canParse(origin) || new URL(origin).origin !== origin ||
    (!secure && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)))
  throw Error('GAME_ORIGIN must use HTTPS or loopback')
const cookie = secure ? '__Host-village' : 'village'
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const token = () => randomBytes(32).toString('base64url')
const spawns = getSpawns()
process.umask(0o077)
const dbPath = process.env.GAME_DB || (dev ? '.private/dev.sqlite' : '')
if (!dbPath)
  throw Error('Check GAME_DB')
const adminCode = process.env.GAME_ADMIN_CODE
const adminInvite = adminCode ? hash(adminCode) : null
if (dev && dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true })
const db = new DatabaseSync(dbPath)
if (!dev && dbPath !== ':memory:' && db.prepare("SELECT 1 FROM sqlite_schema WHERE name='people'").get()
    && !db.prepare("SELECT 1 FROM sqlite_schema WHERE name='audit_log'").get()) {
  await backup(db, dbPath + '.pre-omega-' + Date.now())
}
initialize(db)
const festival = new Festival(db)
const ops = new Operations(db)
function roleFor(id: number, invite: unknown): Role {
  return adminInvite && invite === adminInvite ? 'SUPER_ADMIN' : ops.role(id)
}
function session(req: IncomingMessage) {
  const raw = req.headers.cookie
    ?.split(/;\s*/)
    .find((v) => v.startsWith(cookie + '='))
    ?.slice(cookie.length + 1)
  if (!raw) return
  const row = db
    .prepare('SELECT id,name,expires,invite FROM people WHERE session=? AND expires>?')
    .get(hash(raw), Date.now())
  if (row)
    return {
      id: Number(row.id),
      name: String(row.name),
      expires: Number(row.expires),
      role: roleFor(Number(row.id), row.invite),
    }
}
type Session = NonNullable<ReturnType<typeof session>>
const socketTickets = new Map<string, { session: Session; expires: number }>()
function issueSocketTicket(session: Session) {
  const now = Date.now()
  for (const [ticket, value] of socketTickets) if (value.expires <= now) socketTickets.delete(ticket)
  if (socketTickets.size >= 1000) throw Error('Too many pending socket tickets')
  const ticket = token()
  socketTickets.set(ticket, { session, expires: now + 30000 })
  return ticket
}
const attempts = new Map<string, number>()
setInterval(() => attempts.clear(), 60000).unref()
function limited(req: IncomingMessage, group: string, max: number) {
  const key = group + req.socket.remoteAddress
  const count = (attempts.get(key) || 0) + 1
  attempts.set(key, count)
  return count > max
}
const server = createServer(async (req, res) => {
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.url !== '/session') return handle(req, res)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  const reply = (status: number, value: unknown) => {
    res.statusCode = status
    res.end(JSON.stringify(value))
  }
  try {
    if (req.method === 'GET') {
      const s = session(req)
      if (s && ops.active(s.id, 'ban')) return reply(403, '접속이 제한되었습니다. 운영자에게 문의해 주세요.')
      if (s && limited(req, 'ticket', 120)) return reply(429, '잠시 후 다시 연결해 주세요.')
      return reply(200, s ? { id: s.id, name: s.name, ticket: issueSocketTicket(s) } : null)
    }
    if (req.method !== 'POST' || !matchesOrigin(req) || req.headers['content-type'] !== 'application/json')
      return reply(403, '입장 요청을 확인해 주세요.')
    if (limited(req, 'login', 90)) return reply(429, '잠시 후 시도해 주세요.')
    if (session(req)) return reply(409, '이미 입장했습니다. 새로고침해 주세요.')
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of req) {
      if ((bytes += chunk.length) > 1024) return reply(413, '입력 길이를 확인해 주세요.')
      chunks.push(chunk)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString())
    const name = typeof body?.name === 'string' ? body.name.normalize('NFKC').trim().replace(/ +/g, ' ') : ''
    if (!valid(name, 20) || !/^[\p{L}\p{N}_ -]+$/u.test(name))
      return reply(400, '닉네임은 글자, 숫자, 공백, _ 또는 -로 20자까지 입력해 주세요.')
    const suppliedCode = typeof body.code === 'string' ? body.code.trim() : ''
    const invite = adminCode && suppliedCode === adminCode ? adminInvite! : hash(token())
    if (body.staff && (!adminCode || suppliedCode !== adminCode)) return reply(403, '운영자 인증을 확인해 주세요.')
    const secret = token(),
      expires = Date.now() + 7 * 86400000
    // The admin code is the credential: it finds the admin account whatever nickname was typed (no more mismatch lock-out).
    const account = body.staff && invite === adminInvite && db.prepare('SELECT id FROM people WHERE invite=?').get(invite)
    const result = account
      ? { ...db.prepare('UPDATE people SET session=?,expires=? WHERE id=?').run(hash(secret), expires, account.id), lastInsertRowid: account.id }
      : db.prepare('INSERT OR IGNORE INTO people(name,invite,session,expires) VALUES(?,?,?,?)')
          .run(name, invite, hash(secret), expires)
    if (account) {
      for (const [ticket, pending] of socketTickets) if (pending.session.id === account.id) socketTickets.delete(ticket)
      online.get(Number(account.id))?.ws.close(4001)
    }
    if (!result.changes) {
      if (db.prepare('SELECT 1 FROM people WHERE name=? COLLATE NOCASE').get(name)) return reply(409, '이미 사용 중인 이름이에요. 다른 이름으로 입장해 주세요.')
      if (Number(db.prepare('SELECT COUNT(*) n FROM people').get()?.n) >= CAPACITY) return reply(409, '참가 정원이 가득 찼어요. 운영자에게 문의해 주세요.')
      return reply(409, '입장할 수 없어요. 잠시 후 다시 시도해 주세요.')
    }
    res.setHeader(
      'Set-Cookie',
      cookie +
        '=' +
        secret +
        '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
        Math.ceil((expires - Date.now()) / 1000) +
        (secure ? '; Secure' : ''),
    )
    reply(201, { id: result.lastInsertRowid, name })
    recordsPending = true
  } catch (e) {
    if (!res.headersSent) reply(e instanceof SyntaxError ? 400 : 503, '입장 요청을 처리하지 못했습니다.')
  }
})

type Client = {
  ws: WebSocket
  pose: Pose
  expires: number
  last: number
  dx: number
  dz: number
  jump: boolean
  vy: number
  gesture: Pose['state']
  end: number
  ride: Rider | null
  travel: number
  alive: boolean
  brake: boolean
  role: Role
  watching: boolean
  pingAt: number
  latency: number | null
  vehicles: string
  sit: number | null
  fly: boolean
  fvy: number
  mult: number
  sx: number
  sz: number
  soloAt: number
  lbAt: number
  inp: { x: number; z: number; run: boolean; jump: boolean; slide: boolean }
  aim: { yaw: number; pitch: number }
}
const online = new Map<number, Client>()
const rooms: Record<ArenaKind, Arena> = { mayhem: new Arena('mayhem'), frost: new Arena('frost'), heist: new Arena('heist') }
const arenaOf = (id: number) => Object.values(rooms).find(a => a.has(id))
const inMatch = (a: Arena) => a.phase === 'countdown' || a.phase === 'playing' || a.phase === 'finishing' || a.phase === 'results'
const inArena = new Set<number>()
const skateRuns = new Map<number, { start: number; next: number }>()
const soloSessions = new Map<number, { game: SoloId; seed: number; level: number; at: number }>()
let tournament: Tournament | null = null
let tournamentAt = 0
function dropArena(id: number, now: number) { arenaOf(id)?.leave(id, now) }
const iceServers = (() => {
  try { return JSON.parse(process.env.GAME_ICE_SERVERS ?? '') as object[] } catch { return [{ urls: 'stun:stun.l.google.com:19302' }] }
})()
const voice = new Voice({
  pose: id => { const c = online.get(id); return c && !c.watching ? c.pose : undefined },
  team: id => festival.teamOf(id),
  muted: id => !!ops.active(id, 'mute'),
})
const fleet = new Fleet()
const saved = new Map<number, Pose>()
const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
let recordsPending = false
function broadcastRecords() {
  const people = db.prepare('SELECT id,name FROM people').all()
  const memories = db.prepare('SELECT * FROM memories').all()
  const mail = letterRecords(db, festival.unlocked)
  const ranks = festival.publicRecords()
  const votes = festival.ballots()
  for (const [id, c] of online) {
    const voted = votes.filter((v) => v.id === id).map((v) => v.category)
    if (c.ws.bufferedAmount > 512 * 1024) c.ws.close(1013)
    else c.ws.send(JSON.stringify({ records: { people, memories, ...mail(id, c.role !== 'SPECTATOR'), ranks, voted } }))
  }
}
function participants() {
  return Array.from(online.values()).filter(c => !c.watching).map(c => c.pose)
}
function resetPlayer(c: Client) {
  const id = c.pose.id
  fleet.release(id)
  festival.exclude(id)
  c.ride = null
  c.sit = null
  c.sx = c.sz = 0
  skateRuns.delete(c.pose.id)
  c.last = c.vy = c.end = 0
  c.jump = false
  Object.assign(c.pose, spawns[id - 1], { y: 0, state: 'idle' })
}
const controlFail = '요청을 확인해 주세요.'
function control(c: Client, m: Record<string, unknown>, now: number) {
  const actor = c.pose.id
  const admin = c.role === 'SUPER_ADMIN' || c.role === 'OPERATOR'
  const { type, action, target } = m
  if (type === 'observe') {
    if (c.role === 'PLAYER' || typeof m.active !== 'boolean' || (c.role === 'SPECTATOR' && !m.active))
      return '관전 권한을 확인하세요.'
    if (c.watching !== m.active) resetPlayer(c)
    c.watching = m.active
    return true
  }
  if (!admin) return '관리자만 실행할 수 있어요.'
  if (type === 'manage') {
    if (typeof target !== 'number' || !Number.isSafeInteger(target)) return '대상을 선택하세요.'
    const person = db.prepare('SELECT invite FROM people WHERE id=?').get(target)
    if (!person) return '등록되지 않은 참가자입니다.'
    const other = online.get(target)
    const result = ops.manage(actor, c.role, target, roleFor(target, person.invite), m, !!other)
    if (result !== true) return result
    if (action === 'role' || action === 'ban' || action === 'kick') {
      for (const [key, entry] of socketTickets) if (entry.session.id === target) socketTickets.delete(key)
      festival.exclude(target)
      dropArena(target, now)
      saved.delete(target)
      if (other) {
        resetPlayer(other)
        online.delete(target)
        other.ws.close(action === 'role' ? 4010 : action === 'ban' ? 4005 : 4004)
      }
    } else if (other && (action === 'warn' || action === 'mute' || action === 'spawn')) {
      if (action === 'spawn') resetPlayer(other)
      other.ws.send(JSON.stringify({ error: '운영자 안내 · ' + m.reason }))
    }
    return true
  }
  if (action === 'deleteLetter' || action === 'reviewLetter' || action === 'dismissLetter') {
    if (c.role !== 'SUPER_ADMIN') return '총관리자만 처리할 수 있습니다.'
    return letterCommand(db, actor, true, m, festival.unlocked)
  }
  if (action === 'tournamentStart' && rooms[m.value as ArenaKind]) {
    if (tournament && !tournament.done) return '진행 중인 토너먼트가 있어요.'
    const ids = [...online].filter(([id, o]) => !o.watching && !arenaOf(id)).map(([id]) => id)
    if (ids.length < 2) return '토너먼트에는 접속한 참가자가 2명 이상 필요해요.'
    tournament = new Tournament(m.value as ArenaKind, ids)
    tournamentAt = 0
    return true
  }
  if (action === 'tournamentStop') {
    if (tournament) rooms[tournament.kind].abort(now)
    tournament = null
    return true
  }
  if ((action === 'arenaStart' || action === 'arenaAbort') && rooms[m.value as ArenaKind]) {
    const room = rooms[m.value as ArenaKind]
    const result = action === 'arenaStart' ? room.start(now, true) : room.abort(now)
    return result
  }
  // Staff movement tools (fly, speed, teleport) are never available during ranked activity, so they cannot distort records or scores.
  if ((action === 'fly' || action === 'speed' || action === 'teleport') && m.value !== false && m.value !== 1 &&
      (skateRuns.has(actor) || festival.inMatch(actor)))
    return '기록 도전이나 이벤트 참가 중에는 비행·속도·순간이동을 쓸 수 없어요.'
  if (action === 'fly') { // staff avatar flight (noclip); never while in a vehicle, train or match
    if (typeof m.value !== 'boolean') return controlFail
    if (m.value && (c.ride || fleet.mounted(actor) || arenaOf(actor) || c.watching)) return '차량·열차·경기·관전 중에는 비행할 수 없어요.'
    c.fly = m.value; c.fvy = 0
    if (!m.value) c.vy = 0
    return true
  }
  if (action === 'speed') {
    if (typeof m.value !== 'number' || ![1, 2, 3].includes(m.value)) return controlFail
    c.mult = m.value
    return true
  }
  if (action === 'teleport') { // staff moves their own avatar next to a player (same landing rules as the map)
    const other = typeof target === 'number' ? online.get(target) : undefined
    if (!other || other === c || other.watching || c.ride || fleet.mounted(actor) || arenaOf(actor)) return '이동할 수 없는 대상이에요.'
    const spot = { x: other.pose.x + 1.2, z: other.pose.z + 1.2 }
    const [rx, rz] = c.fly ? [spot.x, spot.z] : resolve(spot.x, spot.z, other.pose.y)
    Object.assign(c.pose, { x: rx, z: rz, y: Math.max(other.pose.y, height(rx, rz)) })
    c.sx = c.sz = 0
    return true
  }
  if (action === 'voiceMode' && (m.value === 'free' || m.value === 'one')) { voice.setMode(m.value, now); return true }
  if (action === 'voiceRelease') { voice.release(now); return true }
  if (action === 'removeChat' && typeof target === 'number') {
    festival.chat = festival.chat.filter(entry => entry.id !== target)
    return true
  }
  return festival.command(c.pose, true, m, now, participants(), () => {}) ?? '지원하지 않는 명령입니다.'
}
function receive(c: Client, m: Record<string, unknown>) {
  const { pose: p, ws } = c,
    now = Date.now()
  const fail = (message = '요청을 확인해 주세요.') => ws.send(JSON.stringify({ error: message }))
  if (!m || typeof m !== 'object' || 'id' in m) return fail()
  const { type, x, z, run, jump, index } = m
  if (type === 'admin' || type === 'observe' || type === 'manage') {
    const action = typeof m.action === 'string' && /^[a-zA-Z]{1,32}$/.test(m.action) ? m.action : type
    let target = typeof m.target === 'number' && Number.isSafeInteger(m.target) ? m.target : null
    if (typeof index === 'number' && Number.isSafeInteger(index)) {
      if (action.endsWith('Letter')) target = Number(db.prepare('SELECT author FROM letter_reports WHERE id=?').get(index)?.author) || null
      if (action === 'dismissReport') target = index
    }
    const reason = type === 'manage' && valid(m.reason, 140) ? m.reason : ''
    let result
    try {
      result = control(c, m, now)
    } finally {
      ops.log(p.id, action, target, reason, result === undefined ? 'server' : typeof result === 'string' ? 'denied' : null)
    }
    if (typeof result === 'string') return fail(result)
    if (type === 'admin') recordsPending = true
    ws.send(JSON.stringify({ ok: type, ...(typeof result === 'object' ? result : {}) }))
    return
  }
  if (c.watching) return
  if (type === 'solo' || type === 'leaderboard') {
    if (type === 'leaderboard') {
      if (now - c.lbAt < 1000) return
      c.lbAt = now
      ws.send(JSON.stringify({ leaderboard: leaderboard(db) }))
      return
    }
    const act = m.action
    if (act === 'cancel') { soloSessions.delete(p.id); return }
    if (arenaOf(p.id)) return fail('경기에서 나온 뒤 플레이해 주세요.')
    if (act === 'start') {
      const game = solo[m.game as SoloId]
      const level = m.level === undefined ? 0 : m.level
      if (!game || typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level >= game.levels) return fail()
      if (now - c.soloAt < 1500) return fail('잠시 후 다시 시작해 주세요.')
      c.soloAt = now
      const seed = randomInt(1, 2 ** 31 - 1)
      soloSessions.set(p.id, { game: m.game as SoloId, seed, level, at: now })
      ws.send(JSON.stringify({ solo: { started: { game: m.game, seed, level, limit: game.limit } } }))
      return
    }
    if (act === 'submit') {
      const s = soloSessions.get(p.id)
      soloSessions.delete(p.id) // single use: the same run can never be submitted twice
      if (!s) return fail('진행 중인 게임이 없어요.')
      const game = solo[s.game], elapsed = now - s.at
      if (elapsed > game.limit + 120000) return fail('시간이 지나 기록할 수 없어요.')
      let outcome
      try {
        outcome = game.run(game.make(s.seed, s.level), m.log as number[][], game.limit)
        const last = (m.log as number[][]).at(-1)?.[0] ?? 0
        if (last > elapsed + 2500) throw Error('bad log') // cannot claim more play time than actually elapsed
      } catch {
        return fail('기록을 확인할 수 없어요.')
      }
      db.prepare('INSERT INTO solo_results(player,game,at,score,level) VALUES(?,?,?,?,?)').run(p.id, s.game, now, outcome.score, s.level)
      const best = Number(db.prepare('SELECT MAX(score) best FROM solo_results WHERE player=? AND game=?').get(p.id, s.game)?.best)
      ws.send(JSON.stringify({ solo: { result: { game: s.game, score: outcome.score, won: outcome.won, best } } }))
      return
    }
    return fail()
  }
  if (type === 'skate') {
    if (m.action === 'cancel') { if (skateRuns.delete(p.id)) ws.send(JSON.stringify({ skate: { run: null } })); return }
    if (m.action !== 'start') return fail()
    if (!onBryantIce(p.x, p.z) || !nearSkateStart(p.x, p.z) || p.state === 'sit' || c.ride || fleet.mounted(p.id) || arenaOf(p.id))
      return fail('브라이언트 파크 스케이트장의 출발선에서 시작해 주세요.')
    if (c.fly || c.mult !== 1) return fail('관리자 비행·속도 도구를 끄면 기록에 도전할 수 있어요.')
    skateRuns.set(p.id, { start: now, next: 0 })
    ws.send(JSON.stringify({ skate: { run: { ms: 0, next: 0, total: skateCourse.length } } }))
    return
  }
  if (type === 'sit') {
    if (c.sit !== null) {
      const s = SEATS[c.sit]
      const spot = standSpots(s).find(q => { const [rx, rz] = resolve(q.x, q.z, p.y); return rx === q.x && rz === q.z }) ?? standSpots(s)[0]
      Object.assign(p, { x: spot.x, z: spot.z, y: height(spot.x, spot.z), state: 'idle' })
      c.sit = null
      return
    }
    if (c.ride || fleet.mounted(p.id) || arenaOf(p.id)) return fail('차량, 열차, 경기에서 나온 뒤 앉을 수 있어요.')
    const seat = nearSeat(p.x, p.z)
    if (!seat) return fail('앉을 수 있는 의자 가까이에서 눌러 주세요.')
    if ([...online.values()].some(o => o.sit === seat.id)) return fail('이미 누군가 앉아 있어요.')
    Object.assign(p, { x: seat.x, z: seat.z, y: height(seat.x, seat.z), yaw: seat.yaw, state: 'sit' })
    c.sit = seat.id
    c.dx = c.dz = c.vy = 0
    return
  }
  if (type === 'arena') {
    const room = rooms[m.kind as ArenaKind]
    const act = m.action, mine = arenaOf(p.id)
    if (act === 'join') {
      if (!room) return fail()
      if (c.ride || fleet.mounted(p.id) || (mine && mine !== room)) return fail('열차나 차량, 다른 경기에서 나온 뒤 참가해 주세요.')
      const result = room.join(p.id)
      if (typeof result === 'string') return fail(result)
    } else if (act === 'leave') {
      if (!mine) return fail()
      mine.leave(p.id, now)
    } else if (act === 'ready') {
      if (!mine) return fail()
      const result = mine.ready(p.id, m.value === true)
      if (typeof result === 'string') return fail(result)
    } else if (act === 'fire' || act === 'reload' || act === 'tackle' || act === 'trap') {
      if (!mine) return
      const aim = { yaw: Number(m.yaw), pitch: Number(m.pitch) }
      const staff = c.role === 'SUPER_ADMIN' || c.role === 'OPERATOR'
      // Aim assist exists for staff test matches only: refused as soon as any regular participant is in the room.
      const assist = act === 'fire' && m.assist === true && staff && [...mine.players.keys()].every(pid => online.get(pid)?.role !== 'PLAYER' && online.has(pid))
      if (act === 'fire') mine.fire(p.id, now, aim, assist)
      else if (act === 'reload') mine.reload(p.id, now)
      else mine.action(p.id, act, now)
    } else return fail()
    ws.send(JSON.stringify({ ok: 'arena' }))
    return
  }
  if (type === 'voice') {
    const action = m.action
    if (action === 'on' || action === 'off') voice.enable(p.id, action === 'on', now)
    else if (action === 'floor') {
      const result = m.value === 'release' ? voice.release(now, p.id) : voice.request(p.id, now)
      if (typeof result === 'string') return fail(result)
    } else if (action === 'signal' && typeof m.to === 'number' && Number.isSafeInteger(m.to) && cleanSignal(m.data)) {
      const peer = online.get(m.to)
      if (!peer || !voice.canLink(p.id, m.to)) return fail('음성 연결 대상을 확인해 주세요.')
      peer.ws.send(JSON.stringify({ voice: { signal: { from: p.id, data: cleanSignal(m.data) } } }))
    } else return fail()
    return
  }
  if ((type === 'chat' || type === 'wall' && m.action === 'write') && ops.active(p.id, 'mute'))
    return fail('현재 채팅이 제한되어 있습니다.')
  if (type === 'letter') {
    const result = letterCommand(db, p.id, false, m, festival.unlocked)
    if (typeof result === 'string') return fail(result)
    recordsPending = true
    ws.send(JSON.stringify({ ok: type }))
    return
  }
  const vehicle = fleet.mounted(p.id)
  if (type === 'drive') {
    if (!vehicle || typeof x !== 'number' || typeof z !== 'number' ||
        !(Math.abs(x) <= 1 && Math.abs(z) <= 1) || typeof m.brake !== 'boolean') return fail()
    c.dx = x
    c.dz = z
    c.brake = m.brake
    c.last = now
    return
  }
  if (type === 'vehicle') {
    if (c.ride || (!vehicle && !festival.canBoard(p.id)) ||
        (vehicle ? !fleet.leave(p, m.recover === true) : !fleet.board(p, index))) {
      return fail(vehicle ? '속도를 줄이고 빈 쪽에서 내리거나 차량을 복구해 주세요.' : '빈 차량 가까이에서 탑승해 주세요.')
    }
    if (vehicle) festival.recover(p.id)
    c.last = c.vy = c.end = 0
    c.jump = false
    return
  }
  if (type === 'input') {
    if (vehicle) return
    if (
      typeof x !== 'number' ||
      typeof z !== 'number' ||
      !(Math.hypot(x, z) <= 1.001) ||
      typeof run !== 'boolean' ||
      typeof jump !== 'boolean'
    )
      return fail()
    c.dx = x * (run ? 11 : 7)
    c.dz = z * (run ? 11 : 7)
    c.inp = { x, z, run, jump, slide: m.slide === true }
    c.fvy = typeof m.vy === 'number' && Math.abs(m.vy) <= 1 ? m.vy : 0
    if (typeof m.yaw === 'number' && typeof m.pitch === 'number' && Number.isFinite(m.yaw) && Number.isFinite(m.pitch))
      c.aim = { yaw: m.yaw, pitch: m.pitch }
    c.jump ||= jump
    c.last = now
    return
  }
  if (type === 'travel' && typeof index === 'number' && Number.isInteger(index) && places[index]) {
    if (c.ride) return fail('역에서 하차한 뒤 이동해 주세요.')
    if (vehicle) return fail('차량에서 내린 뒤 이동해 주세요.')
    if (!festival.canTravel(p.id) || now < c.travel) return fail('이벤트가 끝나거나 잠시 기다린 뒤 이동해 주세요.')
    const target =
      index === 0
        ? spawns[p.id - 1]
        : arrival(
            index,
            participants().filter((v) => v !== p),
          )
    Object.assign(p, {
      x: target.x,
      z: target.z,
      y: height(target.x, target.z),
      yaw: index === 21 ? -Math.PI / 2 : index === 22 || index === 20 ? Math.PI : index >= 11 ? 0 : index === 1 ? -Math.PI / 2 : Math.PI,
    })
    c.travel = now + 800
    c.last = c.vy = 0
    c.jump = false
    return
  }
  if (type === 'ride' && !vehicle && festival.canTravel(p.id)) {
    const error = rideCommand(c, m, online.values(), now)
    if (error) return fail(error)
    c.last = c.vy = c.end = 0
    c.jump = false
    return
  }
  if (c.ride && type === 'festival') return fail('하차한 뒤 참가해 주세요.')
  if (type === 'wave' || type === 'celebrate' || type === 'bell' || type === 'cookie') {
    if (c.end > now) return
    if (type === 'bell' || type === 'cookie') {
      const place = places[type === 'bell' ? 1 : 6]
      const counter = type === 'cookie' ? counterAt(p.x, p.z) : -1
      if (counter < 0 && Math.hypot(p.x - place.x, p.z - place.z) > 12) return fail()
      for (const peer of online.values()) peer.ws.send(JSON.stringify({ sound: type, from: p.id, counter }))
    }
    c.gesture = type === 'wave' ? type : 'celebrate'
    c.end = now + 1800
    return
  }
  if (type === 'festival' && (c.fly || c.mult !== 1) && ['join', 'collect', 'throw', 'answer', 'dance'].includes(String(m.action)))
    return fail('관리자 비행·속도 도구를 끄고 참가해 주세요.')
  const handled = festival.command(p, false, m, now, participants(), effect => {
    const packet = JSON.stringify({ effect })
    for (const peer of online.values()) if (peer.ws.bufferedAmount < 32768) peer.ws.send(packet)
  })
  if (handled !== undefined) {
    if (typeof handled === 'string') return fail(handled)
    if (type === 'festival' && m.action === 'dance') {
      c.gesture = index === 1 ? 'danceSpin' : 'dance'
      c.end = now + 9000
    }
    if (type !== 'festival' || m.action !== 'throw') ws.send(JSON.stringify({ ok: type }))
    return
  }
  let changes
  if (type === 'memory' && valid(m.title, 30) && valid(m.story, 500)) {
    changes = db
      .prepare('INSERT OR IGNORE INTO memories VALUES(?,?,?)')
      .run(p.id, m.title.trim().normalize(), m.story.trim()).changes
  } else if (
    type === 'vote' &&
    festival.voting === 'open' &&
    typeof index === 'number' &&
    Number.isInteger(index) &&
    typeof m.candidate === 'number' &&
    Number.isInteger(m.candidate)
  ) {
    changes = festival.vote(p.id, index, m.candidate)
  } else return fail()
  if (!changes) return fail('이미 제출했거나 유효하지 않은 후보입니다.')
  recordsPending = true
  ws.send(JSON.stringify({ ok: type }))
}
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', origin)
  if (url.pathname !== '/live') {
    if (dev && req.url?.startsWith('/_next/')) return upgrade(req, socket, head)
    return socket.destroy()
  }
  const reject = () => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  if (!matchesOrigin(req) || limited(req, 'ws', 240)) return reject()
  try {
    const ticket = url.searchParams.get('ticket')
    const pending = ticket ? socketTickets.get(ticket) : undefined
    if (ticket) socketTickets.delete(ticket)
    const s = pending && pending.expires > Date.now() ? pending.session : ticket ? undefined : session(req)
    if (!s || s.expires <= Date.now() || ops.active(s.id, 'ban')) return reject()
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const { id, expires, role } = s
      const old = online.get(id)
      old?.ws.close(4001, 'duplicate')
      if (old) festival.away(id)
      const hadVehicle = !!fleet.mounted(id)
      fleet.release(id)
      const pose: Pose = {
        ...((old?.ride || hadVehicle ? undefined : old?.pose || saved.get(id)) || { id, ...spawns[id - 1], y: 0, state: 'idle' }),
      }
      const c: Client = {
        ws,
        pose,
        expires,
        last: 0,
        dx: 0,
        dz: 0,
        vy: 0,
        jump: false,
        gesture: 'idle',
        end: 0,
        ride: null,
        travel: 0,
        alive: true,
        brake: false,
        role,
        watching: role === 'SPECTATOR',
        latency: null,
        pingAt: 0,
        vehicles: '',
        sit: null,
        fly: false,
        fvy: 0,
        mult: 1,
        sx: 0,
        sz: 0,
        soloAt: 0,
        lbAt: 0,
        inp: { x: 0, z: 0, run: false, jump: false, slide: false },
        aim: { yaw: 0, pitch: 0 },
      }
      online.set(id, c)
      saved.delete(id)
      arenaOf(id)?.reconnect(id)
      ws.on('error', () => ws.terminate())
      ws.on('close', () => {
        if (online.get(id) !== c) return
        if (!c.ride && !fleet.mounted(id)) saved.set(id, pose)
        else saved.delete(id)
        fleet.release(id)
        festival.away(id)
        voice.leave(id, Date.now())
        dropArena(id, Date.now())
        soloSessions.delete(id)
        skateRuns.delete(id)
        if (inArena.has(id)) saved.delete(id)
        online.delete(id)
      })
      ws.on('pong', () => {
        if (c.pingAt) c.latency = Math.round(performance.now() - c.pingAt)
        c.alive = true
      })
      let start = Date.now(),
        count = 0
      ws.on('message', (data, binary) => {
        if (Date.now() - start >= 1000) {
          start = Date.now()
          count = 0
        }
        if (online.get(id) !== c || Date.now() >= expires || binary || ++count > 40) return ws.close(1008)
        try {
          receive(c, JSON.parse(data.toString()))
        } catch (e) {
          if (e instanceof SyntaxError) ws.close(1007)
          else {
            festival.errors++
            ws.send(JSON.stringify({ error: '저장 상태를 다시 확인해 주세요.' }))
          }
        }
      })
      recordsPending = true
    })
  } catch {
    socket.destroy()
  }
})
setInterval(() => {
  for (const { ws, alive } of online.values()) if (!alive) ws.terminate()
  for (const c of online.values()) {
    c.alive = false
    c.pingAt = performance.now()
    c.ws.ping()
  }
}, 10000).unref()

let cpuAt = performance.now(), cpuLast = process.cpuUsage()
let arenaWasActive = false
let tick = 0,
  previous = performance.now()
setInterval(() => {
  const t = performance.now(),
    dt = Math.min(0.05, (t - previous) / 1000),
    now = Date.now()
  previous = t
  if (!online.size && (tick = (tick + 1) % 15)) return
  const train = trainDistance(now / 1000)
  updateTrain(train)
  for (const [id, c] of online) {
    if (now >= c.expires) {
      c.ws.close(4003)
      dropArena(id, now)
      fleet.release(id)
      festival.away(id)
      online.delete(id)
      continue
    }
    const p = c.pose
    if (c.watching) continue
    const room = arenaOf(id)
    if (room && inMatch(room)) continue
    const active = now - c.last < 450 && !festival.frozen(id)
    if (c.sit !== null) {
      if (active && (c.dx || c.dz || c.jump)) c.sit = null
      else { p.state = 'sit'; continue }
    }
    if (c.fly) {
      if (c.ride || fleet.mounted(id) || (room && inMatch(room)) || c.role === 'PLAYER' || c.role === 'SPECTATOR') c.fly = false
      else {
        const sp = (c.inp.run ? 30 : 16) * c.mult
        const [fx, fz] = boundary(p.x + (active ? c.inp.x : 0) * sp * dt, p.z + (active ? c.inp.z : 0) * sp * dt)
        const ground = height(fx, fz)
        Object.assign(p, { x: fx, z: fz, y: Math.min(200, Math.max(ground, p.y + (active ? c.fvy : 0) * sp * dt)), state: 'jump' })
        if (active && (c.inp.x || c.inp.z)) p.yaw = Math.atan2(c.inp.x, c.inp.z)
        c.vy = 0; c.sx = c.sz = 0
        continue
      }
    }
    const vehicle = fleet.mounted(id)
    if (vehicle) {
      const drive = active && !festival.holdRace(id)
      fleet.step(vehicle, p, drive ? c.dz : 0, drive ? c.dx : 0, !drive || c.brake, dt)
      continue
    }
    if (c.ride && stepRider(c, online.values(), now, dt, active)) continue
    const dx = active ? c.dx * c.mult : 0,
      dz = active ? c.dz * c.mult : 0
    const ground = height(p.x, p.z)
    // Ice: velocity is integrated with inertia and low friction (src/skate.ts); the client only sends the wanted direction.
    const ice = onSkate(p.x, p.z)
    if (ice && p.y <= ground + 0.04) {
      const v = skateStep({ x: c.sx, z: c.sz }, { x: dx, z: dz }, active, dt)
      c.sx = v.x; c.sz = v.z
    } else if (!ice) c.sx = c.sz = 0
    const speed = Math.hypot(c.sx, c.sz)
    if (ice && speed > .6) p.yaw = Math.atan2(c.sx, c.sz)
    else if (dx || dz) p.yaw = Math.atan2(dx, dz)
    if (active && c.jump && p.y <= ground + 0.04) c.vy = 9.5
    c.jump = false
    const [ox, oz] = [p.x, p.z]
    const [x, z] = boundary(p.x + (ice ? c.sx : dx) * dt, p.z + (ice ? c.sz : dz) * dt)
    ;[p.x, p.z] = resolve(x, z, p.y)
    if (ice) { // hitting the fence or another obstacle costs most of the speed
      const ax = (p.x - ox) / dt, az = (p.z - oz) / dt
      if (Math.hypot(ax - c.sx, az - c.sz) > 1.5) { c.sx = ax * .35; c.sz = az * .35 }
    }
    const floor = height(p.x, p.z)
    c.vy -= 28 * dt
    p.y = Math.max(floor, p.y + c.vy * dt)
    if (p.y === floor) c.vy = 0
    p.state =
      now < c.end && (c.gesture !== 'dance' && c.gesture !== 'danceSpin' || festival.dancing(p))
        ? c.gesture
        : c.vy !== 0
          ? c.vy > 0
            ? 'jump'
            : 'fall'
          : ice && speed > .4
            ? 'skate'
          : Math.hypot(dx, dz) > 7.1
            ? 'run'
            : dx || dz
              ? 'walk'
              : festival.dancing(p) ? 'dance' : 'idle'
  }
  for (const [id, run] of skateRuns) { // Skate Dash: checkpoints in order, server-side positions only
    const c = online.get(id)
    if (!c || c.fly || c.mult !== 1 || !onBryantIce(c.pose.x, c.pose.z) || now - run.start > 180000) { // staff tools void a run
      skateRuns.delete(id)
      c?.ws.send(JSON.stringify({ skate: { run: null } }))
      continue
    }
    const target = skateCourse[run.next]
    if (Math.hypot(c.pose.x - target.x, c.pose.z - target.z) >= SKATE_RADIUS || (run.next === 0 && now - run.start < 300)) continue
    run.next++
    if (run.next < skateCourse.length) { c.ws.send(JSON.stringify({ skate: { run: { ms: now - run.start, next: run.next, total: skateCourse.length } } })); continue }
    skateRuns.delete(id)
    const ms = now - run.start
    db.prepare('INSERT INTO skate_records(player,ms,at) VALUES(?,?,?)').run(id, ms, now)
    const best = Number(db.prepare('SELECT MIN(ms) best FROM skate_records WHERE player=?').get(id)?.best)
    const rank = 1 + Number(db.prepare('SELECT COUNT(*) n FROM (SELECT MIN(ms) b FROM skate_records GROUP BY player) WHERE b < ?').get(best)?.n)
    c.ws.send(JSON.stringify({ skate: { run: null, result: { ms, best, rank } } }))
  }
  for (const [kind, room] of Object.entries(rooms) as [ArenaKind, Arena][]) {
    for (const [id, c] of online) if (room.has(id) && inMatch(room)) {
      room.setInput(id, { dx: c.inp.x, dz: c.inp.z, run: c.inp.run, jump: c.inp.jump, slide: c.inp.slide }, c.aim)
      c.inp.jump = false
    }
    if (room.phase === 'ready') room.start(now)
    room.tick(now, dt)
    const done = room.takeResult()
    if (tournament && tournament.kind === kind && !tournament.done) {
      if (!tournament.running && room.phase === 'waiting' && !room.players.size && now >= tournamentAt) {
        const ids = tournament.begin().filter(id => online.has(id) && !arenaOf(id))
        if (ids.length < 2) tournament.skip()
        else for (const id of ids) { room.join(id); room.ready(id, true) } // everyone ready => automatic countdown
      } else if (tournament.running && room.phase === 'waiting' && !room.players.size) tournament.skip()
      if (done) { tournament.record(done.result); tournamentAt = now + 3000 }
    }
    if (done) {
      const match = Number(db.prepare('SELECT COALESCE(MAX(match),0)+1 AS n FROM arena_results').get()?.n)
      const insert = db.prepare('INSERT INTO arena_results(match,kind,at,id,rank,score,winner) VALUES(?,?,?,?,?,?,?)')
      for (const r of done.result) insert.run(match, done.kind, now, r.id, r.rank, r.score, Number(done.winners.includes(r.id)))
    }
    const o = arenaPos[kind]
    for (const rp of room.players.values()) {
      const c = online.get(rp.id)
      if (!c || !rp.connected || !inMatch(room)) continue
      inArena.add(rp.id)
      const v = Math.hypot(rp.vx, rp.vz)
      Object.assign(c.pose, { x: o.x + rp.x, z: o.z + rp.z, y: rp.y, yaw: rp.yaw,
        state: rp.y > 0.1 ? 'jump' : v > 8 ? 'run' : v > 0.5 ? 'walk' : 'idle' })
    }
  }
  for (const id of inArena) {
    const c = online.get(id)
    if (!c) inArena.delete(id)
    else if (!arenaOf(id)) { inArena.delete(id); resetPlayer(c) }
  }
  try {
    if (festival.tick(now, participants(), id => {
      fleet.release(id)
      const c = online.get(id)!
      c.ride = null
      c.last = c.vy = c.end = 0
      c.jump = false
    })) recordsPending = true
  } catch {
    festival.errors++
  }
  if (!online.size || ++tick % 3) return
  if (recordsPending) {
    recordsPending = false
    try {
      broadcastRecords()
    } catch {
      for (const { ws } of online.values())
        ws.send(JSON.stringify({ error: '이벤트를 불러오지 못했습니다. 새로고침해 주세요.' }))
    }
  }
  const frame = encodeFrame(
    train,
    participants(),
  )
  const vehicles = JSON.stringify({ vehicles: fleet.vehicles })
  let view: ReturnType<Festival['view']> | undefined
  if (tick % 15 === 0) {
    try { view = festival.view(now) }
    catch { festival.errors++ }
  }
  for (const c of online.values()) if (c.ws.bufferedAmount < 32768) {
    const { ws } = c
    ws.send(frame)
    if (c.vehicles !== vehicles) {
      ws.send(vehicles)
      c.vehicles = vehicles
    }
  }
  if (tick % 3 === 0) {
    const views = Object.values(rooms).filter(r => r.players.size || r.queue.length).map(r => r.view(now))
    if (views.length || arenaWasActive || tournament) {
      // Interest-based: players in/queued for an arena and staff get 10 Hz, everyone else only a 1 Hz lobby summary.
      const packet = JSON.stringify({ arena: views, tournament: tournament?.view() ?? null })
      const slow = tick % 30 === 0
      for (const [id, c] of online) {
        const interested = c.watching || c.role !== 'PLAYER' || !!arenaOf(id) || views.some(v => v.queue.includes(id))
        if ((interested || slow || !arenaWasActive) && c.ws.bufferedAmount < 32768) c.ws.send(packet)
      }
    }
    arenaWasActive = views.length > 0 || !!tournament
  }
  if (tick % 30 === 0) {
    for (const id of voice.on) if (!online.has(id)) voice.leave(id, Date.now())
    voice.tick(Date.now())
    for (const [id, c] of online) if (!c.watching && c.ws.bufferedAmount < 32768)
      c.ws.send(JSON.stringify({ voice: { on: voice.on.has(id), peers: voice.peers(id), allowed: voice.linkable(id), mode: voice.mode, speaker: voice.speaker, iceServers } }))
  }
  if (view) {
    const usage = process.cpuUsage(cpuLast)
    const cpu = Math.round((usage.user + usage.system) / (t - cpuAt) / 10)
    cpuLast = process.cpuUsage()
    cpuAt = t
    for (const [id, c] of online) {
      if (c.ws.bufferedAmount >= 32768) continue
      const admin = c.role === 'SUPER_ADMIN' || c.role === 'OPERATOR'
      const packet = view(id, admin, c.pose)
      c.ws.send(JSON.stringify({ festival: packet }))
      if (c.role !== 'PLAYER') {
        try {
          const staff = { role: c.role, watching: c.watching, connected: [...online.keys()],
            latency: c.latency, cpu, rss: Math.round(process.memoryUsage().rss / 1048576),
            ...(admin ? ops.dashboard() : {}) }
          c.ws.send(JSON.stringify({ staff }))
        } catch { festival.errors++ }
      }
    }
  }
}, 1000 / 30)
server.listen(port, host, () => console.info('Village listening on', port))
