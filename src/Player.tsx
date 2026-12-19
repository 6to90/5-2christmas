'use client'
import { createInstances } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useImperativeHandle, useRef } from 'react'
import * as THREE from 'three'
import { input } from './input'
import { blocked, height, CAPACITY } from './world'
import { label } from './Landmarks'

const [Boxes, Box] = createInstances()
const [Balls, Ball] = createInstances()
const [Sleeves, Sleeve] = createInstances()
const [Rings, Ring] = createInstances()
const [Coats, Coat] = createInstances()
const [Hems, Hem] = createInstances()
const [Hats, Hat] = createInstances()

// All players share the same seven draw calls for their bodies and moving limbs.
export function Avatars({ children }: { children: React.ReactNode }) {
  const props = { limit: CAPACITY, frustumCulled: false, castShadow: true }
  const fabric = <meshStandardMaterial roughness={0.8} />
  return (
    <Boxes {...props} limit={CAPACITY * 4}>
      <boxGeometry />
      {fabric}
      <Balls {...props} limit={CAPACITY * 6}>
        <sphereGeometry args={[1, 10, 8]} />
        {fabric}
        <Sleeves {...props} limit={CAPACITY * 2}>
          <capsuleGeometry args={[0.145, 0.42, 4, 8]} />
          {fabric}
          <Rings {...props} limit={CAPACITY * 2} castShadow={false}>
            <torusGeometry args={[0.3, 0.09, 8, 16]} />
            {fabric}
            <Coats {...props}>
              <cylinderGeometry args={[0.36, 0.47, 0.9, 12]} />
              {fabric}
              <Hems {...props} castShadow={false}>
                <cylinderGeometry args={[0.47, 0.49, 0.14, 12]} />
                {fabric}
                <Hats {...props}>
                  <coneGeometry args={[0.36, 0.53, 12]} />
                  {fabric}
                  {children}
                </Hats>
              </Hems>
            </Coats>
          </Rings>
        </Sleeves>
      </Balls>
    </Boxes>
  )
}

export function Player({
  self = false,
  playerPosition,
  id,
  name,
}: {
  playerPosition: React.RefObject<THREE.Group | null>
  self?: boolean
  id: number
  name: string
}) {
  const { camera } = useThree()
  const avatar = useRef<THREE.Group>(null)
  useImperativeHandle(self ? playerPosition : null, () => avatar.current!, [])
  const st = useRef({ pitch: 0.045, walk: 0, init: false, d: 10 })
  const tag = useRef<THREE.Sprite>(null)
  const legs = useRef<THREE.Group[]>([])

  useFrame(
    ({ clock }, rawDt) => {
      const s = st.current,
        g = avatar.current!,
        dt = Math.min(rawDt, 0.1)
      const pose = input.poses.get(id)
      if (!pose) return
      const { x, y, z, yaw, state } = pose
      const snap = !s.init || Math.hypot(g.position.x - x, g.position.z - z) > 5
      const alpha = snap ? 1 : 1 - Math.exp(-17 * dt)
      g.position.x += (x - g.position.x) * alpha
      g.position.y += (y - g.position.y) * alpha
      g.position.z += (z - g.position.z) * alpha
      g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * alpha
      s.walk += dt * (state === 'run' ? 15 : 10)
      const air = state === 'jump' || state === 'fall'
      const dancing = state === 'dance' || state === 'danceSpin'
      const bike = state === 'drive' && input.vehicles.find(v => v.driver === id && v.kind === 2)
      const time = (input.festival?.now ?? 0) / 1000 + (performance.now() - input.festivalAt) / 1000
      const sway = dancing ? Math.sin(time * (state === 'danceSpin' ? 8 : 5)) : 0
      g.rotation.z = sway * 0.18
      const sw = dancing ? sway * 0.37 : air ? 0.48 : state === 'walk' || state === 'run' ? Math.sin(s.walk) * 0.8 :
        (state === 'ride' || state === 'drive') ? -0.87 : 0
      legs.current[0].rotation.x = sw
      legs.current[1].rotation.x = -sw
      if (state === 'ride' || state === 'drive') legs.current[1].rotation.x = sw
      if (bike) {
        const pedal = Math.sin(s.walk) * Math.min(0.63, Math.abs(bike.speed) * 0.21)
        legs.current[0].rotation.x += pedal
        legs.current[1].rotation.x -= pedal
      }
      legs.current[2].rotation.x = dancing ? 1.8 + sway : state === 'celebrate' || air ? 2 : -sw
      legs.current[3].rotation.x =
        dancing ? 1.8 - sway : state === 'wave' || state === 'celebrate' ? 2.7 + Math.sin(clock.elapsedTime * 14) * 0.4 : air ? 2 : sw
      s.init = true
      // Instanced parts inherit world transforms even when the parent is hidden.
      if (!self) {
        const d = camera.position.distanceTo(g.position)
        const screen = tag.current!
        const scale = Math.min(2.9, d * 0.115)
        screen.scale.set(scale, scale * 0.24, 1)
        screen.visible = d < 30
        const local = playerPosition.current
        const along =
          (g.position.x - camera.position.x) * Math.sin(input.yaw) +
          (g.position.z - camera.position.z) * Math.cos(input.yaw)
        const across =
          (g.position.x - camera.position.x) * Math.cos(input.yaw) -
          (g.position.z - camera.position.z) * Math.sin(input.yaw)
        const obscures =
          local &&
          along < 0 &&
          -along < Math.hypot(local.position.x - camera.position.x, local.position.z - camera.position.z) &&
          Math.abs(across) < 0.82
        g.visible = d > 2.9 && !obscures
        g.scale.setScalar(g.visible ? 0.85 : 0.00001)
        return
      }
      if (snap) input.yaw = yaw - Math.PI
      if (state === 'drive' && input.chase) {
        const desired = yaw - Math.PI
        input.yaw += Math.atan2(Math.sin(desired - input.yaw), Math.cos(desired - input.yaw)) * alpha
      }
      input.yaw -= input.lookX * 0.0035
      s.pitch = Math.min(1.2, Math.max(-0.35, s.pitch + input.lookY * 0.0035))
      input.lookX = input.lookY = 0
      const { x: tx, y: base, z: tz } = g.position,
        ty = base + 1.8
      const dx = Math.sin(input.yaw) * Math.cos(s.pitch),
        dy = Math.sin(s.pitch),
        dz = Math.cos(input.yaw) * Math.cos(s.pitch)
      let d = state === 'drive' && !input.chase ? 4 : input.zoom
      for (let t = 0.25; t <= d; t += 0.2) {
        const px = tx + dx * t,
          py = ty + dy * t,
          pz = tz + dz * t
        if (py < height(px, pz) + 0.45 || blocked(px, pz, py)) {
          d = Math.max(0.12, t - 0.2)
          break
        }
      }
      s.d = Math.min(d, s.d + (d - s.d) * (1 - Math.exp(-10 * dt)))
      g.visible = s.d > 0.75
      g.scale.setScalar(g.visible ? 0.85 : 0.00001)
      camera.position.set(tx + dx * s.d, ty + dy * s.d, tz + dz * s.d)
      camera.lookAt(tx, ty + Math.max(0, s.d - 4) * 0.17, tz)
    },
    self ? -2 : -1,
  )

  const coat = ['#287352', '#ce3546', '#384d91', '#9b568f'][id % 4]
  const leg = (x: number, i: number) => (
    <group
      key={i}
      position={[x, 0.75, 0]}
      ref={(e) => {
        if (e) legs.current[i] = e
      }}
    >
      <Box position-y={-0.37} scale={[0.28, 0.67, 0.3]} color="#2d3a6b" />
      <Box position={[0, -0.61, 0.045]} scale={[0.31, 0.27, 0.43]} color="#482e25" />
    </group>
  )
  const arm = (x: number, i: number) => (
    <group
      key={i}
      position={[x, 1.6, 0]}
      ref={(e) => {
        if (e) legs.current[i] = e
      }}
    >
      <Sleeve position-y={-0.35} color={coat} />
      <Ball position-y={-0.68} scale={0.15} color="#f8e7d1" />
    </group>
  )
  return (
    <group ref={avatar} scale={0.85}>
      {!self && (
        <sprite ref={tag} position={[0, 3.15, 0]} scale={[2.5, 0.6, 1]}>
          <spriteMaterial map={label({ text: name, w: 2.5, h: 0.6, color: '#b00037' })} toneMapped={false} />
        </sprite>
      )}
      {leg(-0.17, 0)}
      {leg(0.17, 1)}
      {arm(-0.5, 2)}
      {arm(0.5, 3)}
      <Coat position-y={1.2} scale-z={0.74} color={coat} />
      <Hem position-y={0.83} scale-z={0.74} color="#fff7da" />
      <Ring position-y={1.62} rotation-x={Math.PI / 2} color="#2f9e5b" />
      <Ball position-y={1.95} scale={0.3} color="#f3c9a5" />
      {[-1, 1].map((side) => (
        <Ball key={side} position={[side * 0.108, 1.93, 0.277]} scale={0.032} color="#332126" />
      ))}
      <Ring position-y={2.1} rotation-x={Math.PI / 2} color="#fff9e9" />
      <Hat position={[0, 2.32, 0]} color={coat} />
      <Ball position={[0, 2.6, 0]} scale={0.1} color="#fff" />
    </group>
  )
}
