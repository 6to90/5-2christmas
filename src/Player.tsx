'use client'
import { sfx } from './sfx'
import { createInstances } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useImperativeHandle, useRef } from 'react'
import * as THREE from 'three'
import { input, movement } from './input'
import { predictedWalk } from './visual-prediction'
import { renderRider } from './train'
import { arena, danceFloor } from './festival'
import { blocked, height, CAPACITY, stage, festival, trainPose } from './world'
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

export function cameraFrame(camera: THREE.Camera, dt: number, pitch: number) {
  const { mode, target, car, event } = input.camera
  const pose = input.poses.get(target)
  const look = (x: number, y: number, z: number, yaw: number, d: number, rise: number) => {
    camera.position.set(x - d * Math.sin(yaw), y + rise, z - d * Math.cos(yaw))
    camera.lookAt(x, y, z)
    input.yaw = yaw - Math.PI
  }
  if (mode === 'event') {
    const kind = event || (input.festival?.ceremony.phase && !['idle','ended'].includes(input.festival.ceremony.phase)
      ? 'awards' : input.festival?.event?.kind)
    if (kind === 'awards') look(stage.x, 3, stage.z, 0, 17, 3)
    else if (kind === 'dance') look(danceFloor.x, 1, danceFloor.z, 0, 12, 6)
    else if (kind === 'snow' || kind === 'teams') look(arena.x, 1, arena.z, 0, 19, 14)
    else if (kind === 'race') look(111, 1, 84, 0, 35, 64)
    else look(festival.x, 1, festival.z, 0, 21, kind === 'treasure' ? 35 : 12)
  } else if (mode === 'train' || mode === 'cabin') {
    const p = trainPose[car]
    if (mode === 'cabin') look(p.x, 2.36, p.z, p.yaw + Math.PI, 2.65, .74)
    else look(p.x, 2, p.z, p.yaw + 1.05, 16, 7)
  } else if (mode !== 'free' && pose) {
    const onboard = pose.state === 'ride' || pose.state === 'aisle'
    const p = onboard ? renderRider(pose, input.train) : pose
    const eye = p.y + (onboard ? 1.36 : 1.65)
    if (mode === 'first') {
      camera.position.set(p.x, eye, p.z)
      camera.rotation.set(-pitch, p.yaw - Math.PI, 0, 'YXZ')
      input.yaw = p.yaw - Math.PI
    } else look(p.x, eye, p.z, p.yaw, onboard ? 1.25 : mode === 'vehicle' ? 12 : 6, onboard ? .45 : 2.8)
  } else {
    const { x, z } = movement()
    const speed = (input.keys.has('ShiftLeft') ? 45 : 10) * dt
    const vertical = Number(input.keys.has('Space')) - Number(input.keys.has('ControlLeft') || input.keys.has('ControlRight'))
    camera.position.x += x * speed
    camera.position.z += z * speed
    camera.position.y += vertical * speed
    camera.rotation.set(-pitch, input.yaw, 0, 'YXZ')
  }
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
  const st = useRef({ pitch: 0.045, walk: 0, init: false, d: 10, trainYaw: null as number | null, air: false, land: 0, stepSign: 0, fov: 0, px: 0, pz: 0 })
  const tag = useRef<THREE.Sprite>(null)
  const legs = useRef<THREE.Group[]>([])

  useFrame(
    ({ clock }, rawDt) => {
      const s = st.current,
        g = avatar.current!,
        dt = Math.min(rawDt, 0.1)
      const pose = input.poses.get(id)
      if (self && s.fov !== input.fov) {
        s.fov = input.fov
        if (camera instanceof THREE.PerspectiveCamera) { camera.fov = input.fov; camera.updateProjectionMatrix() }
      }
      if (self && (input.watching || input.photo)) {
        input.yaw -= input.lookX * .0035 * input.sens
        s.pitch = Math.min(1.5, Math.max(-1.5, s.pitch + input.lookY * .0035 * input.sens * input.ySign))
        input.lookX = input.lookY = 0
        cameraFrame(camera, dt, s.pitch)
        if (input.watching) {
          g.position.copy(camera.position)
          g.scale.setScalar(.00001)
          g.visible = false
          s.init = false
          return
        }
      }
      if (!pose) return
      const onboard = pose.state === 'ride' || pose.state === 'aisle'
      const { x, y, z, yaw, state } = onboard ? renderRider(pose, input.train) : pose
      const snap = !s.init || Math.hypot(g.position.x - x, g.position.z - z) > 5
      const alpha = snap || onboard ? 1 : 1 - Math.exp(-(input.httpMode ? 11 : 17) * dt)
      // Predict only normal local walking, never event/admin/vehicle/jump state.
      // This changes rendering only; authoritative server pose remains untouched.
      const canPredict = self && input.httpMode && !snap && !input.paused &&
        !input.watching && !input.photo && !input.fly && !input.festival?.event &&
        performance.now() - input.poseAt < 500 &&
        (state === 'idle' || state === 'walk' || state === 'run')
      const walk = canPredict ? movement(false, false) : null
      if (walk && Math.hypot(walk.x, walk.z) > .001) {
        const next = predictedWalk(g.position.x, g.position.z, y, x, z, walk.x, walk.z, walk.run, dt)
        g.position.x = next[0]
        g.position.z = next[1]
      } else {
        g.position.x += (x - g.position.x) * alpha
        g.position.z += (z - g.position.z) * alpha
      }
      g.position.y += (y - (state === 'sit' ? .38 : 0) - g.position.y) * alpha
      g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * alpha
      s.walk += dt * (state === 'run' ? 15 : state === 'skate' ? 7 : 10)
      const air = state === 'jump' || state === 'fall'
      if (self) {
        const moved = dt > 0 ? Math.hypot(g.position.x - s.px, g.position.z - s.pz) / dt : 0
        s.px = g.position.x; s.pz = g.position.z
        sfx.skate(state === 'skate' && !air ? moved : 0)
        if (!s.air && air && state === 'jump') sfx.jump()
        if (s.air && !air && !onboard && state !== 'drive') sfx.land()
        const phase = Math.sign(Math.sin(s.walk))
        if (phase !== s.stepSign && phase > 0 && (state === 'walk' || state === 'run') && !air) sfx.step()
        s.stepSign = phase
      }
      if (s.air && !air && !onboard && state !== 'drive') s.land = .16
      s.air = air
      s.land = Math.max(0, s.land - dt)
      g.position.y -= Math.sin(Math.PI * s.land / .16) * .055
      const dancing = state === 'dance' || state === 'danceSpin'
      const bike = state === 'drive' && input.vehicles.find(v => v.driver === id && v.kind === 2)
      const time = (input.festival?.now ?? 0) / 1000 + (performance.now() - input.festivalAt) / 1000
      const sway = dancing ? Math.sin(time * (state === 'danceSpin' ? 8 : 5)) : 0
      g.rotation.z = sway * 0.18
      const sw = dancing ? sway * 0.37 : air ? 0.48 : state === 'skate' ? Math.sin(s.walk * .5) * .45 : state === 'walk' || state === 'run' ? Math.sin(s.walk) * 0.8 :
        (state === 'ride' || state === 'drive' || state === 'sit') ? -0.87 : 0
      legs.current[0].rotation.x = sw
      legs.current[1].rotation.x = -sw
      if (state === 'ride' || state === 'drive' || state === 'sit') legs.current[1].rotation.x = sw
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
      if (self && input.photo) {
        g.visible = true
        g.scale.setScalar(onboard ? .7 : .85)
        return
      }
      if (!self) {
        const d = camera.position.distanceTo(g.position)
        const screen = tag.current!
        const scale = Math.min(2.9, d * 0.115)
        screen.scale.set(scale, scale * 0.24, 1)
        screen.visible = !input.photo && d < 30
        const local = playerPosition.current
        const along =
          (g.position.x - camera.position.x) * Math.sin(input.yaw) +
          (g.position.z - camera.position.z) * Math.cos(input.yaw)
        const across =
          (g.position.x - camera.position.x) * Math.cos(input.yaw) -
          (g.position.z - camera.position.z) * Math.sin(input.yaw)
        const obscures =
          !input.watching && !input.photo && !onboard && local &&
          along < 0 &&
          -along < Math.hypot(local.position.x - camera.position.x, local.position.z - camera.position.z) &&
          Math.abs(across) < 0.82
        g.visible = d > (onboard || input.watching ? .55 : 2.9) && !obscures
        g.scale.setScalar(g.visible ? (onboard ? .7 : .85) : .00001)
        return
      }
      if (onboard) {
        input.yaw = s.trainYaw === null ? yaw - Math.PI : input.yaw + yaw - s.trainYaw
        s.trainYaw = yaw
        input.yaw -= input.lookX * .0035 * input.sens
        s.pitch = Math.min(1.2, Math.max(-1, s.pitch + input.lookY * .0035 * input.sens * input.ySign))
        input.lookX = input.lookY = 0
        if (input.seatThird) {
          // Third person inside the moving carriage: offset is clamped in the car's local frame so it never leaves the walls.
          g.visible = true
          g.scale.setScalar(.7)
          const sn = Math.sin(yaw), cs = Math.cos(yaw), d = 1.9
          const ox = Math.sin(input.yaw) * Math.cos(s.pitch) * d, oz = Math.cos(input.yaw) * Math.cos(s.pitch) * d
          const lx = Math.max(-1.05, Math.min(1.05, ox * cs - oz * sn)), lz = Math.max(-2.6, Math.min(2.6, ox * sn + oz * cs))
          camera.position.set(x + lx * cs + lz * sn, Math.min(y + 1.3 + Math.sin(s.pitch) * d, y + 2.2), z - lx * sn + lz * cs)
          camera.lookAt(x, y + .95, z)
          return
        }
        g.visible = false
        g.scale.setScalar(.00001)
        camera.position.set(x, y + 1.36, z)
        camera.rotation.set(-s.pitch, input.yaw, 0, 'YXZ')
        return
      }
      if (snap || s.trainYaw !== null) input.yaw = yaw - Math.PI
      s.trainYaw = null
      if (state === 'drive' && input.chase) {
        const desired = yaw - Math.PI
        input.yaw += Math.atan2(Math.sin(desired - input.yaw), Math.cos(desired - input.yaw)) * alpha
      }
      input.yaw -= input.lookX * 0.0035 * input.sens
      s.pitch = Math.min(1.2, Math.max(input.first ? -1 : -0.35, s.pitch + input.lookY * 0.0035 * input.sens * input.ySign))
      input.pitch = s.pitch
      input.lookX = input.lookY = 0
      const mount = state === 'drive' ? input.vehicles.find(v => v.driver === id) : undefined
      const { x: tx, y: base, z: tz } = g.position,
        ty = base + (input.first && mount ? [1.25, 1.55, 1.6][mount.kind] ?? 1.5 : 1.8)
      const dx = Math.sin(input.yaw) * Math.cos(s.pitch),
        dy = Math.sin(s.pitch),
        dz = Math.cos(input.yaw) * Math.cos(s.pitch)
      let d = input.first ? 0.05 : state === 'drive' && !input.chase ? 4 : input.zoom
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
