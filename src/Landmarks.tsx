'use client'
import { useStaticRange } from './Instanced'
import { input } from './input'
import { coaches, occupiedSeat, seats, trainPhase } from './train'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  ornamentColors as ORN_COLS,
  rooms, awards, sweets, type Records, HALL, HALL_BOOTHS, HALL_INFO, HALL_STAGE, HALL_WALLS, INTERACTIONS, LETTER_DESKS, ORNAMENTS, RAIL_LEN, SIGNS, STATION, TRAIN,
  height, railAt, tables, trainPose, updateTrain, TRAIN_STOP, type SignDef,
} from './world'

export type V3 = [number, number, number]
export type P = { p: V3; ry?: number; rx?: number; rz?: number; s?: V3 | number; c?: string }

/** One InstancedMesh from a list of placements; geometry/material come in as children. */
export function Inst({ items, children, cast = false, distance }: { distance?: number; items: P[]; children: React.ReactNode; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color()
    o.rotation.order = 'YXZ'
    items.forEach((it, i) => {
      o.position.set(...it.p)
      o.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0)
      if (Array.isArray(it.s)) o.scale.set(...it.s)
      else o.scale.setScalar(it.s ?? 1)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
      if (it.c) ref.current.setColorAt(i, c.set(it.c))
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [items])
  useStaticRange(ref, items, distance)
  return <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow={cast} receiveShadow>{children}</instancedMesh>
}
const box = <boxGeometry />
const Std = ({ c, r = 0.85, m = 0, e, ei = 1 }: { c?: string; r?: number; m?: number; e?: string; ei?: number }) => (
  <meshStandardMaterial color={c} roughness={r} metalness={m} emissive={e} emissiveIntensity={e ? ei : 0} />
)
/** Plain static box mesh. */
export const B = ({ p, s, c, e, ei = 1, cast = false, ry = 0, rx = 0, rz = 0, r = 0.85, m = 0 }: { p: V3; s: V3; c: string; e?: string; ei?: number; cast?: boolean; ry?: number; rx?: number; rz?: number; r?: number; m?: number }) => (
  <mesh position={p} rotation={[rx, ry, rz]} scale={s} castShadow={cast} receiveShadow>{box}<Std c={c} e={e} ei={ei} r={r} m={m} /></mesh>
)

// ---------- signs (canvas text, no font downloads) ----------
const texCache = new Map<string, THREE.CanvasTexture>()
export function label(d: Pick<SignDef, 'text' | 'sub' | 'color' | 'w' | 'h'>) {
  const key = JSON.stringify([d.text,d.sub,d.color,d.w,d.h])
  const hit = texCache.get(key)
  if (hit) return hit
  const W = 512, H = Math.round((512 * d.h) / d.w), cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  g.fillStyle = '#33231a'; g.fillRect(0, 0, W, H)
  g.fillStyle = d.color; g.fillRect(0, 0, W, H * 0.1)
  g.strokeStyle = '#c9a24a'; g.lineWidth = 5; g.strokeRect(8, 8, W - 16, H - 16)
  const font = (px: number, w = 700) => `${w} ${px}px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif`
  const fit = (s: string, px: number, w: number) => { g.font = font(px); while (g.measureText(s).width > W * 0.88 && px > 12) g.font = font((px -= 2), w); return px }
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillStyle = '#f6ead2'; fit(d.text, H * (d.sub ? 0.34 : 0.42), 700); g.fillText(d.text, W / 2, H * (d.sub ? 0.4 : 0.55))
  if (d.sub) { g.fillStyle = '#e0c58a'; fit(d.sub, H * 0.2, 500); g.fillText(d.sub, W / 2, H * 0.75) }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  texCache.set(key, t)
  return t
}
/** Board whose local +z is its front. `post` = freestanding on two posts at terrain height; otherwise `y` is the board centre. */
export function Sign({ s, post = false, y = 0, both = false }: { s: Omit<SignDef, 'id'> & { id?: string }; post?: boolean; y?: number; both?: boolean }) {
  const tex = useMemo(() => label(s), [s])
  const y0 = post ? height(s.x, s.z) : 0, up = post ? 1.1 + s.h / 2 : 0
  return (
    <group position={[s.x, post ? y0 : y, s.z]} rotation-y={s.yaw}>
      {post && [-1, 1].map((k) => (
        <mesh key={k} position={[k * (s.w / 2 - 0.3), (1.1 + s.h) / 2, -0.02]} castShadow><boxGeometry args={[0.16, 1.1 + s.h, 0.16]} /><Std c="#4a3326" /></mesh>
      ))}
      <mesh position-y={up} castShadow><boxGeometry args={[s.w, s.h, 0.14]} /><Std c="#4a3326" /></mesh>
      {(both ? [0, Math.PI] : [0]).map((r) => (
        <group key={r} position-y={up} rotation-y={r}>
          <mesh position-z={0.075}><planeGeometry args={[s.w - 0.1, s.h - 0.1]} /><meshBasicMaterial map={tex} color="#dcdcdc" toneMapped={false} /></mesh>
        </group>
      ))}
    </group>
  )
}

// ---------- rails ----------
function Rails() {
  const { ballast, sleepers, rails } = useMemo(() => {
    const o = { x: 0, z: 0, yaw: 0 }, v: number[] = [], idx: number[] = []
    const n = Math.round(RAIL_LEN / 1.5)
    for (let i = 0; i <= n; i++) {
      railAt((i / n) * RAIL_LEN, o)
      const nx = Math.cos(o.yaw), nz = -Math.sin(o.yaw)
      for (const s of [-1, 1]) v.push(o.x + nx * s * 1.7, 0.06, o.z + nz * s * 1.7)
      if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals()
    const sl: P[] = [], rl: P[] = []
    for (let s = 0; s < RAIL_LEN; s += 1.1) { railAt(s, o); sl.push({ p: [o.x, 0.14, o.z], ry: o.yaw, s: [2.4, 0.12, 0.34], c: '#4a3a30' }) }
    for (let s = 0; s < RAIL_LEN; s += 1.0) for (const k of [-0.72, 0.72]) {
      railAt(s + 0.5, o)
      rl.push({ p: [o.x + Math.cos(o.yaw) * k, 0.25, o.z - Math.sin(o.yaw) * k], ry: o.yaw, s: [0.1, 0.12, 1.08], c: '#8d96a8' })
    }
    return { ballast: g, sleepers: sl, rails: rl }
  }, [])
  return (
    <>
      <mesh geometry={ballast} receiveShadow><meshStandardMaterial color="#8d93a3" roughness={1} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} /></mesh>
      <Inst items={sleepers}>{box}<Std /></Inst>
      <Inst items={rails}>{box}<Std m={0.7} r={0.4} /></Inst>
    </>
  )
}

// ---------- the moving train ----------
const WHEEL = <cylinderGeometry args={[1, 1, 1, 16]} />
function Wheel({ p, r, w = 0.22, c = '#8b1e1e' }: { p: V3; r: number; w?: number; c?: string }) {
  return <mesh position={p} rotation-z={Math.PI / 2} scale={[r, w, r]} castShadow>{WHEEL}<Std c={c} r={0.5} m={0.3} /></mesh>
}
const LIGHT_COLS = ['#ffb347', '#ff5a4a', '#7be08f', '#ffe08a', '#6fa8ff']
const GLOW_FRAG = `void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(1.,.82,.5, pow(max(0.,1.-d*2.),2.) * .7); }`
function Locomotive() {
  const mat = useRef<THREE.ShaderMaterial>(null!)
  const puff = useMemo(() => ({ pos: new Float32Array(16 * 3).map((_, i) => (i % 3 === 1 ? 4.2 : i % 3 === 2 ? 3 : 0)), seed: new Float32Array(16).map((_, i) => i / 16) }), [])
  useFrame(({ clock }) => (mat.current.uniforms.uTime.value = clock.elapsedTime))
  const lights = useMemo<P[]>(() => Array.from({ length: 8 }, (_, i) => ({ p: [Math.sin(i * 0.9) * 0.0 + (i % 2 ? 1.05 : -1.05), 3.78, -3.5 + i * 0.35], s: 0.1, c: LIGHT_COLS[i % 5] })), [])
  return (
    <group>
      <B p={[0, 0.95, 0]} s={[2.2, 0.35, 7.2]} c="#17171b" cast />
      <mesh position={[0, 1.95, 0.8]} rotation-x={Math.PI / 2} castShadow><cylinderGeometry args={[0.95, 0.95, 4.4, 20]} /><Std c="#1d3a2e" r={0.5} m={0.3} /></mesh>
      {[-0.9, 0.8, 2.5].map((z) => <mesh key={z} position={[0, 1.95, z]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.98, 0.98, 0.12, 20]} /><Std c="#c9a24a" m={0.7} r={0.35} /></mesh>)}
      <mesh position={[0, 1.95, 3.3]} rotation-x={Math.PI / 2} castShadow><cylinderGeometry args={[0.97, 0.97, 0.6, 20]} /><Std c="#17171a" r={0.6} /></mesh>
      <mesh position={[0, 3.55, 3.0]} castShadow><cylinderGeometry args={[0.34, 0.22, 1.1, 12]} /><Std c="#141416" /></mesh>
      <mesh position={[0, 3.0, 1.3]} castShadow><sphereGeometry args={[0.42, 14, 10]} /><Std c="#c9a24a" m={0.7} r={0.35} /></mesh>
      <B p={[0, 2.3, -2.4]} s={[2.3, 2.7, 2.2]} c="#7b2d26" cast />
      <B p={[0, 3.78, -2.4]} s={[2.7, 0.2, 2.9]} c="#f1f5ff" cast />
      <B p={[0, 2.6, -2.4]} s={[2.36, 0.8, 1.0]} c="#2a1a12" e="#ffcf7a" ei={1.4} />
      {[1.12, -1.12].flatMap((x) => [-0.9, 0.7, 2.2].map((z) => <Wheel key={`${x}${z}`} p={[x, 0.75, z]} r={0.75} />))}
      {[1.12, -1.12].map((x) => <Wheel key={x} p={[x, 0.4, 3.2]} r={0.4} c="#17171b" />)}
      <mesh position={[0, 1.95, 3.66]} rotation-x={Math.PI / 2}><torusGeometry args={[0.6, 0.14, 8, 20]} /><Std c="#2f7d4a" /></mesh>
      <mesh position={[0, 3.05, 3.55]}><sphereGeometry args={[0.24, 12, 8]} /><meshBasicMaterial color="#fff2c0" toneMapped={false} /></mesh>
      <Inst items={lights}><sphereGeometry args={[1, 8, 6]} /><meshBasicMaterial toneMapped={false} /></Inst>
      {/* headlight + cab lamp glow, chimney smoke (drifts backwards in train space) */}
      <points frustumCulled={false}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array([0, 3.05, 3.7, 0, 3.4, -2.4]), 3]} /></bufferGeometry>
        <shaderMaterial vertexShader="void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = 520./-mv.z; }" fragmentShader={GLOW_FRAG} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>
      <points frustumCulled={false}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[puff.pos, 3]} /><bufferAttribute attach="attributes-aSeed" args={[puff.seed, 1]} /></bufferGeometry>
        <shaderMaterial ref={mat} transparent depthWrite={false} uniforms={{ uTime: { value: 0 } }}
          vertexShader={`uniform float uTime; attribute float aSeed; varying float vA;
            void main(){ float t = fract(uTime*0.35 + aSeed); vec3 p = position; p.y += t*5.; p.z -= t*t*9.; p.x += sin(aSeed*40.+t*3.)*0.4;
              vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; gl_PointSize = (40. + t*150.) / -mv.z * 16.; vA = (1.-t) * smoothstep(0.,.1,t) * .8; }`}
          fragmentShader={`varying float vA; void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(.82,.84,.9, vA*(1.-smoothstep(.1,.5,d))); }`} />
      </points>
    </group>
  )
}
const CAR_COLORS = ['#216044', '#842b3f', '#224363']
function Car({ i }: { i: number }) {
  const doors = useRef<THREE.Group>(null!)
  const lamps = useRef<THREE.InstancedMesh>(null!)
  const { shell, glass, lights, places, available, occupied } = useMemo(() => {
    const exterior = CAR_COLORS[i], fabric = ['#ad3343', '#185b4a', '#287584'][i]
    const gold = '#dbad56', wood = '#5b3527'
    const shell: P[] = [
      { p: [0, .85, 0], s: [2.8, .3, 6.1], c: '#17171b' },
      { p: [0, 1.04, 0], s: [2.96, .08, 6.2], c: wood },
      { p: [0, 1.09, 0], s: [1, .02, 6.2], c: '#9f243b' },
      { p: [0, 3.84, 0], s: [3.12, .18, 6.24], c: '#f1f5ff' },
      { p: [0, 3.7, 0], s: [2.92, .1, 6.16], c: '#edd5ac' },
    ]
    const glass: P[] = [], lights: P[] = []
    const places = seats.filter(s => s.car === i + 1)
    for (const side of [-1, 1]) {
      const x = side * 1.44
      shell.push(
        { p: [side * .46, 1.105, 0], s: [.045, .01, 6.16], c: gold },
        { p: [x, 3.5, 0], s: [.12, .5, 6.16], c: exterior },
        { p: [x, 3.46, 0], s: [.14, .065, 6.16], c: gold },
      )
      for (let k = -6; k <= 6; k++) lights.push({
        p: [side * 1.34, 3.22 - (k % 2 === 0 ? 0 : .1), k * .48], s: .055, c: LIGHT_COLS[(k + 6 + i) % 5],
      })
      for (const z of side === -1 ? [-1.81, 1.81] : [0]) {
        const len = z ? 2.54 : 6.16, sill = i === 2 ? 1.37 : 1.79
        shell.push(
          { p: [x, (1.08 + sill) / 2, z], s: [.12, sill - 1.08, len], c: exterior },
          { p: [x, sill, z], s: [.17, .065, len], c: gold },
        )
        glass.push({ p: [x, (sill + 3.25) / 2, z], s: [.02, 3.25 - sill, len] })
      }
      for (const z of [-3.02, -.54, .54, 3.02])
        shell.push({ p: [x, 2.28, z], s: [.145, 2.4, .09], c: wood })
      if (i === 1) for (const z of [-1.75, 1.75]) shell.push(
        { p: [side * 1.25, 1.87, z], s: [.34, .065, .52], c: gold },
        { p: [side * 1.25, 1.49, z], s: [.07, .74, .07], c: wood },
      )
      const end = side * 3.03
      const gangway = (i > 0 && side === 1) || (i < 2 && side === -1)
      for (const x of [-1.02, 1.02])
        shell.push({ p: [x, 2.365, end], s: [.86, 2.57, .14], c: exterior })
      shell.push({ p: [0, 3.4, end], s: [1.2, .5, .14], c: wood })
      if (gangway) {
        for (const y of [1.04, 3.22])
          shell.push({ p: [0, y, side * 3.3], s: [1.24, .08, .74], c: '#473836' })
        for (const x of [-.61, .61])
          shell.push({ p: [x, 2.14, side * 3.3], s: [.06, 2.18, .74], c: '#463c41' })
      } else {
        shell.push({ p: [0, 1.46, end], s: [1.18, .76, .14], c: exterior })
        glass.push({ p: [0, 2.49, end], s: [1.18, 1.3, .03] })
      }
    }
    for (const { x, z } of places) shell.push(
      { p: [x, 1.29, z], s: [.68, .42, .5], c: wood },
      { p: [x, 1.51, z], s: [.78, .12, .56], c: fabric },
      { p: [x, 1.86, z - .28], s: [.78, .74, .1], c: fabric },
      { p: [x, 2.16, z - .28], s: [.8, .14, .12], c: '#f7e7ba' },
    )
    for (const z of [-2, 0, 2]) lights.push({ p: [0, 3.6, z], s: [.26, .08, .26], c: '#ffe6a6' })
    return { shell, glass, lights, places, available: new THREE.Color('#67ef9e'), occupied: new THREE.Color('#ff7357') }
  }, [i])
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4()
    places.forEach(({ x, z }, index) => {
      lamps.current.setMatrixAt(index, matrix.makeTranslation(x * .64, 2.28, z - .28))
      lamps.current.setColorAt(index, available)
    })
    lamps.current.instanceMatrix.needsUpdate = true
    lamps.current.computeBoundingSphere()
  }, [places, available])
  const frame = useRef(-1)
  useFrame((_, dt) => {
    const now = input.festival ? input.festival.now + performance.now() - input.festivalAt : 0
    const phase = trainPhase(now)
    const open = input.train === TRAIN_STOP && (phase === 'DOORS_OPEN' || phase === 'BOARDING')
    doors.current.position.z = THREE.MathUtils.damp(doors.current.position.z, open ? 1.12 : 0, 15, dt)
    if (frame.current === input.trainTime) return
    frame.current = input.trainTime
    places.forEach((_, index) => lamps.current.setColorAt(index, available))
    for (const p of input.poses.values()) if (p.state === 'ride') {
      const seat = occupiedSeat(p, input.train)
      if (seat && seat.car === i + 1) lamps.current.setColorAt(seat.id - places[0].id, occupied)
    }
    lamps.current.instanceColor!.needsUpdate = true
  })
  return (
    <group>
      <Inst items={shell} cast>{box}<Std e="#c67733" ei={.065} /></Inst>
      <Inst items={glass}>{box}<meshStandardMaterial color="#aad8ff" transparent opacity={.11} depthWrite={false} /></Inst>
      <Inst items={lights}><sphereGeometry args={[1, 8, 6]} /><meshBasicMaterial toneMapped={false} /></Inst>
      <instancedMesh ref={lamps} args={[undefined, undefined, places.length]}>
        <sphereGeometry args={[.05, 8, 6]} /><meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <group ref={doors}>
        <B p={[-1.53, 2.16, 0]} s={[.055, 2.16, 1.08]} c={CAR_COLORS[i]} />
        <B p={[-1.57, 2.07, -.36]} s={[.05, .47, .065]} c="#edc169" />
      </group>
      {[-1.9, 1.9].map(z => <mesh key={z} position={[0, .5, z]} rotation-z={Math.PI / 2} scale={[.45, 2.5, .45]}>{WHEEL}<Std c="#2a2a30" r={.5} m={.3} /></mesh>)}
      {[-1, 1].map(side => <Sign key={side} y={3.4} s={{ x: 0, z: side * 2.94, yaw: side === 1 ? Math.PI : 0,
        text: (i + 1) + '호차 · ' + coaches[i], sub: '다음 역   익스프레스 역', w: 1.7, h: .48, color: CAR_COLORS[i] }} />)}
      <Sign y={3.5} s={{ x: -1.53, z: 0, yaw: -Math.PI / 2, text: (i + 1) + '   CHRISTMAS EXPRESS', w: 2.55, h: .45, color: CAR_COLORS[i] }} />
    </group>
  )
}
function Train() {
  const units = useRef<THREE.Group[]>([])
  useFrame(() => {
    const t = input.train
    const towardStop = ((TRAIN_STOP - t) + RAIL_LEN) % RAIL_LEN
    updateTrain(t + Math.min(towardStop, Math.max(0, Math.min(.18,(performance.now()-input.trainTime)/1000))*TRAIN.speed))
    for (let i = 0; i < units.current.length; i++) {
      const g = units.current[i], p = trainPose[i]
      g.position.set(p.x, 0.2, p.z); g.rotation.y = p.yaw
    }
  }, -3)
  return (
    <>
      {TRAIN.units.map((_, i) => (
        <group key={i} ref={(e) => { if (e) units.current[i] = e }} position={[0, -50, 0]}>{i === 0 ? <Locomotive /> : <Car i={i - 1} />}</group>
      ))}
    </>
  )
}

// ---------- station ----------
function Station() {
  const { x, z } = STATION
  const f = Math.PI / 6, t = Math.tan(f), wall = 4.2, run = 3.5 + 0.8, L = run / Math.cos(f), ridge = wall + 3.5 * t + 0.2
  return (
    <group>
      <B p={[x, 0.08, -48.2]} s={[36, 0.16, 3.6]} c="#bfc6d8" />
      <B p={[x, 0.17, -50.0]} s={[36, 0.02, 0.18]} c="#e6d9a8" />
      {[-1, 1].map((k) => (
        <group key={k}>
          <B p={[x + k * 8.75, 0.45, z]} s={[10.7, 0.9, 7.2]} c="#7d7f88" cast />
          <B p={[x + k * 8.75, 2.55, z]} s={[10.5, 3.3, 7]} c="#9b4a38" cast />
          {[-2.2, 2.2].flatMap((dx) => [-3.55, 3.55].map((dz) => <B key={`${dx}${dz}`} p={[x + k * 8.75 + dx, 2.4, z + dz]} s={[1.3, 1.5, 0.1]} c="#2a1a12" e="#ffcf7a" ei={1.5} />))}
        </group>
      ))}
      <B p={[x, 3.7, z]} s={[7.2, 1.0, 7]} c="#8a4434" cast />
      {[-1, 1].map((k) => {
        const cz = z + k * run / 2, cy = ridge - (run / 2) * t
        return (
          <group key={k}>
            <B p={[x, cy, cz]} s={[29.6, 0.3, L]} c="#4b3a33" cast rx={k * f} />
            <B p={[x, cy + Math.cos(f) * 0.29, cz + k * Math.sin(f) * 0.29]} s={[29.4, 0.28, L - 0.2]} c="#f3f6ff" cast rx={k * f} r={1} />
          </group>
        )
      })}
      <B p={[x, ridge + 0.25, z]} s={[29.8, 0.5, 0.8]} c="#f3f6ff" />
      <B p={[x + 9, 6.2, z]} s={[0.9, 2.0, 0.9]} c="#7b7d86" cast />
      <Sign s={{ text: 'CHRISTMAS EXPRESS', sub: '크리스마스 익스프레스 역', x, z: z - 3.56, yaw: Math.PI, w: 6.4, h: 0.9, color: '#8b1e1e' }} y={3.7} />
      <Sign s={{ text: 'CHRISTMAS EXPRESS', sub: '크리스마스 익스프레스 역', x, z: z + 3.56, yaw: 0, w: 6.4, h: 0.9, color: '#8b1e1e' }} y={3.7} />
    </group>
  )
}

// ---------- awards hall (local frame: x = u, z = v) ----------
const star = (() => {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.45 : 1; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r) }
  return new THREE.ShapeGeometry(s)
})()
function Hall({records}:{records:Records}) {
  const { hw, hd } = HALL, WT = 0.3, wall = 5, a = (28 * Math.PI) / 180, tn = Math.tan(a)
  const ridge = wall + (hw + WT) * tn + 0.2, run = hw + WT + 0.8, L = run / Math.cos(a)
  const gable = useMemo(() => {
    const s = new THREE.Shape(); s.moveTo(-hw - WT, wall); s.lineTo(hw + WT, wall); s.lineTo(0, wall + (hw + WT) * tn); s.closePath()
    return new THREE.ShapeGeometry(s)
  }, [hw, tn])
  const windows = useMemo<P[]>(() => [-10, -5, 0, 5, 10].flatMap((v) => [-1, 1].map((s) => ({ p: [s * (hw + WT + 0.04), 2.6, v] as V3, s: [0.1, 1.6, 1.3] as V3 }))), [hw])
  const frames = useMemo<P[]>(() => windows.map((w) => ({ p: w.p, s: [0.08, 1.9, 1.6] })), [windows])
  const fronts = useMemo<P[]>(() => [-8.2, 8.2].map((u) => ({ p: [u, 2.6, hd + WT + 0.04], s: [1.4, 1.7, 0.1] })), [hd])
  const posts = useMemo<P[]>(() => [[-4.5, hd], [4.5, hd], [6.5, -hd]].map(([u, v]) => ({ p: [u, 2.1, v], s: [0.55, 4.2, 0.85] })), [hd])
  const wreaths = useMemo<P[]>(() => [-6.6, 6.6].map((u) => ({ p: [u, 3.0, hd + WT + 0.15], s: 1 })), [hd])
  const balls = useMemo<P[]>(() => [10, 0, -9].map((v) => ({ p: [0, 6.3, v], s: 0.45 })), [])
  return (
    <group position={[HALL.x, 0, HALL.z]} rotation-y={HALL.yaw}>
      <B p={[0, 0.04, 0]} s={[2 * hw - 0.6, 0.08, 2 * hd - 0.6]} c="#7c5a3a" r={0.9} />
      <B p={[0, 0.09, 1]} s={[4.4, 0.04, 2 * hd - 6]} c="#7d1f2b" r={1} />
      {HALL_WALLS.map(([u0, u1, v0, v1], i) => (
        <group key={i} position={[(u0 + u1) / 2, 0, (v0 + v1) / 2]}>
          <B p={[0, 0.5, 0]} s={[u1 - u0 + 0.12, 1, v1 - v0 + 0.12]} c="#8c8d96" cast />
          <B p={[0, 3, 0]} s={[u1 - u0, 4, v1 - v0]} c="#e8dccb" cast />
          <B p={[0, 4.85, 0]} s={[u1 - u0 + 0.16, 0.3, v1 - v0 + 0.16]} c="#3f2a1d" />
        </group>
      ))}
      <B p={[0, 4.45, hd]} s={[9, 1.1, 0.6]} c="#e8dccb" cast />
      <B p={[9.1, 4.45, -hd]} s={[5.2, 1.1, 0.6]} c="#e8dccb" cast />
      <B p={[0, 3.95, hd + 0.05]} s={[9.6, 0.4, 0.8]} c="#3f2a1d" />
      <Inst items={posts}>{box}<Std c="#3f2a1d" /></Inst>
      <Inst items={frames}>{box}<Std c="#3f2a1d" /></Inst>
      <Inst items={windows}>{box}<Std c="#2a1a12" e="#ffcf7a" ei={1.6} /></Inst>
      <Inst items={fronts}>{box}<Std c="#2a1a12" e="#ffcf7a" ei={1.6} /></Inst>
      <Inst items={wreaths}><torusGeometry args={[0.55, 0.17, 8, 20]} /><Std c="#2f7d4a" /></Inst>
      {[hd + WT + 0.01, -hd - WT - 0.01].map((v, i) => <mesh key={v} geometry={gable} position-z={v} rotation-y={i ? Math.PI : 0} castShadow><Std c="#e8dccb" /></mesh>)}
      {/* roof: dark boards + snow, ridge along v */}
      {[-1, 1].map((k) => {
        const cx = k * run / 2, cy = ridge - (run / 2) * tn, nx = Math.sin(a) * k, ny = Math.cos(a)
        return (
          <group key={k}>
            <B p={[cx, cy, 0]} s={[L, 0.3, 2 * hd + 1.4]} c="#4b3a33" cast rz={-k * a} />
            <B p={[cx + nx * 0.29, cy + ny * 0.29, 0]} s={[L - 0.2, 0.28, 2 * hd + 1.3]} c="#f3f6ff" cast rz={-k * a} r={1} />
          </group>
        )
      })}
      <B p={[0, ridge + 0.25, 0]} s={[0.8, 0.5, 2 * hd + 1.4]} c="#f3f6ff" />
      <mesh geometry={star} position={[0, 8.3, hd + WT + 0.1]} scale={1.7}><meshBasicMaterial color="#ffd86b" toneMapped={false} /></mesh>
      {[-1, 1].map((k) => (
        <group key={k} position={[k * 11.8, 0, hd - 0.7]}>
          <mesh position-y={6}><cylinderGeometry args={[0.07, 0.09, 12, 6]} /><Std c="#d8c8a0" /></mesh>
          <mesh position={[k * -0.7, 10.6, 0]}><planeGeometry args={[1.3, 2.6]} /><meshBasicMaterial color="#6f86ff" side={THREE.DoubleSide} toneMapped={false} /></mesh>
        </group>
      ))}
      <B p={[12.95, 4.5, 0]} s={[1.2, 9, 1.2]} c="#7b7d86" cast />
      <B p={[12.95, 9.1, 0]} s={[1.5, 0.3, 1.5]} c="#f3f6ff" />
      <Sign s={{ text: '은하수반 어워즈 홀', sub: 'GALAXY AWARDS', x: 0, z: hd + WT + 0.1, yaw: 0, w: 8.4, h: 1.0, color: '#4b5bd6' }} y={4.45} />
      {/* interior */}
      <B p={[(HALL_STAGE.u0 + HALL_STAGE.u1) / 2, 0.5, (HALL_STAGE.v0 + HALL_STAGE.v1) / 2]} s={[HALL_STAGE.u1 - HALL_STAGE.u0, 1, HALL_STAGE.v1 - HALL_STAGE.v0]} c="#6b4a2e" cast />
      <B p={[-3, 2.8, -hd + 0.45]} s={[11, 4.2, 0.2]} c="#7d1f2b" />
      <B p={[-3, 1.55, -11.6]} s={[0.9, 1.1, 0.7]} c="#4a3326" />
      <Sign s={{ text: '은하수반 어워즈', sub: awards.map((_,i)=>records.people.find(p=>p.id===records.ranks.find(v=>v.category===i)?.candidate)?.name||'집계 중').join(' · '), x: -3, z: -hd + 0.6, yaw: 0, w: 8, h: 1.0, color: '#4b5bd6' }} y={4.1} />
      {HALL_BOOTHS.map((b) => (
        <group key={b.id}>
          <B p={[b.u, 0.55, b.v]} s={[1.2, 1.1, 1.8]} c="#5a3d28" cast />
          <B p={[b.u, 1.13, b.v]} s={[1.3, 0.08, 1.9]} c="#c9a24a" m={0.5} r={0.4} />
          <B p={[b.u - b.side * 0.1, 1.4, b.v]} s={[0.4, 0.45, 0.5]} c="#7d1f2b" />
          <Sign s={{ text: awards[(Number(b.id.slice(-2))-1)%3], sub: 'Vote', x: b.side * (hw - 0.3 - 0.08), z: b.v, yaw: b.side < 0 ? Math.PI / 2 : -Math.PI / 2, w: 1.9, h: 0.6, color: '#4b5bd6' }} y={2.5} />
        </group>
      ))}
      <mesh position={[HALL_INFO.u, 0.55, HALL_INFO.v]}><cylinderGeometry args={[1.4, 1.5, 1.1, 24]} /><Std c="#5a3d28" /></mesh>
      <mesh position={[HALL_INFO.u, 1.12, HALL_INFO.v]}><cylinderGeometry args={[1.5, 1.5, 0.08, 24]} /><Std c="#c9a24a" m={0.5} r={0.4} /></mesh>
      <mesh position={[HALL_INFO.u, 2.1, HALL_INFO.v]}><cylinderGeometry args={[0.07, 0.07, 2, 6]} /><Std c="#4a3326" /></mesh>
      <Sign s={{ text: '투표 안내', sub: 'Vote here', x: HALL_INFO.u, z: HALL_INFO.v, yaw: 0, w: 2.8, h: 0.8, color: '#4b5bd6' }} y={3.0} both />
      <Inst items={balls}><sphereGeometry args={[1, 12, 10]} /><meshBasicMaterial color="#ffe3a0" toneMapped={false} /></Inst>
      <pointLight position={[0, 7, 0]} color="#ffcf8a" intensity={520} distance={36} decay={2} />
    </group>
  )
}

// ---------- tree slots, desks, cafe tables, stall signs, markers ----------
function Ornaments() {
  const items = useMemo<P[]>(() => ORNAMENTS.map((o, i) => ({ p: [o.x, o.y, o.z], s: 0.36, c: ORN_COLS[i % 5] })), [])
  const caps = useMemo<P[]>(() => ORNAMENTS.map((o) => ({ p: [o.x, o.y + 0.38, o.z], s: [0.08, 0.14, 0.08] })), [])
  return (
    <>
      <Inst items={items}><sphereGeometry args={[1, 16, 12]} /><Std m={0.6} r={0.25} /></Inst>
      <Inst items={caps}><cylinderGeometry args={[1, 1, 1, 8]} /><Std c="#c9a24a" m={0.8} r={0.3} /></Inst>
    </>
  )
}
function Desks() {
  const { post, top, candle } = useMemo(() => {
    const post: P[] = [], top: P[] = [], candle: P[] = []
    for (const d of LETTER_DESKS) {
      const y = height(d.x, d.z)
      post.push({ p: [d.x, y + 0.5, d.z], s: [0.3, 1, 0.3], c: '#4a3326' })
      top.push({ p: [d.x, y + 1.08, d.z], ry: d.yaw, rx: 0.35, s: [1.0, 0.08, 0.75], c: '#7a5a3c' })
      candle.push({ p: [d.x - Math.cos(d.yaw) * 0.38, y + 1.3, d.z + Math.sin(d.yaw) * 0.38], s: 0.07, c: '#ffd98a' })
    }
    return { post, top, candle }
  }, [])
  return (
    <>
      <Inst items={post} cast>{box}<Std /></Inst>
      <Inst items={top} cast>{box}<Std /></Inst>
      <Inst items={candle}><sphereGeometry args={[1, 8, 6]} /><meshBasicMaterial toneMapped={false} /></Inst>
    </>
  )
}
function Cafe() {
  const { tops, legs, stools } = useMemo(() => {
    const tops: P[] = [], legs: P[] = [], stools: P[] = []
    for (const t of tables) {
      const y = height(t.x, t.z)
      tops.push({ p: [t.x, y + 1.0, t.z], s: [0.6, 0.06, 0.6], c: '#c9b48e' })
      legs.push({ p: [t.x, y + 0.5, t.z], s: [0.08, 1, 0.08], c: '#3f2a1d' })
      for (let k = 0; k < 3; k++) { const a = k * 2.094 + t.x; stools.push({ p: [t.x + Math.sin(a) * 1.0, y + 0.3, t.z + Math.cos(a) * 1.0], s: [0.22, 0.6, 0.22], c: '#7a4a2a' }) }
    }
    return { tops, legs, stools }
  }, [])
  return (
    <>
      <Inst items={tops} cast><cylinderGeometry args={[1, 1, 1, 14]} /><Std /></Inst>
      <Inst items={legs}><cylinderGeometry args={[1, 1, 1, 6]} /><Std /></Inst>
      <Inst items={stools}><cylinderGeometry args={[1, 1, 1, 8]} /><Std /></Inst>
    </>
  )
}
const MARK = { ChristmasTreeInteraction: '#ffd98a', LetterWritingInteraction: '#ffb347', AwardsHallInteraction: '#9fb4ff', TrainStationInteraction: '#7be08f' }
function Markers() {
  const items = useMemo<P[]>(() => Object.entries(INTERACTIONS).flatMap(([k, list]) => list.map((i) => ({ p: [i.x, height(i.x, i.z) + 0.12, i.z] as V3, rx: -Math.PI / 2, s: k === 'ChristmasTreeInteraction' ? 2.4 : 1, c: MARK[k as keyof typeof MARK] }))), [])
  return <Inst items={items}><ringGeometry args={[0.8, 1, 32]} /><meshBasicMaterial transparent opacity={0.55} toneMapped={false} depthWrite={false} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} /></Inst>
}

export function Landmarks({records,open,found}:{records:Records;found:number[];open:(id:number)=>void}) {
  return (
    <>
      <Rails />
      <Station />
      <Hall records={records} />
      <Train />
      <Ornaments />
      <Exhibits found={found} records={records} open={open}/>
      {records.letters.map(l=>{
        const o=ORNAMENTS[l.id-1]
        return <mesh key={l.id} position={[o.x,o.y,o.z]} onClick={e=>{e.stopPropagation(); open(l.id)}}>
          <sphereGeometry args={[.52,16,12]}/><meshStandardMaterial color={ORN_COLS[l.color]} emissive={ORN_COLS[l.color]} emissiveIntensity={1.6}/>
        </mesh>
      })}
      <Desks />
      <Cafe />
      <Markers />
      {SIGNS.map((s) => <Sign key={s.id} s={s} post />)}
    </>
  )
}

function Exhibits({records,open,found}:{records:Records;found:number[];open:(id:number)=>void}) {
  return <>
    {rooms.map((room,i)=><group key={room.name} position={[room.x,0,room.z]}>
      <B p={[0,2,-4]} s={[10,4,.32]} c={room.color}/>
      <B p={[0,4.04,0]} s={[10,.16,8]} c="#592d21"/>
      <B p={[0,4.65,-4]} s={[6,1.4,.3]} c={room.color}/>
      <B p={[0,.02,0]} s={[9.9,.08,8]} c="#8a5542"/>
      <B p={[0,.07,1.5]} s={[3.1,.03,5]} c={room.color}/>
      {[-1,1].map(side=><B key={side} p={[side*1.4,.09,1.5]} s={[.08,.01,5]} c="#ffcb67"/>)}
      <B p={[0,.6,-2]} s={[6,1.2,1.4]} c="#784534"/>
      <B p={[0,1.24,-2]} s={[6.3,.12,1.6]} c="#e1b272"/>
      {[-1,1].map(a=><group key={a}>
        <B p={[5*a,2,0]} s={[.32,4,8]} c={room.color}/>
        <B p={[3.4*a,2,4]} s={[3.52,4,.32]} c={room.color}/>
        <B p={[3.4*a,2.1,4.17]} s={[2,1.7,.08]} c="#ffda89" e="#ffac47" ei={2}/>
        <B p={[3.4*a,2.1,4.24]} s={[.11,1.8,.1]} c="#422415"/>
        <B p={[3.4*a,2.1,4.24]} s={[2,.11,.1]} c="#422415"/>
        <B p={[2.7*a,5.1,0]} s={[6,.42,9.2]} rz={-.37*a} c="#f4f7ff" cast/>
      </group>)}
      <B p={[0,4.7,4]} s={[4,1.5,.3]} c={room.color}/>
      <Sign s={{...room,x:0,z:4.22,text:room.name,w:4,h:1.1,yaw:0}} y={4.7}/>
      <pointLight position={[0,3,0]} intensity={22} distance={8} color="#ffcd89"/>
      {i===0?[-2,0,2].map(x=><group key={x}>
        <B p={[x,1.78,-2]} s={[1,1,1]} c={x?'#b72a34':'#187857'}/>
        <B p={[x,1.79,-2]} s={[.17,1.04,1.04]} c="#ffbc43"/>
        <B p={[x,1.79,-2]} s={[1.04,1.04,.17]} c="#ffbc43"/>
      </group>):(i===1?records.memories:records.letters).slice(-5).map((v,j)=>
        <group key={v.id} onClick={()=>open(i===1?0:v.id)}>
          <Sign s={{x:(j-2)*1.8,z:-1.9,yaw:0,w:1.65,h:1.2,color:room.color,text:'title' in v?v.title:'✉',sub:records.people.find(p=>p.id===v.id)?.name}} y={1.95}/>
        </group>)}
    </group>)}
    {sweets.map(([x,z],i)=><mesh key={x+','+z} visible={!found.includes(i)} position={[x,height(x,z)+1,z]}>
      <octahedronGeometry args={[.48]}/><meshStandardMaterial emissive="#ff387c" emissiveIntensity={2} color="#ffce80"/>
    </mesh>)}
    <group position={[40,16,-138]}>
      <B p={[0,-.11,0]} s={[7,.32,6]} c="#876958"/>
      {[-3,-2,-1,0,1,2,3].map(x=><group key={x}>
        <B p={[x,.5,-2.9]} s={[.12,1,.12]} c="#663e2b"/>
        <B p={[x,1.1,-2.9]} s={[.2,.2,.2]} c="#ffde85" e="#ffde85" ei={3}/>
      </group>)}
      <B p={[0,.9,-2.9]} s={[6.3,.13,.13]} c="#663e2b"/>
    </group>
  </>
}
