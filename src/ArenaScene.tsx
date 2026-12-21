'use client'
import { useFrame } from '@react-three/fiber'
import { useRef, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { arenaStore, type ArenaView } from './arena-client'
import { cameraFrame } from './Player'
import { input } from './input'
import { arenas, frost, frostTiles, heist, mayhem } from './arena'

const mat = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...extra })
const snow = mat('#eef4fb'), ice = mat('#9fd6f2', { roughness: .15, metalness: .1 }), wall = mat('#26324d'), red = mat('#d4363f'), blue = mat('#3571d4')
const gold = mat('#ffd24a', { metalness: .6, roughness: .25, emissive: '#7a5a00' }), dark = mat('#0b1020'), candy = mat('#e53950')
const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(1, 14, 10), cyl = new THREE.CylinderGeometry(1, 1, 1, 24)
type V = [number, number, number]
function B({ p, s, m, r = 0 }: { p: V; s: V; m: THREE.Material; r?: number }) { return <mesh geometry={box} material={m} position={p} scale={s} rotation-y={r} castShadow receiveShadow /> }

function Mayhem({ v }: { v?: ArenaView }) {
  return <>
    <mesh geometry={cyl} material={snow} position={[0, -.05, 0]} scale={[mayhem.r + 2, .1, mayhem.r + 2]} receiveShadow />
    {mayhem.pillars.map((c, i) => <mesh key={i} geometry={cyl} material={ice} position={[c.x, 2, c.z]} scale={[c.r, 4, c.r]} castShadow />)}
    <mesh rotation-x={-Math.PI / 2} position={[0, .06, 0]}>
      <ringGeometry args={[v?.radius ?? mayhem.r, mayhem.r + 2, 48]} /><meshBasicMaterial color="#e03040" transparent opacity={.45} side={THREE.DoubleSide} />
    </mesh>
    <mesh position={[0, 1.5, 0]}><cylinderGeometry args={[mayhem.r + 2, mayhem.r + 2, 3, 48, 1, true]} /><meshStandardMaterial color="#26324d" side={THREE.BackSide} /></mesh>
    {v?.items.map(i => <mesh key={i.id} geometry={ball} material={i.kind === 'giant' ? mat('#ffffff', { emissive: '#8fb4ff' }) : i.kind === 'ice' ? mat('#4aa8ff', { emissive: '#1a5acf' })
      : i.kind === 'boost' ? mat('#ffb02e', { emissive: '#aa6a00' }) : mat('#52e08a', { emissive: '#14804a' })} position={[i.x, 1, i.z]} scale={.45} />)}
    {v?.balls.map(b => <mesh key={b.id} geometry={ball} material={snow} position={[b.x, b.y, b.z]} scale={b.kind === 'giant' ? .4 : b.kind === 'ice' ? .22 : .16} />)}
  </>
}

function Frost({ v }: { v?: ArenaView }) {
  const w = frost.width, fallen = new Set(v?.fallen)
  const seg = (a: number, b: number, m: THREE.Material, key: string) => <B key={key} p={[0, -.2, (a + b) / 2]} s={[w * 2 + 2, .4, b - a]} m={m} />
  return <>
    {seg(-8, frost.ice[0], snow, 'a')}{seg(frost.ice[0], frost.ice[1], ice, 'b')}{seg(frost.ice[1], frost.gap[0], snow, 'c')}
    <B p={[(frost.bridge.x0 + frost.bridge.x1) / 2, -.2, (frost.gap[0] + frost.gap[1]) / 2]} s={[frost.bridge.x1 - frost.bridge.x0, .4, frost.gap[1] - frost.gap[0]]} m={ice} />
    {seg(frost.gap[1], frost.tiles[0], snow, 'd')}{seg(frost.tiles[1], frost.finish + 8, snow, 'e')}
    {[-w - 1, w + 1].map(x => <B key={x} p={[x, 1, frost.finish / 2]} s={[.6, 2, frost.finish + 14]} m={wall} />)}
    <B p={[0, .5, frost.wall]} s={[w * 2, 1, .6]} m={red} />
    {frost.spinners.map((s, i) => <group key={i} position={[0, .7, s.z]} rotation-y={-(v?.spinners[i] ?? 0)}>
      <B p={[0, 0, 0]} s={[s.arm * 2, 1.2, s.w * 2]} m={candy} /></group>)}
    {frost.platforms.map((pl, i) => <B key={i} p={[v?.platforms[i] ?? 0, -.15, pl.z]} s={[pl.w, .3, pl.d]} m={ice} />)}
    {frostTiles().map(t => !fallen.has(t.id) && <B key={t.id} p={[t.x, -.2, t.z]} s={[frost.tile - .15, .4, frost.tile - .15]} m={ice} />)}
    {frost.boulders.map((b, i) => <mesh key={i} geometry={ball} material={snow} position={[v?.boulders[i] ?? 0, b.r, b.z]} scale={b.r} castShadow />)}
    {[...frost.checkpoints, frost.finish].map((z, i) => <group key={z} position={[0, 0, z]}>
      <B p={[-w, 2, 0]} s={[.5, 4, .5]} m={i === frost.checkpoints.length ? gold : blue} /><B p={[w, 2, 0]} s={[.5, 4, .5]} m={i === frost.checkpoints.length ? gold : blue} />
      <B p={[0, 4, 0]} s={[w * 2, .5, .5]} m={i === frost.checkpoints.length ? gold : blue} /></group>)}
  </>
}

function Heist({ v }: { v?: ArenaView }) {
  return <>
    <B p={[0, -.1, 0]} s={[heist.halfX * 2 + 4, .2, heist.halfZ * 2 + 4]} m={snow} />
    {[-1, 1].map(s => <mesh key={s} geometry={cyl} material={s < 0 ? red : blue} position={[s * heist.baseX, .02, 0]} scale={[heist.baseR, .06, heist.baseR]} />)}
    {[-1, 1].map(s => <B key={'w' + s} p={[s * (heist.halfX + 1), 1, 0]} s={[.6, 2, heist.halfZ * 2 + 4]} m={wall} />)}
    {[-1, 1].map(s => <B key={'z' + s} p={[0, 1, s * (heist.halfZ + 1)]} s={[heist.halfX * 2 + 4, 2, .6]} m={wall} />)}
    {heist.pads.map((p, i) => <mesh key={i} geometry={cyl} material={mat('#ffb02e', { emissive: '#aa6a00' })} position={[p.x, .03, p.z]} scale={[1.6, .06, 1.6]} />)}
    {v?.gifts.filter(g => !g.holder).map(g => <B key={g.id} p={[g.x, .4 + (g.value === 10 ? .2 : 0), g.z]} s={g.value === 10 ? [1.1, 1.1, 1.1] : [.6, .6, .6]}
      m={g.value === 10 ? gold : g.value === 3 ? mat('#9b4fe0', { emissive: '#4a1a8a' }) : mat('#d4363f')} />)}
    {v?.traps.map(t => <mesh key={t.id} geometry={cyl} material={mat('#7fd6ff', { transparent: true, opacity: .7 })} position={[t.x, .04, t.z]} scale={[1.2, .08, 1.2]} />)}
  </>
}

export function ArenaScene() {
  const views = useSyncExternalStore(arenaStore.subscribe, arenaStore.get, arenaStore.get)
  const refs = useRef<Record<string, THREE.Group | null>>({})
  useFrame(({ camera }, dt) => {
    // Player spectating an arena match: overrides the follow camera after the player's own camera update (priority -2).
    if (input.spectating) { input.camera.mode = 'event'; input.camera.event = input.spectating; cameraFrame(camera, dt, 0) }
    else if (input.camera.mode === 'event' && !input.watching) input.camera.mode = 'free'
    for (const [k, g] of Object.entries(refs.current)) {
      const o = arenas[k as keyof typeof arenas]
      if (g) g.visible = Math.hypot(camera.position.x - o.x, camera.position.z - o.z) < 160
    }
  }, -0.5)
  const of = (kind: string) => views.find(v => v.kind === kind)
  return <>
    {(['mayhem', 'frost', 'heist'] as const).map(k => <group key={k} ref={g => { refs.current[k] = g }} position={[arenas[k].x, 0, arenas[k].z]}>
      {k === 'mayhem' ? <Mayhem v={of(k)} /> : k === 'frost' ? <Frost v={of(k)} /> : <Heist v={of(k)} />}
    </group>)}
    <mesh position={[0, -1, 0]} visible={false}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color={dark.color} /></mesh>
  </>
}
