'use client'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { input } from './input'
import * as THREE from 'three'
import { B, Inst, Sign, type P } from './Landmarks'
import { arcade, bridge, bryant, bryantCafe, bryantFence, bryantGates, bryantStalls, bryantTrees, cafe, cafeTables, park, parkLamps, parkTrees, pond, portals, SEATS, secrets, skateCheckpoints, skateStart, SKATE_RADIUS, wallsOf } from './park'
import { height } from './world'

const cone = <coneGeometry args={[1, 1, 9]} />, trunkGeo = <cylinderGeometry args={[.5, .6, 1, 7]} />
const matS = (c: string, e?: string) => <meshStandardMaterial color={c} roughness={.8} emissive={e} emissiveIntensity={e ? 1 : 0} />

function CentralPark() {
  const y = (x: number, z: number) => height(x, z)
  const trees = useMemo<P[][]>(() => [
    parkTrees.map(t => ({ p: [t.x, y(t.x, t.z) + 3.2 * t.s, t.z], s: [2.4 * t.s, 6.4 * t.s, 2.4 * t.s] })),
    parkTrees.map(t => ({ p: [t.x, y(t.x, t.z) + .7 * t.s, t.z], s: [.5 * t.s, 1.4 * t.s, .5 * t.s] })),
  ], [])
  const path = useMemo(() => Array.from({ length: 28 }, (_, i) => {
    const a = i / 28 * Math.PI * 2
    return { p: [pond.x + Math.sin(a) * 9, .04, pond.z + Math.cos(a) * 9] as [number, number, number], ry: a, s: [3.2, .06, 2.4] as [number, number, number] }
  }), [])
  return <group>
    <Inst items={trees[0]} cast><>{cone}{matS('#1f5a3c')}</></Inst>
    <Inst items={trees[1]}><>{trunkGeo}{matS('#4a3326')}</></Inst>
    <Inst items={path}><boxGeometry />{matS('#c9b99a')}</Inst>
    <mesh position={[pond.x, y(pond.x, pond.z) + .06, pond.z]} rotation-x={-Math.PI / 2}><circleGeometry args={[pond.r, 32]} /><meshStandardMaterial color="#9fd6f2" roughness={.1} metalness={.2} /></mesh>
    <mesh position={[pond.x, y(pond.x, pond.z) + .02, pond.z]} rotation-x={-Math.PI / 2}><ringGeometry args={[pond.r, pond.r + .7, 32]} /><meshStandardMaterial color="#eef4fb" /></mesh>
    <group position={[bridge.x, 0, bridge.z]}>
      <mesh position={[0, y(bridge.x, bridge.z) + .5, 0]} rotation-x={-Math.PI / 2}><planeGeometry args={[5, 2]} /><meshStandardMaterial color="#6a4b34" /></mesh>
      {[-1, 1].map(s => <B key={s} p={[0, y(bridge.x, bridge.z) + 1.1, s * 1]} s={[5, .12, .12]} c="#4a3326" />)}
      <mesh position={[0, y(bridge.x, bridge.z) + .02, 0]} rotation-x={-Math.PI / 2}><planeGeometry args={[5.6, 2.8]} /><meshStandardMaterial color="#7fb7d8" roughness={.15} /></mesh>
    </group>
    {SEATS.filter(s => s.kind === 'bench').map(s => <group key={s.id} position={[s.x, y(s.x, s.z), s.z]} rotation-y={s.yaw}>
      <B p={[0, .45, 0]} s={[2, .12, .6]} c="#6a4b34" cast /><B p={[0, .85, -.28]} s={[2, .5, .08]} c="#6a4b34" cast />
      {[-.9, .9].map(x => <B key={x} p={[x, .22, 0]} s={[.1, .45, .5]} c="#26324d" />)}
    </group>)}
    {parkLamps.map((l, i) => <group key={i} position={[l.x, y(l.x, l.z), l.z]}>
      <B p={[0, 2, 0]} s={[.14, 4, .14]} c="#1b2236" /><B p={[0, 4.1, 0]} s={[.5, .5, .5]} c="#fff0b7" e="#ffd270" ei={2.2} /></group>)}
    {secrets.map((s, i) => <mesh key={i} position={[s.x, y(s.x, s.z) + .5, s.z]}><octahedronGeometry args={[.28]} /><meshStandardMaterial color="#ffd24a" emissive="#ffb000" emissiveIntensity={1.6} /></mesh>)}
    <Sign s={{ text: '센트럴 파크', sub: 'Central Park', x: park.x + 6, z: park.z - 13, yaw: Math.PI, w: 4.2, h: 1.4, color: '#2f7d4a' }} post />
  </group>
}

function Cafe() {
  const { hw, hd } = cafe
  const wall = '#e6d3b0'
  return <group>
    <mesh position={[cafe.x, .03, cafe.z]} rotation-x={-Math.PI / 2}><planeGeometry args={[hw * 2, hd * 2]} /><meshStandardMaterial color="#8a5a3a" /></mesh>
    {wallsOf('cafe').map((w, i) => <B key={i} p={[w[0], 1.7, w[1]]} s={[w[2] * 2, 3.4, w[3] * 2]} c={wall} e="#7a5a30" ei={.5} cast />)}
    <B p={[cafe.x, 3.5, cafe.z]} s={[hw * 2 + .8, .3, hd * 2 + .8]} c="#f4f8ff" cast />
    <B p={[cafe.x, 4.2, cafe.z]} s={[hw * 2 - 2, .6, hd * 2 - 2]} c="#eef4fb" />
    {/* windows (emissive panels on the outside of the south/north walls) */}
    {[-4.5, 0, 4.5].flatMap(dx => [-1, 1].map(s => <B key={dx + ':' + s} p={[cafe.x + dx, 1.9, cafe.z + s * (hd + .3)]} s={[2.4, 1.4, .05]} c="#ffe2a8" e="#ffb85a" ei={1.2} />))}
    <B p={[cafe.x - hw + 1.1, 1.18, cafe.z]} s={[1.2, .1, 6.4]} c="#3a2a22" />
    <B p={[cafe.x - hw + 1.1, .55, cafe.z]} s={[1.2, 1.1, 6.4]} c="#7a2c33" />
    {[-2.5, 0, 2.5].map(dz => <B key={dz} p={[cafe.x - hw + 1.1, 1.45, cafe.z + dz]} s={[.35, .45, .35]} c="#f4e9d0" />)}
    {cafeTables.map((t, i) => <group key={i} position={[t.x, 0, t.z]}>
      <B p={[0, .95, 0]} s={[1.3, .1, 1.3]} c="#c9a24a" cast /><B p={[0, .5, 0]} s={[.2, .9, .2]} c="#4a3326" />
      <B p={[0, 1.08, 0]} s={[.2, .16, .2]} c="#f4f8ff" /></group>)}
    {SEATS.filter(s => s.kind === 'cafe').map(s => <group key={s.id} position={[s.x, 0, s.z]} rotation-y={s.yaw}>
      <B p={[0, .5, 0]} s={[.6, .08, .6]} c="#7a2c33" cast /><B p={[0, .9, -.28]} s={[.6, .7, .07]} c="#7a2c33" cast />
      {[[-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]].map(([x, z], k) => <B key={k} p={[x, .24, z]} s={[.06, .48, .06]} c="#3a2a22" />)}
    </group>)}
    {Array.from({ length: 12 }, (_, i) => <B key={i} p={[cafe.x - hw + 1 + i * 1.3, 3.0, cafe.z + hd - .6]} s={[.16, .16, .16]} c="#fff0b7" e="#ffd270" ei={2.4} />)}
    <Sign s={{ text: '크리스마스 카페', sub: 'Christmas Café', x: cafe.x + hw + .4, z: cafe.z - 3.2, yaw: Math.PI / 2, w: 3.6, h: 1.2, color: '#7a2c33' }} y={3.0} />
  </group>
}

function Arcade() {
  const { hw, hd } = arcade
  return <group>
    <mesh position={[arcade.x, .03, arcade.z]} rotation-x={-Math.PI / 2}><planeGeometry args={[hw * 2, hd * 2]} /><meshStandardMaterial color="#1b2236" /></mesh>
    {wallsOf('arcade').map((w, i) => <B key={i} p={[w[0], 1.7, w[1]]} s={[w[2] * 2, 3.4, w[3] * 2]} c="#3a4a78" e="#1a2a60" ei={.6} cast />)}
    <B p={[arcade.x, 3.5, arcade.z]} s={[hw * 2 + .8, .3, hd * 2 + .8]} c="#f4f8ff" cast />
    <B p={[arcade.x, 3.2, arcade.z + hd + .1]} s={[hw * 2, .12, .12]} c="#e03a55" e="#ff3a60" ei={2.2} />
    {portals.map((p, i) => <group key={p.id} position={[p.x, 0, p.z]}>
      <B p={[0, 1.5, 0]} s={[1.5, 3, .2]} c={p.arena ? '#1d3b7a' : '#4a2b6a'} e={p.arena ? '#2f6bff' : '#a54aff'} ei={.9} />
      <mesh position={[0, 1.3, .12]}><planeGeometry args={[1.1, 2.1]} /><meshBasicMaterial color={p.arena ? '#7fb0ff' : '#d3a0ff'} /></mesh>
      <mesh position={[0, .03, 1]} rotation-x={-Math.PI / 2}><circleGeometry args={[.9, 20]} /><meshBasicMaterial color={p.arena ? '#3571d4' : '#9b4fe0'} transparent opacity={.6} /></mesh>
      <Sign s={{ text: p.label, sub: p.arena ? '신규 아레나' : '페스티벌 이벤트', x: 0, z: .14, yaw: 0, w: 1.9, h: .7, color: '#e03a55' }} y={3.3 + (i % 2) * 0} />
    </group>)}
    <Sign s={{ text: '윈터 아케이드', sub: 'Winter Arcade · 미니게임 8종', x: arcade.x, z: arcade.z + hd + .2, yaw: 0, w: 5, h: 1.2, color: '#e03a55' }} y={4.4} />
  </group>
}

export function ParkScene() {
  return <><CentralPark /><Cafe /><Arcade /><BryantRink /><SkateTrails /></>
}

// ---------------- Bryant Park Winter Village ----------------
const snowGreen = '#1f5a3c'
function BryantRink() {
  const hw = bryant.w / 2, hd = bryant.d / 2
  const trees = useMemo<P[]>(() => bryantTrees.flatMap(t => [
    { p: [t.x, height(t.x, t.z) + 2.2, t.z] as [number, number, number], s: [2.2, 4.4, 2.2] as [number, number, number] },
  ]), [])
  const lights = useMemo<P[]>(() => {
    const out: P[] = []
    const edge = (x0: number, z0: number, x1: number, z1: number, n: number) => { for (let i = 0; i <= n; i++) out.push({ p: [x0 + (x1 - x0) * i / n, 3.3 - Math.sin(Math.PI * i / n) * .35, z0 + (z1 - z0) * i / n], s: .13 }) }
    edge(bryant.x - hw, bryant.z - hd, bryant.x + hw, bryant.z - hd, 18); edge(bryant.x + hw, bryant.z - hd, bryant.x + hw, bryant.z + hd, 14)
    edge(bryant.x + hw, bryant.z + hd, bryant.x - hw, bryant.z + hd, 18); edge(bryant.x - hw, bryant.z + hd, bryant.x - hw, bryant.z - hd, 14)
    return out
  }, [])
  const y = height(bryant.x, bryant.z)
  return <group>
    {/* Ice: cheap fake sheen (low roughness + faint emissive + lighter markings), no real-time reflection. */}
    <mesh position={[bryant.x, y + .075, bryant.z]} rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[bryant.w, bryant.d]} /><meshStandardMaterial color="#c7e6ff" roughness={.06} metalness={.35} emissive="#16324d" emissiveIntensity={.3} /></mesh>
    <mesh position={[bryant.x, y + .083, bryant.z]} rotation-x={-Math.PI / 2}><ringGeometry args={[3.4, 3.6, 40]} /><meshBasicMaterial color="#eaf6ff" transparent opacity={.55} /></mesh>
    <mesh position={[bryant.x, y + .082, bryant.z]} rotation-x={-Math.PI / 2}><planeGeometry args={[bryant.w - 1.2, bryant.d - 1.2]} /><meshBasicMaterial color="#ffffff" transparent opacity={.07} /></mesh>
    {bryantFence.map((f, i) => <group key={i}>
      <B p={[f[0], y + .6, f[1]]} s={[f[2] * 2, 1.2, f[3] * 2]} c="#f2f6fb" cast />
      <B p={[f[0], y + 1.25, f[1]]} s={[f[2] * 2 + .05, .12, f[3] * 2 + .05]} c="#b8433f" />
    </group>)}
    {bryantGates.map(g => <group key={g.side} position={[g.x, y, g.z]} rotation-y={g.side === 'west' ? Math.PI / 2 : 0}>
      {[-bryant.gate, bryant.gate].map(x => <B key={x} p={[x, 1.6, 0]} s={[.25, 3.2, .25]} c="#b8433f" />)}
      <B p={[0, 3.2, 0]} s={[bryant.gate * 2 + .5, .25, .25]} c="#b8433f" e="#ffd270" ei={.8} />
    </group>)}
    <Inst items={lights}><sphereGeometry args={[1, 6, 5]} /><meshStandardMaterial color="#fff0b7" emissive="#ffd270" emissiveIntensity={2.4} /></Inst>
    <Inst items={trees} cast><coneGeometry args={[1, 1, 8]} /><meshStandardMaterial color={snowGreen} roughness={.8} /></Inst>
    {/* Start/finish line and checkpoint rings of Skate Dash. */}
    <mesh position={[skateStart.x, y + .09, skateStart.z]} rotation-x={-Math.PI / 2}><planeGeometry args={[.8, 5]} /><meshBasicMaterial color="#ffd24a" /></mesh>
    {skateCheckpoints.map((c, i) => <mesh key={i} position={[c.x, y + .1, c.z]} rotation-x={-Math.PI / 2}><ringGeometry args={[SKATE_RADIUS - .35, SKATE_RADIUS, 28]} /><meshBasicMaterial color="#52e08a" transparent opacity={.5} /></mesh>)}
    {/* Market stalls and the café booth. */}
    {bryantStalls.map((s, i) => <group key={i} position={[s.x, y, s.z]}>
      <B p={[0, 1.1, 0]} s={[2.2, 2.2, 2.8]} c="#7a2c33" cast /><B p={[-.2, 2.45, 0]} s={[2.9, .22, 3.3]} c={i % 2 ? '#e6e9ee' : '#d4363f'} cast />
      <B p={[-1.12, 1.4, 0]} s={[.06, .9, 2]} c="#ffe2a8" e="#ffb85a" ei={1.2} />
    </group>)}
    <group position={[bryantCafe.x, y, bryantCafe.z]}>
      <B p={[0, 1.4, 0]} s={[3.2, 2.8, 4]} c="#e6d3b0" e="#7a5a30" ei={.5} cast /><B p={[0, 2.95, 0]} s={[3.6, .25, 4.4]} c="#f4f8ff" cast />
      <B p={[1.62, 1.5, 0]} s={[.05, 1, 2.4]} c="#ffe2a8" e="#ffb85a" ei={1.3} />
    </group>
    <Sign s={{ text: '브라이언트 파크', sub: 'Winter Village · 스케이트 레이스', x: bryant.x + 7.5, z: bryant.z - hd - 1.2, yaw: Math.PI, w: 4.4, h: 1.4, color: '#2f7d4a' }} post />
    <Sign s={{ text: '카페 · 핫초코', sub: 'Bryant Park Café', x: bryantCafe.x + 1.7, z: bryantCafe.z, yaw: Math.PI / 2, w: 3, h: 1, color: '#7a2c33' }} y={3.3} />
    {SEATS.filter(s => s.spot === '브라이언트 파크 벤치').map(s => <group key={s.id} position={[s.x, y, s.z]} rotation-y={s.yaw}>
      <B p={[0, .45, 0]} s={[2, .12, .6]} c="#6a4b34" cast /><B p={[0, .85, -.28]} s={[2, .5, .08]} c="#6a4b34" cast />
      {[-.9, .9].map(x => <B key={x} p={[x, .22, 0]} s={[.1, .45, .5]} c="#26324d" />)}
    </group>)}
  </group>
}

// Skate marks: thin pale strokes where skaters have been, fading and recycled (fixed budget of instances).
const MAX_MARKS = 320
function SkateTrails() {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const marks = useRef<{ x: number; z: number; yaw: number; at: number }[]>([])
  const last = useRef(new Map<number, { x: number; z: number }>())
  const o = useMemo(() => new THREE.Object3D(), [])
  useFrame(() => {
    const m = mesh.current
    if (!m) return
    const now = performance.now()
    for (const p of input.poses.values()) {
      if (p.state !== 'skate') continue
      const l = last.current.get(p.id)
      if (!l || Math.hypot(p.x - l.x, p.z - l.z) > .7) {
        if (l) marks.current.push({ x: p.x, z: p.z, yaw: Math.atan2(p.x - l.x, p.z - l.z), at: now })
        last.current.set(p.id, { x: p.x, z: p.z })
      }
    }
    if (marks.current.length > MAX_MARKS) marks.current.splice(0, marks.current.length - MAX_MARKS)
    marks.current.forEach((k, i) => {
      const age = Math.min(1, (now - k.at) / 14000)
      o.position.set(k.x, .095, k.z); o.rotation.set(-Math.PI / 2, 0, -k.yaw + Math.PI / 2 * 0)
      o.rotation.order = 'YXZ'; o.rotation.set(-Math.PI / 2, k.yaw, 0)
      o.scale.set(.09 * (1 - age), .8, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix)
    })
    m.count = marks.current.length
    m.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={mesh} args={[undefined, undefined, MAX_MARKS]} frustumCulled={false}>
    <planeGeometry args={[1, 1]} /><meshBasicMaterial color="#8fb6dc" transparent opacity={.55} depthWrite={false} />
  </instancedMesh>
}
