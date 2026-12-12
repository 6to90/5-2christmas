'use client'
import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { input } from './input'
import { WORLD_R, blocked, getSpawns, height, resolve } from './world'

const SPEED = 7, RUN = 11, GRAVITY = 28, JUMP = 9.5, DIST = 8
const m = (c: string, r = 0.8) => <meshStandardMaterial color={c} roughness={r} />

export function Player({ playerRef }: { playerRef: React.RefObject<THREE.Group | null> }) {
  const { camera } = useThree()
  const st = useRef({ x: getSpawns()[0].x, y: 0, z: getSpawns()[0].z, vy: 0, yaw: 0, pitch: 0.35, face: Math.PI, walk: 0, init: false })
  const legs = useRef<THREE.Group[]>([])
  const camPos = useRef(new THREE.Vector3())

  useFrame((_, rawDt) => {
    const s = st.current, g = playerRef.current!, dt = Math.min(rawDt, 0.05)
    // look
    s.yaw -= input.lookX * 0.0035
    s.pitch = Math.min(1.2, Math.max(-0.1, s.pitch + input.lookY * 0.0035))
    input.lookX = input.lookY = 0

    // move relative to camera
    const k = input.keys
    const fw = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.joyY
    const rt = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.joyX
    const len = Math.hypot(fw, rt)
    const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw)
    let mx = 0, mz = 0
    if (len > 0.01) {
      const sp = (k.has('ShiftLeft') || k.has('ShiftRight') ? RUN : SPEED) * Math.min(1, len)
      mx = (-sy * fw + cy * rt) / len * sp
      mz = (-cy * fw - sy * rt) / len * sp
      s.face = Math.atan2(mx, mz)
      s.walk += dt * sp * 1.4
    }
    let nx = s.x + mx * dt, nz = s.z + mz * dt
    const r = Math.hypot(nx, nz)
    if (r > WORLD_R) { nx *= WORLD_R / r; nz *= WORLD_R / r }
    ;[nx, nz] = resolve(nx, nz, s.y)
    s.x = nx; s.z = nz

    // vertical: gravity + terrain height
    const ground = height(s.x, s.z)
    if (!s.init) { s.y = ground; s.init = true }
    if ((k.has('Space') || input.jump) && s.y <= ground + 0.05) s.vy = JUMP
    s.vy -= GRAVITY * dt
    s.y += s.vy * dt
    if (s.y <= ground) { s.y = ground; s.vy = 0 }

    // character
    g.position.set(s.x, s.y, s.z)
    g.rotation.y += Math.atan2(Math.sin(s.face - g.rotation.y), Math.cos(s.face - g.rotation.y)) * Math.min(1, dt * 14)
    const sw = len > 0.01 && s.y <= ground + 0.05 ? Math.sin(s.walk) * 0.8 : 0
    legs.current[0].rotation.x = sw; legs.current[1].rotation.x = -sw
    legs.current[2].rotation.x = -sw; legs.current[3].rotation.x = sw

    // camera: orbit, pulled in if buildings/trees/terrain are in the way
    const tx = s.x, ty = s.y + 2, tz = s.z
    const cp = Math.cos(s.pitch), sp2 = Math.sin(s.pitch)
    const dir = [sy * cp, sp2, cy * cp]
    let d = DIST
    for (let t = 1.5; t <= DIST; t += 0.5) {
      const px = tx + dir[0] * t, py = ty + dir[1] * t, pz = tz + dir[2] * t
      if (py < height(px, pz) + 0.6 || blocked(px, pz, py)) { d = Math.max(1.5, t - 0.5); break }
    }
    const want = new THREE.Vector3(tx + dir[0] * d, ty + dir[1] * d, tz + dir[2] * d)
    want.y = Math.max(want.y, height(want.x, want.z) + 0.6)
    if (camPos.current.lengthSq() === 0) camPos.current.copy(want)
    camPos.current.lerp(want, 1 - Math.exp(-14 * dt))
    camera.position.copy(camPos.current)
    camera.lookAt(tx, ty - 0.3, tz)
  })

  const leg = (x: number, i: number) => (
    <group key={i} position={[x, 0.75, 0]} ref={(e) => { if (e) legs.current[i] = e }}>
      <mesh position-y={-0.37} castShadow><boxGeometry args={[0.28, 0.75, 0.3]} />{m('#2d3a6b')}</mesh>
    </group>
  )
  const arm = (x: number, i: number) => (
    <group key={i} position={[x, 1.6, 0]} ref={(e) => { if (e) legs.current[i] = e }}>
      <mesh position-y={-0.35} castShadow><boxGeometry args={[0.22, 0.7, 0.22]} />{m('#d63a3a')}</mesh>
    </group>
  )
  return (
    <group ref={playerRef} scale={0.85}>
      {leg(-0.17, 0)}{leg(0.17, 1)}{arm(-0.5, 2)}{arm(0.5, 3)}
      <mesh position-y={1.2} castShadow><boxGeometry args={[0.78, 0.9, 0.46]} />{m('#d63a3a')}</mesh>
      <mesh position-y={1.62} rotation-x={Math.PI / 2}><torusGeometry args={[0.3, 0.1, 8, 16]} />{m('#2f9e5b')}</mesh>
      <mesh position-y={1.95} castShadow><sphereGeometry args={[0.3, 16, 12]} />{m('#f3c9a5')}</mesh>
      <mesh position={[0, 2.22, 0]} castShadow><coneGeometry args={[0.32, 0.6, 12]} />{m('#d63a3a')}</mesh>
      <mesh position={[0, 2.54, 0]}><sphereGeometry args={[0.1, 8, 6]} />{m('#ffffff')}</mesh>
    </group>
  )
}
