import { blocked, boundary, garage, height, type Pose } from './world.ts'

export const vehicleKinds = [
  { label: '자동차', speed: 22, reverse: 6, turn: 1.75, radius: 1.05, length: 1.8, seat: 0.95 },
  { label: '오토바이', speed: 26, reverse: 3, turn: 2.4, radius: 0.47, length: 1, seat: 0.7 },
  { label: '자전거', speed: 12, reverse: 2, turn: 2.8, radius: 0.42, length: 0.85, seat: 0.7 },
] as const

type Position = { x: number; z: number; yaw: number }
export type Vehicle = Position & { kind: number; driver: number; speed: number; steer: number }
export const parking: Position[] = Array.from({ length: 9 }, (_, i) => ({
  x: garage.x + 6 + i * 4,
  z: garage.z,
  yaw: 0,
}))

export function clearVehicle(v: Vehicle, x: number, z: number, yaw: number, fleet: Vehicle[]) {
  const kind = vehicleKinds[v.kind]
  const s = Math.sin(yaw), c = Math.cos(yaw), y = height(x, z)
  for (const length of [-kind.length, 0, kind.length]) {
    for (const width of [-kind.radius, 0, kind.radius]) {
      const px = x + s * length + c * width
      const pz = z + c * length - s * width
      const [bx, bz] = boundary(px, pz)
      if (bx !== px || bz !== pz || blocked(px, pz, y)) return false
    }
    const px = x + s * length, pz = z + c * length
    if (fleet.some(other => {
      if (other === v) return false
      const dx = px - other.x, dz = pz - other.z
      const sn = Math.sin(other.yaw), cs = Math.cos(other.yaw)
      return Math.abs(dx * sn + dz * cs) < vehicleKinds[other.kind].length + kind.radius &&
        Math.abs(dx * cs - dz * sn) < vehicleKinds[other.kind].radius + kind.radius
    })) return false
  }
  return true
}

export class Fleet {
  vehicles: Vehicle[] = parking.map((p, i) => ({ ...p, kind: Math.floor(i / 3), driver: 0, speed: 0, steer: 0 }))

  mounted(id: number) {
    return this.vehicles.find(v => v.driver === id)
  }

  board(p: Pose, index: unknown) {
    const v = typeof index === 'number' && Number.isInteger(index) ? this.vehicles[index] : undefined
    if (!v || this.mounted(p.id) || v.driver || Math.hypot(p.x - v.x, p.z - v.z) > 5 ||
        Math.abs(p.y - height(v.x, v.z)) > 2) return false
    v.driver = p.id
    return true
  }

  leave(p: Pose, recover: boolean) {
    const v = this.mounted(p.id)
    if (!v) return false
    if (!recover && Math.abs(v.speed) > 2) return false
    const kind = vehicleKinds[v.kind]
    for (const side of [-1, 1]) {
      if (recover) break
      const x = v.x + side * (kind.radius + 0.9) * Math.cos(v.yaw)
      const z = v.z - side * (kind.radius + 0.9) * Math.sin(v.yaw)
      const y = height(x, z)
      const [bx, bz] = boundary(x, z)
      if (x !== bx || z !== bz || blocked(x, z, y) ||
          this.vehicles.some(other => other !== v && Math.hypot(x - other.x, z - other.z) < vehicleKinds[other.kind].length + 0.7)) continue
      Object.assign(p, { x, y, z, state: 'idle' })
      this.release(p.id, false)
      return true
    }
    if (!recover) return false
    this.release(p.id)
    Object.assign(p, { ...garage, y: height(garage.x, garage.z), state: 'idle' })
    return true
  }

  release(id: number, park = true) {
    const v = this.mounted(id)
    if (!v) return
    if (park) {
      const target = parking[this.vehicles.indexOf(v)]
      if (clearVehicle(v, target.x, target.z, target.yaw, this.vehicles)) Object.assign(v, target)
    }
    v.driver = v.speed = v.steer = 0
  }

  step(v: Vehicle, p: Pose, throttle: number, steer: number, brake: boolean, dt: number) {
    const kind = vehicleKinds[v.kind]
    const target = brake ? 0 : throttle * (throttle < 0 ? kind.reverse : kind.speed)
    const acceleration = brake ? 26 : throttle ? 12 : 5
    v.speed += Math.sign(target - v.speed) * Math.min(Math.abs(target - v.speed), acceleration * dt)
    v.steer = steer * Math.min(1, Math.abs(v.speed) / 8)
    const turn = v.steer * kind.turn * Math.sign(v.speed) * dt
    const yaw = Math.atan2(Math.sin(v.yaw + turn), Math.cos(v.yaw + turn))
    const x = v.x + Math.sin(yaw) * v.speed * dt
    const z = v.z + Math.cos(yaw) * v.speed * dt
    if (clearVehicle(v, x, z, yaw, this.vehicles)) Object.assign(v, { x, z, yaw })
    else v.speed = 0
    Object.assign(p, { x: v.x, z: v.z, y: height(v.x, v.z) + kind.seat, yaw: v.yaw, state: 'drive' })
  }
}
