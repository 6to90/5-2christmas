import { boundary, resolve } from './world.ts'

// Visual-only prediction. The server is still authoritative; the avatar cannot
// get more than a small distance ahead of its most recent verified position.
export function predictedWalk(
  x: number, z: number, y: number,
  serverX: number, serverZ: number,
  dx: number, dz: number, running: boolean, dt: number,
): [number, number] {
  const speed = running ? 11 : 7
  const step = Math.min(.05, Math.max(0, dt))
  const errorX = serverX - x, errorZ = serverZ - z
  const correction = 1 - Math.exp(-3 * step)
  const bx = x + errorX * correction, bz = z + errorZ * correction
  const [nx, nz] = boundary(bx + dx * speed * step, bz + dz * speed * step)
  let [px, pz] = resolve(nx, nz, y)
  const lead = Math.hypot(px - serverX, pz - serverZ)
  const cap = running ? 2.1 : 1.4
  if (lead > cap) {
    const k = cap / lead
    ;[px, pz] = resolve(serverX + (px - serverX) * k, serverZ + (pz - serverZ) * k, y)
  }
  // Collision resolution may itself move the visual point: never exceed cap.
  if (Math.hypot(px - serverX, pz - serverZ) > cap + .001) return [serverX, serverZ]
  return [px, pz]
}
