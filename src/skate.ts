// Ice skating physics: velocity changes toward the wanted velocity at a limited acceleration (inertia, wide turns),
// and coasts with very low friction when there is no input. Pure, so server and tests share it.
export const SKATE = { accel: 9, friction: 0.28, max: 14, boost: 1.25 }
export type V2 = { x: number; z: number }
export function skateStep(v: V2, want: V2, active: boolean, dt: number): V2 {
  let { x, z } = v
  if (active && (want.x || want.z)) {
    const dx = want.x * SKATE.boost - x, dz = want.z * SKATE.boost - z, d = Math.hypot(dx, dz)
    if (d > 1e-6) { const step = Math.min(d, SKATE.accel * dt); x += dx / d * step; z += dz / d * step }
  } else {
    const k = Math.exp(-SKATE.friction * dt)
    x *= k; z *= k
  }
  const s = Math.hypot(x, z)
  if (s > SKATE.max) { x *= SKATE.max / s; z *= SKATE.max / s }
  if (s < .05 && !active) { x = 0; z = 0 }
  return { x, z }
}
