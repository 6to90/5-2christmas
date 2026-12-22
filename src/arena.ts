// Server-authoritative engine for the three 8-player arena minigames. Pure simulation, no I/O: the server feeds
// inputs and ticks it, and broadcasts view(). Arenas live at fixed far-away world coordinates (see `arenas`).
export type ArenaKind = 'mayhem' | 'frost' | 'heist'
export type ArenaPhase = 'waiting' | 'ready' | 'countdown' | 'playing' | 'finishing' | 'results' | 'closed'
export const arenaNames: Record<ArenaKind, string> = { mayhem: 'SNOWBALL MAYHEM', frost: 'FROST RUSH', heist: 'GIFT HEIST' }
export const arenas: Record<ArenaKind, { x: number; z: number }> = {
  // Poses are int16 hundredths (|x| <= 327), so arenas sit just outside the village circle, inside that range.
  mayhem: { x: -290, z: -150 }, frost: { x: 290, z: -100 }, heist: { x: -290, z: 120 },
}
export const MAX_PLAYERS = 8
export const durations: Record<ArenaKind, number> = { mayhem: 180, frost: 150, heist: 240 }
const COUNTDOWN = 5, RESULTS = 12, OVERTIME = 30

export type Input = { dx: number; dz: number; run: boolean; jump: boolean; slide: boolean }
export type Pt = { x: number; z: number }
// ---- geometry (arena-local coordinates, origin = arena centre) ----
export const mayhem = {
  r: 30, minR: 14, shrinkAt: 30, speed: 6.5, run: 9.5, hp: 100, mag: 6, cooldown: 0.35, reload: 1.5, ball: 28,
  pillars: [[-12, -8], [12, -8], [0, 14], [-14, 12], [14, 12], [0, -18]].map(([x, z]) => ({ x, z, r: 2 })),
  spots: [[-8, 0], [8, 0], [0, 8], [0, -8]] as [number, number][],
}
export const heist = {
  halfX: 32, halfZ: 20, baseX: 26, baseR: 5, speed: 6, run: 8.5, tackleCd: 2, trapCd: 15, trapLife: 20,
  pads: [{ x: 0, z: -12 }, { x: 0, z: 12 }], goldenAt: 120,
}
export const frost = {
  width: 7, length: 210, speed: 7.5, run: 10, jump: 9, gravity: 26,
  ice: [30, 70] as [number, number], wall: 78, // low wall needs a jump
  spinners: [{ z: 95, w: 1.6, arm: 4.8, rate: 1.6 }, { z: 110, w: 1.6, arm: 4.8, rate: -1.9 }],
  gap: [125, 145] as [number, number],
  platforms: [{ z: 129, w: 4, d: 4, amp: 3, rate: 1.2 }, { z: 137, w: 4, d: 4, amp: 3, rate: 1.2, phase: 3 }],
  bridge: { x0: 6.1, x1: 6.9 }, // narrow shortcut across the gap
  tiles: [150, 170] as [number, number], tile: 3,
  boulders: [{ z: 185, r: 1.5, rate: 2.2, phase: 0 }, { z: 195, r: 1.5, rate: 2.2, phase: 2.6 }],
  checkpoints: [40, 85, 120, 148, 180], finish: 205,
}
export const frostTiles = () => {
  const out: { id: number; x: number; z: number }[] = []
  let id = 0
  for (let z = frost.tiles[0] + frost.tile / 2; z < frost.tiles[1]; z += frost.tile)
    for (let x = -frost.width + frost.tile / 2; x < frost.width; x += frost.tile) out.push({ id: id++, x, z })
  return out
}

type Player = {
  id: number; team: number; x: number; z: number; y: number; vx: number; vz: number; vy: number; yaw: number; pitch: number
  hp: number; ammo: number; reloadAt: number; fireAt: number; protectUntil: number; respawnAt: number; boostUntil: number
  shield: number; special: '' | 'giant' | 'ice'; score: number; kills: number; deaths: number; heads: number
  input: Input; connected: boolean; ready: boolean
  carry: number; tackleAt: number; trapAt: number; frozenUntil: number
  checkpoint: number; finishAt: number; stunUntil: number; fallAt: number; best: number
}
type Ball = { id: number; owner: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; kind: '' | 'giant' | 'ice'; dmg: number }
type Gift = { id: number; x: number; z: number; value: number; holder: number }
type Trap = { id: number; x: number; z: number; team: number; until: number }
type Item = { id: number; x: number; z: number; kind: 'giant' | 'ice' | 'boost' | 'shield'; at: number }
export type Feed = { at: number; text: string }
export type Result = { rank: number; id: number; score: number; team: number; extra: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const idle: Input = { dx: 0, dz: 0, run: false, jump: false, slide: false }
const blank = (id: number): Player => ({
  id, team: 0, x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, hp: 100, ammo: mayhem.mag, reloadAt: 0, fireAt: 0,
  protectUntil: 0, respawnAt: 0, boostUntil: 0, shield: 0, special: '', score: 0, kills: 0, deaths: 0, heads: 0,
  input: { ...idle }, connected: true, ready: false, carry: 0, tackleAt: 0, trapAt: 0, frozenUntil: 0,
  checkpoint: 0, finishAt: 0, stunUntil: 0, fallAt: 0, best: 0,
})

export class Arena {
  kind: ArenaKind
  phase: ArenaPhase = 'waiting'
  players = new Map<number, Player>()
  queue: number[] = []
  startsAt = 0
  endsAt = 0
  resultsAt = 0
  startedAt = 0
  overtime = false
  winners: number[] = []
  result: Result[] = []
  feed: Feed[] = []
  teamScore: [number, number] = [0, 0]
  balls: Ball[] = []
  items: Item[] = []
  gifts: Gift[] = []
  traps: Trap[] = []
  tiles = new Map<number, { stepped: number; fallen: number }>()
  private reported = true
  private seq = 1
  private nextItem = 0
  private nextGift = 0
  private golden = false
  private random: () => number
  constructor(kind: ArenaKind, random: () => number = Math.random) { this.kind = kind; this.random = random }

  // ---------- lobby ----------
  has(id: number) { return this.players.has(id) }
  join(id: number) {
    if (this.players.has(id)) return true
    if (this.phase !== 'waiting' && this.phase !== 'ready') return this.enqueue(id)
    if (this.players.size >= MAX_PLAYERS) return this.enqueue(id)
    this.players.set(id, blank(id))
    this.queue = this.queue.filter(q => q !== id)
    return true
  }
  private enqueue(id: number) {
    if (!this.queue.includes(id)) this.queue.push(id)
    return '정원 8명이 가득 찼어요. 대기열에 등록했어요.'
  }
  leave(id: number, now: number) {
    this.queue = this.queue.filter(q => q !== id)
    const p = this.players.get(id)
    if (!p) return
    if (this.phase === 'waiting' || this.phase === 'ready' || this.phase === 'closed') this.players.delete(id)
    else if (this.phase === 'results') this.players.delete(id)
    else { p.connected = false; this.drop(p) }
    if (this.phase === 'ready' && this.players.size < 2) this.phase = 'waiting'
    if ((this.phase === 'playing' || this.phase === 'countdown') && this.active().length === 0) this.finish(now, true)
  }
  reconnect(id: number) { const p = this.players.get(id); if (p) p.connected = true; return !!p }
  ready(id: number, value: boolean) {
    const p = this.players.get(id)
    if (!p || (this.phase !== 'waiting' && this.phase !== 'ready')) return '지금은 준비할 수 없어요.'
    p.ready = value
    const all = [...this.players.values()]
    this.phase = all.length >= 2 && all.every(q => q.ready) ? 'ready' : 'waiting'
    return true
  }
  private active() { return [...this.players.values()].filter(p => p.connected) }
  // Start (auto when everyone is ready, or by staff). Teams are balanced for heist; spawn points are assigned.
  start(now: number, force = false) {
    if (this.phase !== 'waiting' && this.phase !== 'ready') return '이미 진행 중이에요.'
    const list = [...this.players.values()]
    if (!list.length || (!force && (list.length < 2 || !list.every(p => p.ready)))) return '참가자가 모두 준비해야 해요.'
    if (this.kind === 'heist') list.forEach((p, i) => { p.team = i % 2 + 1 })
    list.forEach((p, i) => { this.place(p, i, list.length); p.ready = false })
    this.phase = 'countdown'
    this.startsAt = now + COUNTDOWN * 1000
    return true
  }
  abort(now: number) {
    if (this.phase === 'closed' || this.phase === 'waiting') return '진행 중인 경기가 없어요.'
    this.finish(now, true)
    return true
  }
  private place(p: Player, i: number, n: number) {
    p.hp = 100; p.vx = p.vz = p.vy = 0; p.y = 0; p.ammo = mayhem.mag; p.shield = 0; p.special = ''; p.carry = 0
    if (this.kind === 'mayhem') {
      const a = i / n * Math.PI * 2
      p.x = Math.cos(a) * 24; p.z = Math.sin(a) * 24; p.yaw = a + Math.PI
    } else if (this.kind === 'frost') {
      p.x = (i - (n - 1) / 2) * 1.6; p.z = -3; p.yaw = 0
    } else {
      const side = p.team === 1 ? -1 : 1, row = Math.floor(i / 2)
      p.x = side * (heist.baseX - 2); p.z = (row - 1.5) * 4; p.yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2
    }
  }

  // ---------- inputs ----------
  setInput(id: number, input: Partial<Input>, aim?: { yaw: number; pitch: number }) {
    const p = this.players.get(id)
    if (!p) return
    const len = Math.hypot(Number(input.dx) || 0, Number(input.dz) || 0)
    p.input = { dx: len ? (Number(input.dx) || 0) / Math.max(1, len) : 0, dz: len ? (Number(input.dz) || 0) / Math.max(1, len) : 0,
      run: !!input.run, jump: !!input.jump, slide: !!input.slide }
    if (aim && Number.isFinite(aim.yaw) && Number.isFinite(aim.pitch)) { p.yaw = aim.yaw; p.pitch = clamp(aim.pitch, -1.2, 1.2) }
  }
  private live(p: Player, now: number) { return this.phase === 'playing' && now >= p.respawnAt && p.connected }

  fire(id: number, now: number, aim: { yaw: number; pitch: number }, assist = false) {
    const p = this.players.get(id)
    if (assist) aim = this.aimAt(id, now) ?? aim
    if (!p || this.kind !== 'mayhem' || !this.live(p, now)) return false
    if (now < p.fireAt || now < p.reloadAt || p.ammo <= 0) return false
    if (!Number.isFinite(aim.yaw) || !Number.isFinite(aim.pitch)) return false
    p.yaw = aim.yaw; p.pitch = clamp(aim.pitch, -1.2, 1.2)
    p.fireAt = now + mayhem.cooldown * 1000
    p.ammo--
    const c = Math.cos(p.pitch), kind = p.special
    p.special = ''
    this.balls.push({ id: this.seq++, owner: id, x: p.x, y: 1.5, z: p.z, kind,
      vx: Math.sin(p.yaw) * c * mayhem.ball, vy: Math.sin(p.pitch) * mayhem.ball, vz: Math.cos(p.yaw) * c * mayhem.ball,
      dmg: kind === 'giant' ? 75 : 34 })
    if (!p.ammo) p.reloadAt = now + mayhem.reload * 1000, p.ammo = mayhem.mag
    return true
  }
  /** Aim that hits the nearest living opponent (used only for staff test mode; the server decides who may use it). */
  aimAt(id: number, now: number) {
    const me = this.players.get(id)
    if (!me) return null
    let best: Player | null = null, bd = Infinity
    for (const o of this.players.values()) {
      if (o.id === id || !o.connected || now < o.respawnAt || now < o.protectUntil) continue
      const d = Math.hypot(o.x - me.x, o.z - me.z)
      if (d < bd) { best = o; bd = d }
    }
    if (!best) return null
    const yaw = Math.atan2(best.x - me.x, best.z - me.z)
    let pitch = 0, err = Infinity
    for (let p = -0.4; p <= 0.7; p += 0.002) { // ballistic search: land the snowball at chest height at that distance
      const t = bd / (mayhem.ball * Math.cos(p)), y = 1.5 + mayhem.ball * Math.sin(p) * t - 4.9 * t * t
      if (Math.abs(y - 1) < err) { err = Math.abs(y - 1); pitch = p }
    }
    return { yaw, pitch }
  }
  reload(id: number, now: number) {
    const p = this.players.get(id)
    if (!p || this.kind !== 'mayhem' || !this.live(p, now) || p.ammo === mayhem.mag || now < p.reloadAt) return false
    p.reloadAt = now + mayhem.reload * 1000
    p.ammo = mayhem.mag
    return true
  }
  // heist: tackle (steal gift from a nearby enemy) and ice trap
  action(id: number, name: 'tackle' | 'trap', now: number) {
    const p = this.players.get(id)
    if (!p || this.kind !== 'heist' || !this.live(p, now) || now < p.frozenUntil) return false
    if (name === 'tackle') {
      if (now < p.tackleAt) return false
      p.tackleAt = now + heist.tackleCd * 1000
      for (const o of this.players.values()) if (o.team !== p.team && o.carry && Math.hypot(o.x - p.x, o.z - p.z) < 1.6) this.dropGift(o, now, p.id)
      return true
    }
    if (now < p.trapAt) return false
    p.trapAt = now + heist.trapCd * 1000
    this.traps.push({ id: this.seq++, x: p.x, z: p.z, team: p.team, until: now + heist.trapLife * 1000 })
    return true
  }

  // ---------- simulation ----------
  tick(now: number, dt: number) {
    if (this.phase === 'countdown' && now >= this.startsAt) {
      this.phase = 'playing'; this.startedAt = now; this.endsAt = now + durations[this.kind] * 1000
      this.nextItem = now; this.nextGift = now; this.golden = false
      this.balls = []; this.gifts = []; this.traps = []; this.items = []; this.tiles.clear(); this.teamScore = [0, 0]
      for (const p of this.players.values()) { p.protectUntil = now + 2000; p.score = p.kills = p.deaths = p.heads = 0; p.checkpoint = p.finishAt = 0 }
    }
    if (this.phase === 'playing') {
      for (const p of this.players.values()) this.move(p, now, dt)
      if (this.kind === 'mayhem') this.mayhemStep(now, dt)
      else if (this.kind === 'frost') this.frostStep(now)
      else this.heistStep(now)
      this.trimFeed(now)
      if (this.phase === 'playing') this.checkEnd(now)
    } else if (this.phase === 'finishing' || this.phase === 'results') {
      if (this.phase === 'finishing' && now >= this.resultsAt - RESULTS * 1000 + 2500) this.phase = 'results'
      if (now >= this.resultsAt) this.close()
    }
  }
  private close() {
    const waiting = this.queue.splice(0, MAX_PLAYERS)
    this.players.clear(); this.balls = []; this.gifts = []; this.traps = []; this.items = []
    this.phase = 'waiting'
    for (const id of waiting) this.join(id)
  }
  private trimFeed(now: number) { this.feed = this.feed.filter(f => now - f.at < 6000).slice(-6) }
  private speedOf(p: Player, now: number) {
    const base = this.kind === 'mayhem' ? (p.input.run ? mayhem.run : mayhem.speed)
      : this.kind === 'heist' ? (p.input.run ? heist.run : heist.speed) : (p.input.run ? frost.run : frost.speed)
    return base * (now < p.boostUntil ? 1.5 : 1) * (p.carry && this.kind === 'heist' ? (p.carry > 2 ? .75 : .9) : 1)
  }
  private move(p: Player, now: number, dt: number) {
    if (!p.connected) return
    const out = now < p.respawnAt || now < p.frozenUntil || now < p.stunUntil
    const ix = out ? 0 : p.input.dx, iz = out ? 0 : p.input.dz
    const speed = this.speedOf(p, now)
    if (this.kind === 'frost') {
      const icy = p.z > frost.ice[0] && p.z < frost.ice[1] && p.y <= 0.01
      const k = icy ? 1.4 : 14
      p.vx += (ix * speed - p.vx) * Math.min(1, k * dt)
      p.vz += (iz * speed - p.vz) * Math.min(1, k * dt)
      if (p.input.jump && p.y <= 0.01 && !out) p.vy = frost.jump
      p.vy -= frost.gravity * dt
      p.y = Math.max(0, p.y + p.vy * dt)
      if (p.y === 0 && p.vy < 0) p.vy = 0
    } else {
      p.vx = ix * speed
      p.vz = iz * speed
    }
    const slide = this.kind === 'mayhem' && p.input.slide && p.input.run
    const k = slide ? 1.25 : 1
    p.x += p.vx * dt * k
    p.z += p.vz * dt * k
    if (this.kind === 'mayhem') this.mayhemBounds(p, now)
    else if (this.kind === 'heist') {
      p.x = clamp(p.x, -heist.halfX, heist.halfX); p.z = clamp(p.z, -heist.halfZ, heist.halfZ)
    } else this.frostBounds(p, now)
  }
  private mayhemBounds(p: Player, now: number) {
    const lim = this.mayhemRadius(now) - 0.5, d = Math.hypot(p.x, p.z)
    if (d > lim) { p.x *= lim / d; p.z *= lim / d }
    for (const c of mayhem.pillars) {
      const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + 0.45, dd = Math.hypot(dx, dz)
      if (dd < rr) { p.x = c.x + (dx / (dd || 1)) * rr; p.z = c.z + (dz / (dd || 1)) * rr }
    }
  }
  mayhemRadius(now: number) {
    if (this.phase !== 'playing' && this.phase !== 'finishing') return mayhem.r
    const left = (this.endsAt - now) / 1000
    return left >= mayhem.shrinkAt ? mayhem.r : mayhem.minR + (mayhem.r - mayhem.minR) * Math.max(0, left) / mayhem.shrinkAt
  }
  private drop(p: Player) {
    if (p.carry) { const g = this.gifts.find(x => x.holder === p.id); if (g) { g.holder = 0; g.x = p.x; g.z = p.z } p.carry = 0 }
  }

  // --- mayhem ---
  private mayhemStep(now: number, dt: number) {
    if (now >= this.nextItem && this.items.length < mayhem.spots.length) {
      const free = mayhem.spots.filter(([x, z]) => !this.items.some(i => i.x === x && i.z === z))
      if (free.length) {
        const [x, z] = free[Math.floor(this.random() * free.length)]
        const kinds = ['giant', 'ice', 'boost', 'shield'] as const
        this.items.push({ id: this.seq++, x, z, kind: kinds[Math.floor(this.random() * kinds.length)], at: now })
      }
      this.nextItem = now + 8000
    }
    for (const p of this.players.values()) {
      if (!p.connected || now < p.respawnAt) continue
      for (const it of this.items) if (Math.hypot(it.x - p.x, it.z - p.z) < 1.3) {
        if (it.kind === 'boost') p.boostUntil = now + 6000
        else if (it.kind === 'shield') p.shield = 50
        else p.special = it.kind
        this.items = this.items.filter(i => i !== it)
        break
      }
    }
    for (const b of this.balls) {
      b.vy -= 9.8 * dt
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      let dead = b.y <= 0 || Math.hypot(b.x, b.z) > mayhem.r + 2
      for (const c of mayhem.pillars) if (b.y < 4 && Math.hypot(b.x - c.x, b.z - c.z) < c.r) dead = true
      if (!dead) for (const t of this.players.values()) {
        if (t.id === b.owner || !t.connected || now < t.respawnAt || now < t.protectUntil) continue
        const owner = this.players.get(b.owner)
        if (Math.hypot(b.x - t.x, b.z - t.z) < (b.kind === 'giant' ? 1.1 : 0.7) && b.y > 0 && b.y < 1.95) {
          this.hit(t, owner, b.y > 1.55, b.dmg, now)
          dead = true
          break
        }
      }
      if (dead) {
        b.y = -1
        if (b.kind === 'ice') this.burst(b, now)
      }
    }
    this.balls = this.balls.filter(b => b.y >= 0)
  }
  private burst(b: Ball, now: number) {
    const owner = this.players.get(b.owner)
    for (const t of this.players.values()) if (t.id !== b.owner && t.connected && now >= t.respawnAt && now >= t.protectUntil &&
      Math.hypot(t.x - b.x, t.z - b.z) < 3) this.hit(t, owner, false, 50, now)
  }
  private hit(t: Player, owner: Player | undefined, head: boolean, dmg: number, now: number) {
    let d = head ? Math.round(dmg * 1.7) : dmg
    if (t.shield) { const s = Math.min(t.shield, d); t.shield -= s; d -= s }
    t.hp -= d
    if (t.hp > 0) return
    t.deaths++
    t.respawnAt = now + 3000; t.protectUntil = now + 5000
    t.hp = 100; t.ammo = mayhem.mag; t.special = ''; t.shield = 0
    const a = this.random() * Math.PI * 2, r = this.mayhemRadius(now) * 0.8
    t.x = Math.cos(a) * r; t.z = Math.sin(a) * r
    if (owner) { owner.kills++; owner.score += head ? 2 : 1; if (head) owner.heads++; this.feed.push({ at: now, text: owner.id + ' ➜ ' + t.id + (head ? ' 헤드샷' : '') }) }
  }

  // --- frost rush ---
  spinnerAngle(i: number, now: number) { const s = frost.spinners[i]; return (now - this.startedAt) / 1000 * s.rate }
  platformX(i: number, now: number) { const p = frost.platforms[i]; return Math.sin((now - this.startedAt) / 1000 * p.rate + (p.phase ?? 0)) * p.amp }
  boulderX(i: number, now: number) { const b = frost.boulders[i]; return Math.sin((now - this.startedAt) / 1000 * b.rate + b.phase) * (frost.width - b.r) }
  private frostBounds(p: Player, now: number) {
    p.x = clamp(p.x, -frost.width, frost.width)
    if (p.z < -6) p.z = -6
    const toCheckpoint = (why: string) => {
      const z = p.checkpoint ? frost.checkpoints[p.checkpoint - 1] : -3
      p.x = 0; p.z = z + 0.5; p.vx = p.vz = p.vy = 0; p.y = 0; p.stunUntil = now + 800
      if (why) this.feed.push({ at: now, text: p.id + ' ' + why })
    }
    if (p.finishAt) { p.vx = p.vz = 0; return }
    if (p.fallAt) { if (now >= p.fallAt) { p.fallAt = 0; toCheckpoint('') } return }
    const z = p.z
    if (z > frost.wall - 0.6 && z < frost.wall + 0.6 && p.y < 1) { p.z = frost.wall - 0.6; p.vz = 0 }
    frost.spinners.forEach((s, i) => {
      if (Math.abs(z - s.z) > s.arm + 1) return
      const a = this.spinnerAngle(i, now)
      for (const dir of [0, Math.PI]) {
        const ex = Math.cos(a + dir), ez = Math.sin(a + dir)
        const t = clamp((p.x * ex + (z - s.z) * ez), 0, s.arm)
        if (Math.hypot(p.x - ex * t, z - s.z - ez * t) < s.w && p.y < 1.2) {
          p.vx = -ez * Math.sign(s.rate) * 10; p.vz = ex * Math.sign(s.rate) * 10; p.stunUntil = now + 700
        }
      }
    })
    frost.boulders.forEach((b, i) => {
      if (Math.hypot(p.x - this.boulderX(i, now), z - b.z) < b.r + 0.4 && p.y < 1.5) {
        p.x = clamp(p.x + (p.x < this.boulderX(i, now) ? -2 : 2), -frost.width, frost.width); p.z -= 6; p.stunUntil = now + 900
      }
    })
    if (z > frost.gap[0] && z < frost.gap[1] && p.y <= 0.01) {
      const onBridge = p.x > frost.bridge.x0 && p.x < frost.bridge.x1
      const onPlatform = frost.platforms.some((pl, i) => Math.abs(z - pl.z) < pl.d / 2 && Math.abs(p.x - this.platformX(i, now)) < pl.w / 2)
      if (!onBridge && !onPlatform) { p.fallAt = now + 1200; p.vx = p.vz = 0; this.feed.push({ at: now, text: p.id + ' 낙하' }) }
    }
    if (z > frost.tiles[0] && z < frost.tiles[1] && p.y <= 0.01) {
      const tile = frostTiles().find(t => Math.abs(p.x - t.x) < frost.tile / 2 && Math.abs(z - t.z) < frost.tile / 2)
      if (tile) {
        const s = this.tiles.get(tile.id)
        if (!s) this.tiles.set(tile.id, { stepped: now, fallen: 0 })
        else if (s.fallen && now - s.fallen < 4000) { p.fallAt = now + 900; p.vx = p.vz = 0 }
      }
    }
    // sequential checkpoints cannot be skipped: only the next one can be taken
    const next = frost.checkpoints[p.checkpoint]
    // A checkpoint only counts when passed in sequence by walking through its plane, never by being displaced past it.
    if (next !== undefined && z >= next && z - next < 6) p.checkpoint++
    if (p.checkpoint >= frost.checkpoints.length && z >= frost.finish && z - frost.finish < 6 && !p.finishAt) {
      p.finishAt = now
      p.score = Math.max(1, Math.round((now - this.startedAt) / 10))
    }
  }
  private frostStep(now: number) {
    for (const [id, s] of this.tiles) {
      if (!s.fallen && now - s.stepped > 900) s.fallen = now
      else if (s.fallen && now - s.fallen >= 4000) this.tiles.delete(id)
    }
    if (this.active().length && this.active().every(p => p.finishAt)) this.finish(now, false)
  }
  progress(p: Player) { return p.finishAt ? 1e6 - p.finishAt / 1000 : p.checkpoint * 1000 + p.z }

  // --- gift heist ---
  private heistStep(now: number) {
    if (now >= this.nextGift && this.gifts.filter(g => !g.holder).length < 8) {
      const rare = this.random() < 0.2
      this.gifts.push({ id: this.seq++, x: (this.random() - .5) * 28, z: (this.random() - .5) * 30, value: rare ? 3 : 1, holder: 0 })
      this.nextGift = now + 3500
    }
    if (!this.golden && now - this.startedAt >= heist.goldenAt * 1000) {
      this.golden = true
      this.gifts.push({ id: this.seq++, x: 0, z: 0, value: 10, holder: 0 })
      this.feed.push({ at: now, text: '황금 선물 등장!' })
    }
    for (const t of this.traps) for (const p of this.players.values())
      if (p.team !== t.team && p.connected && now >= p.frozenUntil && Math.hypot(p.x - t.x, p.z - t.z) < 1.4) {
        p.frozenUntil = now + 2000; this.drop(p); t.until = 0
      }
    this.traps = this.traps.filter(t => t.until > now)
    for (const p of this.players.values()) {
      if (!p.connected) continue
      if (now < p.protectUntil) continue
      for (const pad of heist.pads) if (Math.hypot(p.x - pad.x, p.z - pad.z) < 1.8) p.boostUntil = now + 3000
      if (!p.carry && now >= p.frozenUntil) {
        const g = this.gifts.find(x => !x.holder && Math.hypot(x.x - p.x, x.z - p.z) < 1.3)
        if (g) { g.holder = p.id; p.carry = g.value }
      }
      if (p.carry) {
        const g = this.gifts.find(x => x.holder === p.id)
        if (!g) { p.carry = 0; continue }
        const base = p.team === 1 ? -heist.baseX : heist.baseX
        if (Math.hypot(p.x - base, p.z) < heist.baseR) {
          this.teamScore[p.team - 1] += g.value; p.score += g.value
          this.gifts = this.gifts.filter(x => x !== g); p.carry = 0
          this.feed.push({ at: now, text: p.id + ' +' + g.value })
        }
      }
    }
  }
  private dropGift(o: Player, now: number, by: number) {
    this.drop(o); o.frozenUntil = Math.max(o.frozenUntil, now + 500)
    this.feed.push({ at: now, text: by + ' 가 ' + o.id + ' 의 선물을 빼앗았어요' })
  }

  // ---------- end of match ----------
  private checkEnd(now: number) {
    if (now < this.endsAt) return
    if (this.kind === 'heist' && this.teamScore[0] === this.teamScore[1]) {
      if (!this.overtime) { this.overtime = true; this.endsAt = now + OVERTIME * 1000; this.feed.push({ at: now, text: '연장전' }); return }
    }
    this.finish(now, false)
  }
  finish(now: number, cancelled: boolean) {
    if (this.phase === 'finishing' || this.phase === 'results' || this.phase === 'closed') return
    this.phase = 'finishing'
    this.reported = false
    this.resultsAt = now + RESULTS * 1000
    const list = [...this.players.values()]
    if (cancelled) { this.result = []; this.winners = []; return }
    let ordered: { p: Player; key: number[] }[]
    if (this.kind === 'mayhem') ordered = list.map(p => ({ p, key: [p.score, -p.deaths, p.heads] }))
    else if (this.kind === 'frost') ordered = list.map(p => ({ p, key: [this.progress(p)] }))
    else ordered = list.map(p => ({ p, key: [this.teamScore[p.team - 1], p.score] }))
    ordered.sort((a, b) => { for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return b.key[i] - a.key[i]; return a.p.id - b.p.id })
    let rank = 0
    this.result = ordered.map((o, i) => {
      if (i === 0 || o.key.some((v, j) => v !== ordered[i - 1].key[j])) rank = i + 1
      return { rank, id: o.p.id, score: o.p.score, team: o.p.team, extra: this.kind === 'frost' ? o.p.finishAt ? 1 : 0 : o.p.kills }
    })
    // Heist: both members of the winning team win; a still-tied overtime is a draw (no winners).
    if (this.kind === 'heist') {
      const [a, b] = this.teamScore
      this.winners = a === b ? [] : list.filter(p => p.team === (a > b ? 1 : 2)).map(p => p.id)
    } else this.winners = this.result.filter(r => r.rank === 1 && (this.kind !== 'frost' || this.players.get(r.id)!.finishAt) ).map(r => r.id)
    this.overtime = false
  }

  /** Hand the finished match to the persistence layer exactly once (cancelled matches have no results). */
  takeResult() {
    if (this.reported || this.phase === 'playing') return null
    this.reported = true
    return this.result.length ? { kind: this.kind, result: this.result, winners: this.winners } : null
  }

  view(now: number) {
    return {
      kind: this.kind, phase: this.phase, startsAt: this.startsAt, endsAt: this.endsAt, now, overtime: this.overtime,
      radius: this.kind === 'mayhem' ? this.mayhemRadius(now) : 0, teamScore: this.teamScore, winners: this.winners, result: this.result,
      queue: this.queue, feed: this.feed,
      players: [...this.players.values()].map(p => ({ id: p.id, team: p.team, x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.y.toFixed(2),
        hp: p.hp, ammo: p.ammo, shield: p.shield, special: p.special, score: p.score, kills: p.kills, deaths: p.deaths, ready: p.ready,
        carry: p.carry, connected: p.connected, dead: now < p.respawnAt, protect: now < p.protectUntil, frozen: now < p.frozenUntil,
        checkpoint: p.checkpoint, finished: !!p.finishAt, reloading: now < p.reloadAt, boost: now < p.boostUntil, stun: now < p.stunUntil })),
      balls: this.balls.map(b => ({ id: b.id, x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), kind: b.kind })),
      items: this.items, gifts: this.gifts, traps: this.traps.map(t => ({ id: t.id, x: t.x, z: t.z, team: t.team })),
      spinners: this.kind === 'frost' ? frost.spinners.map((_, i) => this.spinnerAngle(i, now)) : [],
      platforms: this.kind === 'frost' ? frost.platforms.map((_, i) => this.platformX(i, now)) : [],
      boulders: this.kind === 'frost' ? frost.boulders.map((_, i) => this.boulderX(i, now)) : [],
      fallen: this.kind === 'frost' ? [...this.tiles].filter(([, s]) => s.fallen).map(([id]) => id) : [],
    }
  }
}
