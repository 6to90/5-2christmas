import { initialize } from './src/database.ts'
import { classLaunchGeneration, isClassLaunchDatabase, worldDatabasePath } from './src/world-database.ts'
import { encodeFrame } from './src/frames.ts'
import { Fleet } from './src/vehicles.ts'
import { Festival, validText as valid } from './src/festival-server.ts'
import next from 'next'
import { createServer, type IncomingMessage } from 'node:http'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { SEATS, nearSeat, standSpots } from './src/park.ts'
import { Voice, cleanSignal } from './src/voice.ts'
import { Operations, type Role } from './src/operations.ts'
import { rideCommand, stepRider, type Rider } from './src/train.ts'
import { letterCommand, letterRecords } from './src/letters.ts'
import { DatabaseSync, backup } from 'node:sqlite'
import { WebSocketServer, type WebSocket, type RawData } from 'ws'
import { HttpLiveSocket } from './src/http-live-server.ts'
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
const configuredDbPath = process.env.GAME_DB || (dev ? '.private/dev.sqlite' : '')
const dbPath = worldDatabasePath(configuredDbPath, origin, dev)
const classLaunch = isClassLaunchDatabase(origin, dev, configuredDbPath)
if (!dbPath)
  throw Error('Check GAME_DB')
const adminCode = process.env.GAME_ADMIN_CODE
const classCode = process.env.GAME_CLASS_CODE?.trim() || ''
const sameCode = (a: string, b: string) => timingSafeEqual(Buffer.from(hash(a), 'hex'), Buffer.from(hash(b), 'hex'))
const adminInvite = adminCode ? hash(adminCode) : null
if (dev && dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true })
const db = new DatabaseSync(dbPath)
if (!dev && dbPath !== ':memory:' && db.prepare("SELECT 1 FROM sqlite_schema WHERE name='people'").get()
    && !db.prepare("SELECT 1 FROM sqlite_schema WHERE name='audit_log'").get()) {
  await backup(db, dbPath + '.pre-omega-' + Date.now())
}
initialize(db)
const festival = new Festival(db)
const ops = new Operations(db, adminInvite)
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
function limitedKey(key: string, max: number) {
  const count = (attempts.get(key) || 0) + 1
  attempts.set(key, count)
  return count > max
}
function limited(req: IncomingMessage, group: string, max: number) {
  return limitedKey(group + ':ip:' + req.socket.remoteAddress, max)
}
function limitedAccount(id: number, group: string, max: number) {
  return limitedKey(group + ':account:' + id, max)
}
const server = createServer(async (req, res) => {
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.url === '/live/poll') return handleHttpPoll(req, res)
  if (req.url?.startsWith('/game-archive/')) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
    if (req.method !== 'GET') { res.statusCode = 405; return res.end('Method not allowed') }
    const current = session(req)
    if (!current || ops.active(current.id, 'ban')) { res.statusCode = 403; return res.end('Sign in required') }
    const game = req.url.slice('/game-archive/'.length)
    if (!['combo', 'drone', 'smash'].includes(game)) { res.statusCode = 404; return res.end('Game not found') }
    try {
      return res.end(readFileSync(new URL('./archive-games/' + game + '.txt', import.meta.url), 'utf8'))
    } catch { res.statusCode = 503; return res.end('Game unavailable') }
  }
  if (req.url !== '/session') return handle(req, res)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  const reply = (status: number, value: unknown) => {
    res.statusCode = status
    res.end(JSON.stringify(value))
  }
  try {
    if (req.method === 'GET') {
      // A coarse, record-free deployment verification signal. No names, counts or secrets.
      if (classLaunch) {
        res.setHeader('X-Map-Generation', classLaunchGeneration)
        res.setHeader('X-Map-Empty', db.prepare('SELECT 1 FROM people LIMIT 1').get() ? 'no' : 'yes')
      }
      const s = session(req)
      if (s && ops.active(s.id, 'ban')) return reply(403, '접속이 제한되었습니다. 운영자에게 문의해 주세요.')
      // A school network can put the whole class behind one shared address.
      if (s && (limitedAccount(s.id, 'ticket', 24) || limited(req, 'ticket', 960))) return reply(429, '잠시 후 다시 연결해 주세요.')
      return reply(200, s ? { id: s.id, name: s.name, ticket: issueSocketTicket(s) } : classCode ? { requiresClassCode: true } : null)
    }
    if (!['POST', 'DELETE'].includes(req.method || '') || !matchesOrigin(req) ||
        req.headers['content-type'] !== 'application/json')
      return reply(403, '입장 요청을 확인해 주세요.')
    if (req.method === 'POST') {
      if (limited(req, 'login', 90)) return reply(429, '잠시 후 시도해 주세요.')
      if (session(req)) return reply(409, '이미 입장했습니다. 새로고침해 주세요.')
    }
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of req) {
      if ((bytes += chunk.length) > 1024) return reply(413, '입력 길이를 확인해 주세요.')
      chunks.push(chunk)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString())
    if (req.method === 'DELETE') {
      const s = session(req)
      if (!s) return reply(401, '로그인 상태가 끝났어요. 복구 코드를 보관하고 새로고침해 주세요.')
      const recoveryCode = typeof body?.recoveryCode === 'string' ? body.recoveryCode.trim().toLowerCase() : ''
      if (!/^[a-f0-9]{32}$/.test(recoveryCode)) return reply(400, '복구 코드를 확인해 주세요.')
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare('INSERT INTO account_recovery(id,code_hash) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash')
          .run(s.id, hash('recovery:' + recoveryCode))
        db.prepare('UPDATE people SET session=NULL,expires=0 WHERE id=?').run(s.id)
        db.exec('COMMIT')
      } catch (error) { db.exec('ROLLBACK'); throw error }
      for (const [ticket, pending] of socketTickets) if (pending.session.id === s.id) socketTickets.delete(ticket)
      const client = online.get(s.id)
      if (client) { client.expires = 0; client.ws.close(4006) }
      res.setHeader('Set-Cookie', cookie + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + (secure ? '; Secure' : ''))
      return reply(200, { loggedOut: true })
    }
    // Recheck after reading the body; an overlapping request may have changed the session.
    if (session(req)) return reply(409, '이미 입장했습니다. 새로고침해 주세요.')
    const name = typeof body?.name === 'string' ? body.name.normalize('NFKC').trim().replace(/ +/g, ' ') : ''
    if (!valid(name, 20) || !/^[\p{L}\p{N}_ -]+$/u.test(name))
      return reply(400, '닉네임은 글자, 숫자, 공백, _ 또는 -로 20자까지 입력해 주세요.')
    const suppliedCode = typeof body.code === 'string' ? body.code.trim() : ''
    const isAdmin = !!adminCode && sameCode(suppliedCode, adminCode)
    const invite = isAdmin ? adminInvite! : hash(token())
    const restoring = body.recoveryCode !== undefined
    const recoveryCode = typeof body.recoveryCode === 'string' ? body.recoveryCode.trim().toLowerCase() : ''
    const recovered = restoring && !body.staff && /^[a-f0-9]{32}$/.test(recoveryCode)
      ? db.prepare('SELECT p.id,p.name FROM account_recovery r JOIN people p ON p.id=r.id WHERE r.code_hash=? AND p.name=? COLLATE NOCASE AND p.session IS NULL')
        .get(hash('recovery:' + recoveryCode), name)
      : undefined
    if (restoring && !recovered) return reply(403, '닉네임 또는 복구 코드가 올바르지 않아요.')
    if (recovered && ops.active(Number(recovered.id), 'ban')) return reply(403, '접속이 제한되었습니다. 운영자에게 문의해 주세요.')
    if (body.staff && !isAdmin) return reply(403, '운영자 인증을 확인해 주세요.')
    if (classCode && !recovered && !(body.staff && isAdmin) &&
        (typeof body.classCode !== 'string' || !sameCode(body.classCode.trim(), classCode)))
      return reply(403, '우리 반 입장 코드를 확인해 주세요.')
    const secret = token(),
      expires = Date.now() + 7 * 86400000
    // Admin re-entry and single-use recovery both preserve the original account ID.
    const account = recovered || (body.staff && invite === adminInvite
      ? db.prepare('SELECT id,name FROM people WHERE invite=?').get(invite) : undefined)
    let result
    if (account) {
      db.exec('BEGIN IMMEDIATE')
      try {
        result = { ...db.prepare('UPDATE people SET session=?,expires=? WHERE id=?').run(hash(secret), expires, account.id), lastInsertRowid: account.id }
        db.prepare('DELETE FROM account_recovery WHERE id=?').run(account.id)
        db.exec('COMMIT')
      } catch (error) { db.exec('ROLLBACK'); throw error }
      for (const [ticket, pending] of socketTickets) if (pending.session.id === account.id) socketTickets.delete(ticket)
      const previous = online.get(Number(account.id))
      if (previous) { previous.expires = 0; previous.ws.close(4001) }
    } else {
      result = db.prepare('INSERT OR IGNORE INTO people(name,invite,session,expires) VALUES(?,?,?,?)')
        .run(name, invite, hash(secret), expires)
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
    reply(201, { id: result.lastInsertRowid, name: account ? String(account.name) : name })
    recordsPending = true
  } catch (e) {
    if (!res.headersSent) reply(e instanceof SyntaxError ? 400 : 503, '입장 요청을 처리하지 못했습니다.')
  }
})

type Client = {
  ws: WebSocket | HttpLiveSocket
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
  inp: { x: number; z: number; run: boolean; jump: boolean; slide: boolean }
  aim: { yaw: number; pitch: number }
}
const online = new Map<number, Client>()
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
  c.last = c.vy = c.end = 0
  c.jump = false
  const assigned=spawns[id-1]
  const others=participants().filter(v=>v.id!==id)
  const target=others.every(v=>Math.hypot(v.x-assigned.x,v.z-assigned.z)>=2.8)?assigned:arrival(0,others)
  Object.assign(c.pose, target, { y: height(target.x,target.z), yaw: Math.atan2(-target.x,-target.z), state: 'idle' })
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
  if (type === 'admin' && ['confirmExternalVoting','externalWinners'].includes(String(action)) && c.role !== 'SUPER_ADMIN')
    return '외부 시상 결과는 총관리자만 확정할 수 있습니다.'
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
  // Staff movement tools (fly, speed, teleport) are never available during ranked activity, so they cannot distort records or scores.
  if ((action === 'fly' || action === 'speed' || action === 'teleport') && m.value !== false && m.value !== 1 &&
      festival.inMatch(actor))
    return '기록 도전이나 이벤트 참가 중에는 비행·속도·순간이동을 쓸 수 없어요.'
  if (action === 'fly') { // staff avatar flight (noclip); never while in a vehicle, train or match
    if (typeof m.value !== 'boolean') return controlFail
    if (m.value && (c.ride || fleet.mounted(actor) || c.watching)) return '차량·열차·관전 중에는 비행할 수 없어요.'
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
    if (!other || other === c || other.watching || c.ride || fleet.mounted(actor)) return '이동할 수 없는 대상이에요.'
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
  if (type === 'sit') {
    if (c.sit !== null) {
      const s = SEATS[c.sit]
      const spot = standSpots(s).find(q => { const [rx, rz] = resolve(q.x, q.z, p.y); return rx === q.x && rz === q.z }) ?? standSpots(s)[0]
      Object.assign(p, { x: spot.x, z: spot.z, y: height(spot.x, spot.z), state: 'idle' })
      c.sit = null
      return
    }
    if (c.ride || fleet.mounted(p.id)) return fail('차량, 열차에서 나온 뒤 앉을 수 있어요.')
    const seat = nearSeat(p.x, p.z)
    if (!seat) return fail('앉을 수 있는 의자 가까이에서 눌러 주세요.')
    if ([...online.values()].some(o => o.sit === seat.id)) return fail('이미 누군가 앉아 있어요.')
    Object.assign(p, { x: seat.x, z: seat.z, y: height(seat.x, seat.z), yaw: seat.yaw, state: 'sit' })
    c.sit = seat.id
    c.dx = c.dz = c.vy = 0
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
    const others = participants().filter(v=>v!==p)
    const preferred = spawns[p.id - 1]
    const target = index === 0 && others.every(v=>Math.hypot(v.x-preferred.x,v.z-preferred.z)>=2.8)
      ? preferred : arrival(index,others)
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
  } else return fail()
  if (!changes) return fail('이미 제출했거나 유효하지 않은 후보입니다.')
  recordsPending = true
  ws.send(JSON.stringify({ ok: type }))
}
// Bounded diagnostics: log only reason codes, not names, IPs, cookies or tickets.
const wsDiagnosticAt = new Map<string, number>()
function wsDiagnostic(reason: string) {
  const now = Date.now()
  if (now - (wsDiagnosticAt.get(reason) || 0) < 5000) return
  wsDiagnosticAt.set(reason, now)
  console.info('[live]', reason)
}
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', origin)
  if (url.pathname !== '/live') {
    if (dev && req.url?.startsWith('/_next/')) return upgrade(req, socket, head)
    return socket.destroy()
  }
  const reject = (reason: string) => {
    wsDiagnostic('reject:' + reason)
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  }
  if (!matchesOrigin(req)) return reject('origin')
  if (limited(req, 'ws-attempt', 600)) return reject('rate-limit')
  try {
    const ticket = url.searchParams.get('ticket')
    const pending = ticket ? socketTickets.get(ticket) : undefined
    if (ticket) socketTickets.delete(ticket)
    const s = pending && pending.expires > Date.now() ? pending.session : ticket ? undefined : session(req)
    if (!s) return reject(ticket ? (pending ? 'ticket-expired' : 'ticket-not-found') : 'no-session')
    if (s.expires <= Date.now()) return reject('session-expired')
    if (limitedAccount(s.id, 'ws', 24)) return reject('account-rate-limit')
    if (ops.active(s.id, 'ban')) return reject('banned')
    sockets.handleUpgrade(req, socket, head, (ws) => registerLive(ws, s))
  } catch {
    wsDiagnostic('upgrade-error')
    socket.destroy()
  }
})

function registerLive(ws: WebSocket | HttpLiveSocket, s: Session) {
  const { id, expires, role } = s
  const old = online.get(id)
  old?.ws.close(4001, 'duplicate')
  if (old) festival.away(id)
  const hadVehicle = !!fleet.mounted(id)
  fleet.release(id)
  const assigned = spawns[id - 1]
  const others = participants().filter(v=>v.id!==id)
  const firstSpawn = others.every(v=>Math.hypot(v.x-assigned.x,v.z-assigned.z)>=2.8)
    ? assigned : arrival(0,others)
  const pose: Pose = {
    ...((old?.ride || hadVehicle ? undefined : old?.pose || saved.get(id)) ||
      { id, ...firstSpawn, yaw: Math.atan2(-firstSpawn.x,-firstSpawn.z), y: height(firstSpawn.x,firstSpawn.z), state: 'idle' }),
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
    inp: { x: 0, z: 0, run: false, jump: false, slide: false },
    aim: { yaw: 0, pitch: 0 },
  }
  online.set(id, c)
  saved.delete(id)
  wsDiagnostic(ws instanceof HttpLiveSocket ? 'accepted-http' : 'accepted')
  ws.on('error', () => { wsDiagnostic('socket-error'); ws.terminate() })
  ws.on('close', (code: number) => {
    wsDiagnostic('close:' + code)
    if (online.get(id) !== c) return
    if (!c.ride && !fleet.mounted(id)) saved.set(id, pose)
    else saved.delete(id)
    fleet.release(id)
    festival.away(id)
    voice.leave(id, Date.now())
    online.delete(id)
  })
  ws.on('pong', () => {
    if (c.pingAt) c.latency = Math.round(performance.now() - c.pingAt)
    c.alive = true
  })
  let start = Date.now(),
    count = 0
  ws.on('message', (data: RawData, binary: boolean) => {
    if (Date.now() - start >= 1000) {
      start = Date.now()
      count = 0
    }
    if (online.get(id) !== c || Date.now() >= c.expires || binary || ++count > 40) {
      wsDiagnostic('policy-close:' + (online.get(id) !== c ? 'duplicate' : Date.now() >= c.expires ? 'expired' : binary ? 'binary' : 'message-rate'))
      return ws.close(1008)
    }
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
}

const pollConnections = new Map<number, HttpLiveSocket>()
async function handleHttpPoll(req: IncomingMessage, res: import('node:http').ServerResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  const reply = (status: number, value: unknown) => {
    res.statusCode = status
    res.end(JSON.stringify(value))
  }
  try {
    if (req.method !== 'POST' || !matchesOrigin(req) || req.headers['content-type'] !== 'application/json')
      return reply(403, { close: 4003 })
    const current = session(req)
    if (!current) return reply(401, { close: 4003 })
    if (ops.active(current.id, 'ban')) return reply(403, { close: 4005 })
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of req) {
      if ((bytes += chunk.length) > 64 * 1024) return reply(413, { close: 1008 })
      chunks.push(chunk)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString())
    if (!body || typeof body.id !== 'string' || !/^[a-f0-9-]{36}$/.test(body.id) ||
        !Array.isArray(body.messages) || body.messages.length > 32 ||
        body.messages.some((m: unknown) => typeof m !== 'string' || Buffer.byteLength(m) > 4096))
      return reply(400, { close: 1008 })
    if (session(req)?.id !== current.id) return reply(401, { close: 4003 })
    let ws = pollConnections.get(current.id)
    if (body.ticket !== undefined) {
      if (typeof body.ticket !== 'string') return reply(403, { close: 4003 })
      const pending = socketTickets.get(body.ticket)
      socketTickets.delete(body.ticket)
      if (!pending || pending.expires <= Date.now() || pending.session.id !== current.id)
        return reply(403, { close: 1006 })
      ws = new HttpLiveSocket(body.id)
      registerLive(ws, current)
      pollConnections.set(current.id, ws)
    }
    if (!ws) return reply(409, { close: 1006 })
    if (ws.id !== body.id) return reply(409, { close: 4001 })
    if (ws.closedCode !== null) return reply(200, { close: ws.closedCode })
    if (online.get(current.id)?.ws !== ws) return reply(409, { close: 4001 })
    const now = Date.now()
    if (now - ws.lastPoll < 55) return reply(429, { close: 1008 })
    ws.lastPoll = now
    // The simulation uses the same verified input handler and records path.
    return reply(200, ws.poll(body.messages))
  } catch {
    if (!res.headersSent) reply(400, { close: 1006 })
  }
}
setInterval(() => {
  for (const { ws, alive } of online.values()) if (!alive) ws.terminate()
  for (const c of online.values()) {
    c.alive = false
    c.pingAt = performance.now()
    c.ws.ping()
  }
}, 10000).unref()

let cpuAt = performance.now(), cpuLast = process.cpuUsage()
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
      fleet.release(id)
      festival.away(id)
      online.delete(id)
      continue
    }
    const p = c.pose
    if (c.watching) continue
    const active = now - c.last < (c.ws instanceof HttpLiveSocket ? 750 : 450) && !festival.frozen(id)
    if (c.sit !== null) {
      if (active && (c.dx || c.dz || c.jump)) c.sit = null
      else { p.state = 'sit'; continue }
    }
    if (c.fly) {
      if (c.ride || fleet.mounted(id) || c.role === 'PLAYER' || c.role === 'SPECTATOR') c.fly = false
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
    const ice = false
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
  // Network poses need centimetres, not full floating-point simulation precision.
  const q=(n:number,scale:number)=>Math.round(n*scale)/scale
  const vehicles = JSON.stringify({ vehicles: fleet.vehicles.map(v=>({...v,x:q(v.x,100),z:q(v.z,100),yaw:q(v.yaw,1000),speed:q(v.speed,100),steer:q(v.steer,100)})) })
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
