import { initialize } from './src/database.ts'
import { encodeFrame } from './src/frames.ts'
import { Fleet } from './src/vehicles.ts'
import { Festival, validText as valid } from './src/festival-server.ts'
import next from 'next'
import { createServer, type IncomingMessage } from 'node:http'
import { randomBytes, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { appendFileSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { WebSocketServer, type WebSocket } from 'ws'
import {
  arrival,
  awards,
  counterAt,
  ornaments,
  type Pose,
  getSpawns,
  height,
  resolve,
  places,
  boundary,
  TRAIN_STOP,
  TRAIN_DWELL,
  trainDistance,
  trainPose,
  updateTrain,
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
if (dev && !process.env.GAME_DB) {
  mkdirSync('.private', { recursive: true })
  if (!process.env.GAME_CODES) {
    const path = '.private/dev-invites.txt'
    try {
      writeFileSync(path, spawns.map(() => token()).join('\n'), { flag: 'wx' })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
    const codes = readFileSync(path, 'utf8').trim().split(/\r?\n/)
    if (codes.length === 26 && spawns.length > 26) {
      const extra = spawns.slice(26).map(() => token())
      appendFileSync(path, '\n' + extra.join('\n'))
      codes.push(...extra)
    }
    process.env.GAME_CODES = codes.join(',')
    console.info('Local development invitations in', path)
  }
}
const codes = (process.env.GAME_CODES || '').split(',')
const until = Date.parse(process.env.GAME_UNTIL || '') || (dev ? Date.now() + 86400000 : 0)
const dbPath = process.env.GAME_DB || (dev ? '.private/dev.sqlite' : '')
if (
  !dbPath ||
  !until ||
  codes.length > spawns.length ||
  new Set(codes).size !== codes.length ||
  codes.some((c) => !/^[\w-]{16,100}$/.test(c))
)
  throw Error('Check GAME_DB, GAME_UNTIL and GAME_CODES')
const invites = new Set(codes.map(hash))
const adminCode = process.env.GAME_ADMIN_CODE
if (adminCode && !codes.includes(adminCode)) throw Error('GAME_ADMIN_CODE must match a configured invitation')
const adminInvite = adminCode ? hash(adminCode) : null
const db = new DatabaseSync(dbPath)
initialize(db)
const festival = new Festival(db)

function session(req: IncomingMessage) {
  const raw = req.headers.cookie
    ?.split(/;\s*/)
    .find((v) => v.startsWith(cookie + '='))
    ?.slice(cookie.length + 1)
  if (!raw || Date.now() >= until) return
  const row = db
    .prepare('SELECT id,name,expires,invite FROM people WHERE session=? AND expires>?')
    .get(hash(raw), Date.now())
  if (row && invites.has(String(row.invite)))
    return { id: Number(row.id), name: String(row.name), expires: Math.min(until, Number(row.expires)), admin: row.invite === adminInvite }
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
      return reply(200, s ? { id: s.id, name: s.name } : null)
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
    const invite = hash(typeof body.code === 'string' ? body.code.trim() : '')
    if (Date.now() >= until || !invites.has(invite) || db.prepare('SELECT 1 FROM people WHERE invite=?').get(invite))
      return reply(403, '초대 코드가 잘못되었거나 이미 사용 또는 만료되었습니다.')
    const secret = token(),
      expires = Math.min(until, Date.now() + 7 * 86400000)
    const result = db
      .prepare('INSERT OR IGNORE INTO people(name,invite,session,expires) VALUES(?,?,?,?)')
      .run(name, invite, hash(secret), expires)
    if (!result.changes) return reply(409, '이미 사용 중인 이름이거나 정원이 찼습니다.')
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
  ride: number
  travel: number
  alive: boolean
  brake: boolean
  admin: boolean
  vehicles: string
}
const online = new Map<number, Client>()
const fleet = new Fleet()
const saved = new Map<number, Pose>()
const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
let recordsPending = false
function broadcastRecords() {
  const people = db.prepare('SELECT id,name FROM people').all()
  const memories = db.prepare('SELECT * FROM memories').all()
  const letters = db.prepare('SELECT * FROM letters').all()
  const ranks = festival.publicRecords()
  const votes = db.prepare('SELECT id,category FROM votes').all()
  const payloads = new Map<string, string>()
  for (const [id, c] of online) {
    const voted = votes.filter((v) => v.id === id).map((v) => v.category)
    const key = voted.join()
    if (!payloads.has(key))
      payloads.set(key, JSON.stringify({ records: { people, memories, letters, ranks, voted } }))
    if (c.ws.bufferedAmount > 512 * 1024) c.ws.close(1013)
    else c.ws.send(payloads.get(key)!)
  }
}
function receive(c: Client, m: Record<string, unknown>) {
  const { pose: p, ws } = c,
    now = Date.now()
  const fail = (message = '요청을 확인해 주세요.') => ws.send(JSON.stringify({ error: message }))
  if (!m || typeof m !== 'object' || 'id' in m) return fail()
  const { type, x, z, run, jump, index } = m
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
    c.jump ||= jump
    c.last = now
    return
  }
  if (type === 'travel' && typeof index === 'number' && Number.isInteger(index) && places[index]) {
    if (vehicle) return fail('차량에서 내린 뒤 이동해 주세요.')
    if (!festival.canTravel(p.id) || now < c.travel) return fail('이벤트가 끝나거나 잠시 기다린 뒤 이동해 주세요.')
    const target =
      index === 0
        ? spawns[p.id - 1]
        : arrival(
            index,
            Array.from(online.values(), (v) => v.pose).filter((v) => v !== p),
          )
    Object.assign(p, {
      x: target.x,
      z: target.z,
      y: height(target.x, target.z),
      yaw: index >= 11 ? 0 : index === 1 ? -Math.PI / 2 : Math.PI,
    })
    c.travel = now + 800
    c.last = c.vy = c.ride = 0
    c.jump = false
    return
  }
  if (type === 'ride' && !vehicle && festival.canTravel(p.id)) {
    if (c.ride !== 0) {
      if (c.ride > 0 && trainDistance(now / 1000) !== TRAIN_STOP) return fail('역에 도착하면 내릴 수 있어요.')
      c.ride = 0
      Object.assign(p, { x: -62, y: 0, z: -48 })
      return
    }
    if (Math.hypot(p.x + 62, p.z + 48) < 4) {
      c.ride = -1
      return
    }
  }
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
  const handled = festival.command(p, c.admin, m, now, Array.from(online.values(), other => other.pose), effect => {
    const packet = JSON.stringify({ effect })
    for (const peer of online.values()) if (peer.ws.bufferedAmount < 32768) peer.ws.send(packet)
  })
  if (handled !== undefined) {
    if (typeof handled === 'string') return fail(handled)
    if (type === 'festival' && m.action === 'dance') {
      c.gesture = index === 1 ? 'danceSpin' : 'dance'
      c.end = now + 9000
    }
    if (type === 'admin' && m.action === 'deleteLetter') recordsPending = true
    if (type !== 'festival' || m.action !== 'throw') ws.send(JSON.stringify({ ok: type }))
    return
  }
  let changes
  if (type === 'memory' && valid(m.title, 30) && valid(m.story, 500)) {
    changes = db
      .prepare('INSERT OR IGNORE INTO memories VALUES(?,?,?)')
      .run(p.id, m.title.trim().normalize(), m.story.trim()).changes
  } else if (
    type === 'letter' &&
    valid(m.message, 500) &&
    typeof index === 'number' &&
    Number.isInteger(index) &&
    ornaments[index]
  ) {
    changes = db.prepare(`INSERT INTO letters VALUES(?,?,?) ON CONFLICT(id)
      DO UPDATE SET icon=excluded.icon,message=excluded.message`).run(p.id, index, m.message.trim()).changes
  } else if (
    type === 'vote' &&
    festival.voting === 'open' &&
    typeof index === 'number' &&
    Number.isInteger(index) &&
    awards[index] &&
    typeof m.candidate === 'number' &&
    Number.isInteger(m.candidate)
  ) {
    changes = db
      .prepare('INSERT OR IGNORE INTO votes SELECT ?,?,id FROM people WHERE id=?')
      .run(p.id, index, m.candidate).changes
  } else return fail()
  if (!changes) return fail('이미 제출했거나 유효하지 않은 후보입니다.')
  recordsPending = true
  ws.send(JSON.stringify({ ok: type }))
}
server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/live') {
    if (dev && req.url?.startsWith('/_next/')) return upgrade(req, socket, head)
    return socket.destroy()
  }
  const reject = () => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  if (!matchesOrigin(req) || limited(req, 'ws', 240)) return reject()
  try {
    const s = session(req)
    if (!s) return reject()
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const { id, expires, admin } = s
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
        ride: 0,
        travel: 0,
        alive: true,
        brake: false,
        admin,
        vehicles: '',
      }
      online.set(id, c)
      saved.delete(id)
      ws.on('error', () => ws.terminate())
      ws.on('close', () => {
        if (online.get(id) !== c) return
        if (!c.ride && !fleet.mounted(id)) saved.set(id, pose)
        else saved.delete(id)
        fleet.release(id)
        festival.away(id)
        online.delete(id)
      })
      ws.on('pong', () => {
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
    c.ws.ping()
  }
}, 10000).unref()

let tick = 0,
  previous = performance.now()
setInterval(() => {
  const t = performance.now(),
    dt = Math.min(0.05, (t - previous) / 1000),
    now = Date.now()
  previous = t
  if (!online.size) return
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
    const active = now - c.last < 450
    const vehicle = fleet.mounted(id)
    if (vehicle) {
      const drive = active && !festival.holdRace(id)
      fleet.step(vehicle, p, drive ? c.dz : 0, drive ? c.dx : 0, !drive || c.brake, dt)
      continue
    }
    if (c.ride === -1) {
      if (train === TRAIN_STOP) c.ride = now
      else {
        p.state = 'wait'
        continue
      }
    }
    if (c.ride > 0) {
      if (train !== TRAIN_STOP || now - c.ride < TRAIN_DWELL * 1000) {
        const car = trainPose[1 + ((p.id - 1) % 3)]
        const row = Math.floor((p.id - 1) / 3)
        const side = row % 2 ? 0.66 : -0.66
        const along = (Math.floor(row / 2) - 3) * 0.62
        const s = Math.sin(car.yaw), co = Math.cos(car.yaw)
        Object.assign(p, { x: car.x + s * along + co * side, z: car.z + co * along - s * side,
          yaw: car.yaw, y: 1.55, state: 'ride' })
        continue
      }
      c.ride = 0
      Object.assign(p, { x: -62, y: 0, z: -48 })
    }
    const dx = active ? c.dx : 0,
      dz = active ? c.dz : 0
    if (dx || dz) p.yaw = Math.atan2(dx, dz)
    const ground = height(p.x, p.z)
    if (active && c.jump && p.y <= ground + 0.04) c.vy = 9.5
    c.jump = false
    const [x, z] = boundary(p.x + dx * dt, p.z + dz * dt)
    ;[p.x, p.z] = resolve(x, z, p.y)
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
          : Math.hypot(dx, dz) > 7.1
            ? 'run'
            : dx || dz
              ? 'walk'
              : festival.dancing(p) ? 'dance' : 'idle'
  }
  try {
    if (festival.tick(now, Array.from(online.values(), c => c.pose), id => {
      fleet.release(id)
      const c = online.get(id)!
      c.ride = c.last = c.vy = c.end = 0
      c.jump = false
    })) recordsPending = true
  } catch {
    festival.errors++
  }
  if (++tick % 3) return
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
    Array.from(online.values(), (c) => c.pose),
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
  if (view) for (const [id, { ws, admin }] of online) {
    if (ws.bufferedAmount < 32768) ws.send(JSON.stringify({ festival: view(id, admin) }))
  }
}, 1000 / 30)
server.listen(port, host, () => console.info('Village listening on', port))
