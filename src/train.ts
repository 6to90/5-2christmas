import { arrival, height, places, railAt, TRAIN, TRAIN_DWELL, TRAIN_PERIOD, TRAIN_STOP, trainPose, type Pose } from './world.ts'

export const coaches = ['클래식 크리스마스', '골드 라운지', '파노라마']
export const seats = coaches.flatMap((_, i) => {
  const rows = i === 1 ? [-2.45, -1.05, 1.05, 2.45] : [-2.54, -1.7, -.86, .86, 1.7, 2.54]
  return rows.flatMap((z, row) => [-1, 1].map((side, j) => ({
    id: [1, 13, 21][i] + row * 2 + j,
    car: i + 1, x: side * .94, z,
  })))
})
type Seat = typeof seats[number]
type Location = Pick<Seat, 'car' | 'x' | 'z'>
export type Rider = Location & {
  state: 'BOARDING' | 'ON_TRAIN_SEATED' | 'ON_TRAIN_STANDING' | 'EXITING'
  seat: number | null
  boarded: number
  automaticExit: boolean
}
type Passenger = { pose: Pose; ride: Rider | null; dx: number; dz: number; jump: boolean; last: number }
export function trainPhase(now: number) {
  const phase = (now / 1000) % TRAIN_PERIOD
  if (phase < .2) return 'STOPPED'
  if (phase < .6) return 'DOORS_OPEN'
  if (phase < TRAIN_DWELL - .45) return 'BOARDING'
  if (phase < TRAIN_DWELL) return 'DOORS_CLOSING'
  if (phase < TRAIN_DWELL + 1.5) return 'DEPARTING'
  return phase > TRAIN_PERIOD - 2 ? 'APPROACHING' : 'MOVING'
}

function toWorld(local: Location) {
  const car = trainPose[local.car]
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
  return {
    x: car.x + c * local.x + s * local.z,
    z: car.z - s * local.x + c * local.z,
    yaw: car.yaw,
  }
}

// Recover the local coordinates from the same snapshot as the passenger, before advancing the train.
function toLocal(p: Pose, distance: number): Location {
  const at = { x: 0, z: 0, yaw: 0 }
  let best = Infinity
  const local = { car: 1, x: 0, z: 0 }
  for (let car = 1; car <= 3; car++) {
    railAt(distance + TRAIN.units[car].d, at)
    const dx = p.x - at.x, dz = p.z - at.z
    const d = dx * dx + dz * dz
    if (d >= best) continue
    best = d
    const s = Math.sin(at.yaw), c = Math.cos(at.yaw)
    local.car = car
    local.x = dx * c - dz * s
    local.z = dx * s + dz * c
  }
  return local
}
export function renderRider(p: Pose, distance: number): Pose {
  return { ...p, ...toWorld(toLocal(p, distance)) }
}
export function occupiedSeat(p: Pose, distance: number) {
  const local = toLocal(p, distance)
  return seats.find(s => s.car === local.car && Math.abs(s.x - local.x) < .1 && Math.abs(s.z - local.z) < .1)
}
export function rideLabel(p: Pose, distance: number) {
  if (p.state === 'wait') return '열차 대기 취소'
  if (p.state !== 'ride' && p.state !== 'aisle') return ''
  if (distance === TRAIN_STOP) return '열차 하차'
  if (p.state === 'aisle') return '열차 가까운 빈자리 앉기'
  const seat = occupiedSeat(p, distance)
  return seat ? `열차 ${seat.car}호차 ${seat.id}번 · 일어나기` : '열차 일어나기'
}

export function rideCommand(c: Passenger, m: Record<string, unknown>, peers: Iterable<Passenger>, now: number) {
  const r = c.ride
  if (m.index !== undefined && (typeof m.index !== 'number' || !Number.isInteger(m.index) || !seats[m.index - 1]))
    return '좌석 번호를 확인해 주세요.'
  if (r?.state === 'BOARDING') {
    c.ride = null
    return
  }
  if (r && trainPhase(now) === 'BOARDING' && m.index === undefined) {
    r.state = 'EXITING'
    return
  }
  if (r && ['STOPPED', 'DOORS_OPEN', 'DOORS_CLOSING'].includes(trainPhase(now))) return '탑승 시간에만 내릴 수 있어요.'
  if (r?.state === 'EXITING') return '하차 중이에요.'
  if (r?.seat) {
    if (m.index !== undefined) return '일어난 뒤 좌석을 선택해 주세요.'
    r.seat = null
    r.x = 0
    r.state = 'ON_TRAIN_STANDING'
    return
  }
  const station = places[5]
  if (!r && Math.hypot(c.pose.x - station.x, c.pose.z - station.z) >= 4) return '역 승강장에서 탑승해 주세요.'
  const riders = Array.from(peers, peer => peer.ride).filter(Boolean)
  if (!r && riders.length >= seats.length) return '열차가 만석이에요.'
  const taken = new Set(riders.map(other => other?.seat))
  const near = (s: Seat) => r ? Math.hypot(s.x - r.x, s.z - r.z) : 0
  const seat = seats.filter(s => !taken.has(s.id) && (m.index === undefined || s.id === m.index)
    && (!r || (s.car === r.car && near(s) < 1.55))).sort((a, b) => near(a) - near(b))[0]
  if (!seat) return r ? '가까운 빈 좌석으로 이동해 주세요.' : '빈 좌석이 없거나 이미 예약된 좌석이에요.'
  c.ride = {
    ...seat, seat: seat.id, state: r ? 'ON_TRAIN_SEATED' : 'BOARDING', boarded: r?.boarded ?? 0,
    automaticExit: r?.automaticExit ?? m.action !== 'board',
  }
}

export function stepRider(c: Passenger, peers: Iterable<Passenger>, now: number, dt: number, active: boolean) {
  const r = c.ride
  if (!r) return false
  c.jump = false
  const open = trainPhase(now) === 'BOARDING'
  if (r.state === 'BOARDING') {
    if (!open) {
      c.pose.state = 'wait'
      return true
    }
    r.boarded = now
    r.state = 'ON_TRAIN_SEATED'
  }
  if (r.state === 'EXITING' || (r.automaticExit && open && now - r.boarded > TRAIN_DWELL * 1000)) {
    const { x, z } = arrival(5, Array.from(peers, v => v.pose).filter(p => p !== c.pose))
    Object.assign(c.pose, { x, z, y: height(x, z), yaw: 0, state: 'idle' })
    c.last = 0
    c.ride = null
    return true
  }
  if (active && !r.seat) {
    const yaw = trainPose[r.car].yaw
    const s = Math.sin(yaw), co = Math.cos(yaw)
    const scale = dt * 3 / Math.max(7, Math.hypot(c.dx, c.dz))
    r.x = Math.max(-.18, Math.min(.18, r.x + (c.dx * co - c.dz * s) * scale))
    r.z += (c.dx * s + c.dz * co) * scale
    // Cross the flexible connection at its midpoint, keeping the distance walked.
    if (r.z > 3.4 && r.car > 1) { r.car--; r.z -= 6.8 }
    if (r.z < -3.4 && r.car < 3) { r.car++; r.z += 6.8 }
    if (r.car === 1) r.z = Math.min(2.66, r.z)
    if (r.car === 3) r.z = Math.max(-2.66, r.z)
  }
  Object.assign(c.pose, toWorld(r), { y: r.seat ? 1.24 : 1.28, state: r.seat ? 'ride' : 'aisle' })
  return true
}
