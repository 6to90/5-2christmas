import { blocked, boundary, CAPACITY, garage, height, type Pose } from './world.ts'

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
  }
  // Symmetric oriented rectangle separation. The old sampled approximation
  // could accept a rotated rental that another car considered overlapping.
  for (const other of fleet) {
    if (other === v || !other.driver) continue
    const profile=vehicleKinds[other.kind], os=Math.sin(other.yaw), oc=Math.cos(other.yaw)
    const dx=other.x-x,dz=other.z-z
    if(Math.hypot(dx,dz)>kind.length+kind.radius+profile.length+profile.radius+.2)continue
    const axes=[[s,c],[c,-s],[os,oc],[oc,-os]]
    const separate=axes.some(([ax,az])=>{
      const a=kind.length*Math.abs(s*ax+c*az)+kind.radius*Math.abs(c*ax-s*az)
      const b=profile.length*Math.abs(os*ax+oc*az)+profile.radius*Math.abs(oc*ax-os*az)
      return Math.abs(dx*ax+dz*az)>=a+b+.14
    })
    if(!separate)return false
  }
  return true
}

export class Fleet {
  // The first nine entries are permanent rental points, not finite inventory.
  // Active rentals are bounded by the room capacity and disappear on release.
  vehicles: Vehicle[] = parking.map((p, i) => ({ ...p, kind: Math.floor(i / 3), driver: 0, speed: 0, steer: 0 }))

  mounted(id: number) {
    return this.vehicles.find(v => v.driver === id)
  }

  board(p: Pose, index: unknown) {
    const v = typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < parking.length ? this.vehicles[index] : undefined
    if (!v || this.mounted(p.id) || this.vehicles.length >= parking.length + CAPACITY ||
        Math.hypot(p.x - v.x, p.z - v.z) > 5 || Math.abs(p.y - height(v.x, v.z)) > 2) return false
    const rental: Vehicle = { ...v, driver: p.id }
    // A crowded rental point fans vehicles into nearby free positions. No player
    // can reserve more than one vehicle or grow storage by repeatedly boarding.
    for (let ring = 0; ring <= 9; ring++) {
      const count = Math.max(1, ring * 8)
      for (let i = 0; i < count; i++) {
        const angle = (i + ring * .5) * Math.PI * 2 / count
        const x = v.x + Math.sin(angle) * ring * 3.7
        const z = v.z + Math.cos(angle) * ring * 3.7
        // Point outward in crowded areas and reserve an initial clear pull-away.
        // This avoids spawning a rider facing directly into a wall or the next rental.
        const headings = ring ? [angle, v.yaw, angle+Math.PI/2, angle-Math.PI/2, v.yaw+Math.PI] : [v.yaw,v.yaw+Math.PI/2,v.yaw-Math.PI/2,v.yaw+Math.PI]
        for (const heading of headings) {
          const yaw = Math.atan2(Math.sin(heading),Math.cos(heading))
          if (!clearVehicle(rental, x, z, yaw, this.vehicles) ||
              !clearVehicle(rental, x+Math.sin(yaw)*3, z+Math.cos(yaw)*3, yaw, this.vehicles)) continue
          Object.assign(rental, { x, z, yaw })
          this.vehicles.push(rental)
          Object.assign(p, { x, z, y: height(x,z) + vehicleKinds[rental.kind].seat, yaw: rental.yaw, state: 'drive' })
          return true
        }
      }
    }
    return false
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
          this.vehicles.some(other => other !== v && other.driver && Math.hypot(x - other.x, z - other.z) < vehicleKinds[other.kind].length + 0.7)) continue
      Object.assign(p, { x, y, z, state: 'idle' })
      this.release(p.id, false)
      return true
    }
    if (!recover) return false
    this.release(p.id)
    Object.assign(p, { ...garage, y: height(garage.x, garage.z), state: 'idle' })
    return true
  }

  release(id: number, _park = true) {
    const v = this.mounted(id)
    if (v) this.vehicles.splice(this.vehicles.indexOf(v), 1)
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
