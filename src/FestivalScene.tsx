'use client'

import { useFrame } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { danceFloor, raceGates, treasures, wallSpot } from './festival'
import { input } from './input'
import { Inst, label, type P, type V3 } from './Landmarks'
import { parking, vehicleKinds } from './vehicles'
import { archivePavilion, awards, CAPACITY, cityBuildings, garage, height, school, stage, viewingArea, type Records } from './world'

const cube = new THREE.BoxGeometry()
const tire = new THREE.TorusGeometry(1, 0.18, 8, 18)
const metal = new THREE.MeshStandardMaterial({ color: '#b6cad2', roughness: 0.42 })
const rubber = new THREE.MeshStandardMaterial({ color: '#141724' })
const glass = new THREE.MeshStandardMaterial({ color: '#41627f', metalness: 0.5, roughness: 0.22 })
const body = ['#d4454e', '#eac464', '#3b839a'].map(color => new THREE.MeshStandardMaterial({ color, metalness: 0.22 }))
const headlight = new THREE.MeshBasicMaterial({ color: '#fff0b7' })

// Five draw calls per vehicle kind, even for an entire class of riders.
// Driver IDs remain stable when the server's active rental list compacts.
function VehicleBatch({kind}: {kind:number}) {
  const chassis=useRef<THREE.InstancedMesh>(null!), top=useRef<THREE.InstancedMesh>(null!)
  const lamps=useRef<THREE.InstancedMesh>(null!), tires=useRef<THREE.InstancedMesh>(null!), hubs=useRef<THREE.InstancedMesh>(null!)
  const render=useRef(new Map<number,{x:number;z:number;yaw:number;lean:number;spin:number}>())
  const root=useMemo(()=>new THREE.Object3D(),[]), part=useMemo(()=>new THREE.Object3D(),[]), matrix=useMemo(()=>new THREE.Matrix4(),[])
  const car=kind===0, length=vehicleKinds[kind].length, limit=CAPACITY+3
  useFrame(({camera},dt)=>{
    let n=0,w=0,h=0
    const seen=new Set<number>()
    const put=(mesh:THREE.InstancedMesh,i:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,rx=0,ry=0)=>{
      part.position.set(x,y,z);part.scale.set(sx,sy,sz);part.rotation.set(rx,ry,0,'YXZ');part.updateMatrix()
      mesh.setMatrixAt(i,matrix.multiplyMatrices(root.matrix,part.matrix))
    }
    input.vehicles.forEach((v,index)=>{
      if(v.kind!==kind)return
      const key=v.driver||-(index+1);seen.add(key)
      if(!v.driver&&input.vehicles.some(other=>other.driver&&Math.hypot(v.x-other.x,v.z-other.z)<2.8))return
      if(Math.hypot(v.x-camera.position.x,v.z-camera.position.z)>=145)return
      let p=render.current.get(key)
      if(!p){p={x:v.x,z:v.z,yaw:v.yaw,lean:0,spin:0};render.current.set(key,p)}
      const a=Math.hypot(p.x-v.x,p.z-v.z)>5?1:1-Math.exp(-19*dt)
      p.x+=(v.x-p.x)*a;p.z+=(v.z-p.z)*a
      p.yaw+=Math.atan2(Math.sin(v.yaw-p.yaw),Math.cos(v.yaw-p.yaw))*a
      p.lean+=((kind?-v.steer*.29:0)-p.lean)*a;p.spin=(p.spin+v.speed*dt*2.5)%(Math.PI*2)
      root.position.set(p.x,height(p.x,p.z),p.z);root.rotation.set(0,p.yaw,p.lean,'YXZ');root.updateMatrix()
      put(chassis.current,n,0,car?.64:.65,0,car?2.05:kind===1?.56:.14,car?.55:.23,car?3.72:1.67)
      put(top.current,n,0,car?1.13:.9,-.22,car?1.72:.44,car?.64:.13,car?1.82:.6)
      put(lamps.current,n,0,car?.66:.89,length-.02,car?1.76:.27,car?.13:.21,car?.12:.14)
      if(!car)put(hubs.current,h++,0,1.02,.64,.69,.08,.12)
      for(const x of car?[-.91,.91]:[0])for(const z of [-length*.75,length*.75]){
        put(tires.current,w++,x,.39,z,.34,.34,.34,p.spin,Math.PI/2)
        put(hubs.current,h++,x,.39,z,car?.15:.05,.62,.065,p.spin)
      }
      n++
    })
    for(const key of render.current.keys())if(!seen.has(key))render.current.delete(key)
    for(const [mesh,count] of [[chassis.current,n],[top.current,n],[lamps.current,n],[tires.current,w],[hubs.current,h]] as const){mesh.count=count;mesh.instanceMatrix.needsUpdate=true}
  })
  return <>
    <instancedMesh ref={chassis} args={[cube,body[kind],limit]} count={0} frustumCulled={false}/>
    <instancedMesh ref={top} args={[cube,car?glass:rubber,limit]} count={0} frustumCulled={false}/>
    <instancedMesh ref={lamps} args={[cube,headlight,limit]} count={0} frustumCulled={false}/>
    <instancedMesh ref={tires} args={[tire,rubber,limit*4]} count={0} frustumCulled={false}/>
    <instancedMesh ref={hubs} args={[cube,metal,limit*4]} count={0} frustumCulled={false}/>
  </>
}
export function Vehicles() {return <>{vehicleKinds.map((_,kind)=><VehicleBatch key={kind} kind={kind}/>)}</>}

const props: P[] = []
const lit: P[] = []
const trim: P[] = []
function piece(items: P[], x: number, z: number, y: number, s: V3, c: string) {
  items.push({ p: [x, height(x, z) + y, z], s, c })
}
for (const b of cityBuildings) {
  if (b.x === school.x) {
    piece(props, b.x, b.z, 5.4, [b.w + 0.5, 0.48, b.d + 0.6], '#c3c2d4')
    piece(props, b.x, b.z - b.d / 2, 2.55, [b.w, 5.1, 0.4], b.c)
    for (const side of [-1, 1]) {
      piece(props, b.x + side * 9, b.z, 2.55, [0.4, 5.1, b.d], b.c)
      piece(props, b.x + side * 5.5, b.z + 6, 2.55, [7, 5.1, 0.4], b.c)
      for (const z of [32.5, 36.5]) {
        piece(props, b.x + side * 5.5, z, 0.55, [3.5, 0.2, 1.1], '#9b755b')
      }
      piece(lit, b.x + side * 5.5, b.z + 6.21, 2.7, [4.2, 1.45, 0.1], '#dbbb89')
    }
  } else {
    piece(props, b.x, b.z, b.h / 2 - 0.25, [b.w, b.h + 1, b.d], b.c)
    piece(trim, b.x, b.z, b.h + 0.25, [b.w + 0.7, 0.8, b.d + 0.6], '#aaa9b8')
    piece(props, b.x, b.z + 0.65, b.h + 1.65, [b.w * 0.65, 2.8, b.d * 0.65], b.c)
    for (let level = 0; level < Math.floor(b.h / 3); level++) {
      piece(trim, b.x, b.z, 1.05 + level * 3, [b.w + 0.34, 0.19, b.d + 0.34], '#777788')
      for (const side of [-1, 1]) {
        for (let n = -2; n <= 2; n++) {
          const color = (level * 7 + n * 5 + b.x) % 7 < 4 ? '#ffd391' : '#334b74'
          piece(lit, b.x + n * b.w / 5.4, b.z + side * (b.d / 2 + 0.02), 2.1 + level * 3, [1.04, 1.52, 0.11], color)
          piece(lit, b.x + side * (b.w / 2 + 0.02), b.z + n * b.d / 5.4, 2.1 + level * 3, [0.11, 1.52, 1.04], color)
        }
      }
    }
  }
}

piece(props, stage.x, stage.z, 0.09, [stage.width, 0.2, stage.depth], '#2d203c')
piece(props, stage.x, stage.z + 2.82, 3.65, [20, 7.3, 0.42], '#252439')
piece(props, stage.x - 7.4, stage.z + 0.4, 0.72, [0.88, 1.44, 0.6], '#866348')
piece(props, stage.x + 6.2, stage.z + 1, 0.58, [2.7, 1.15, 0.8], '#71594d')
piece(trim, stage.x, stage.z - 6, 0.035, [4, 0.09, 7], '#922c44')
for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
  piece(props, stage.x + side * 5.8, stage.z - 5 - i * 1.8, 0.38, [4.1, 0.24, 0.65], '#5c495b')
  piece(lit, stage.x + side * 8.6, stage.z + 2.36, 4.4, [2.2, 4.4, 0.17], '#3b618e')
}
for (const p of parking) {
  piece(trim, p.x, p.z, 0.035, [3.35, 0.08, 4.7], '#40485e')
  piece(lit, p.x + 1.55, p.z, 0.085, [0.08, 0.08, 4.7], '#c6daf0')
}
// Galaxy archive: a snowy, art-deco exhibition hall using only batched meshes.
const A = archivePavilion
piece(trim, A.x, A.z + 4.5, .05, [12,.13,9.4], '#33435b')
piece(trim, A.x, A.z - 1.2, .03, [6.6,.08,3], '#5b2c47')
for (const side of [-1,1]) {
  piece(props, A.x + side*A.halfWidth, A.z + 4.5, 2.7, [.48,5.4,9], '#233b55')
  piece(props, A.x + side*4.65, A.z + .15, 2.7, [2.2,5.4,.50], '#21334c')
  piece(trim, A.x + side*5.55, A.z - .18, 2.85, [.45,5.7,.45], '#d5af75')
  piece(trim, A.x + side*3.75, A.z - .18, 2.85, [.20,5.7,.32], '#d5af75')
  piece(lit, A.x + side*4.67, A.z - .12, 2.6, [1.46,2.85,.08], '#79b5c7')
  piece(lit, A.x + side*4.9, A.z + .52, 3.9, [.5,.5,.16], '#fff0bf')
  for (let k=1; k<=3; k++) {
    piece(lit, A.x + side*(A.halfWidth + .03), A.z + k*2.15, 2.65, [.08,2.2,1.35], '#7696b7')
    piece(trim, A.x + side*A.halfWidth, A.z + k*2.15, 1.4, [.54,.14,1.58], '#d6bc8e')
  }
}
piece(props, A.x, A.z + 8.8, 2.7, [11.6,5.4,.48], '#233b55')
piece(trim, A.x, A.z + 4.5, 5.5, [12.7,.45,10], '#182b46')
piece(trim, A.x, A.z + 4.5, 5.78, [12.5,.16,9.8], '#edf0f5')
piece(props, A.x, A.z + 4.3, 6.08, [8.3,.58,5.2], '#30476a')
piece(trim, A.x, A.z + 4.3, 6.43, [8.5,.15,5.35], '#edf0f5')
piece(props, A.x, A.z - .12, 4.98, [7.6,.9,.45], '#263852')
piece(lit, A.x, A.z - .42, 4.45, [7.8,.11,.16], '#ffe0a1')
piece(lit, A.x, A.z - .42, 5.53, [11.8,.12,.16], '#ffe0a1')
piece(lit, A.x, A.z + 4.5, 5.23, [9.5,.12,7.5], '#fff1bd')
for (const [i,color] of ['#6dbdf3','#82d5bc','#d5a0f2'].entries()) {
  const x=A.x+(i-1)*3.48
  piece(trim, x, A.z + 8.48, 2.50, [3.1,2.45,.14], '#111e36')
  piece(lit, x, A.z + 8.38, 2.50, [2.84,2.16,.08], color)
  piece(trim, x, A.z + 7.5, .05, [2.45,.10,1.8], color)
}
piece(props, wallSpot.x, wallSpot.z + 0.9, 1.3, [4.7, 2.6, 0.34], '#68485c')
piece(trim, school.x + 13, school.z - 1, 0.025, [9, 0.08, 12], '#5d7180')
for (const side of [-1, 1]) {
  piece(lit, school.x + 13 + side * 4.1, school.z - 1, 0.08, [0.08, 0.06, 11.3], '#d7e0e4')
  piece(lit, school.x + 13, school.z - 1 + side * 5.6, 0.08, [8.25, 0.06, 0.08], '#d7e0e4')
}
piece(lit, school.x + 13, school.z - 1, 0.08, [8.25, 0.06, 0.08], '#d7e0e4')
for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
  piece(lit, danceFloor.x + i * 1.3, danceFloor.z + j * 1.3, 0.09, [1.28, 0.16, 1.28],
    ['#527498', '#9b578c', '#6b82a6'][(i + j + 9) % 3])
}

const batch = new THREE.Object3D()
const colors = ['#ef737b', '#8be4d1', '#ffc858', '#96acff'].map(c => new THREE.Color(c))
const boardSpecs: { x:number; z:number; text:string; sub:string; w:number; h:number; raise?:number }[] = [
  { x: garage.x - 0.5, z: garage.z + 1, text: '차량 대여소', sub: 'CAR · MOTO · BIKE', w: 3.9, h: 1.45 },
  { x: A.x, z: A.z - .39, text: '은하수반 게임 아카이브', sub: 'GALAXY GAME ARCHIVE · E', w: 7.5, h: 1.03, raise: 4.99 },
  { x: A.x-3.48, z: A.z+8.30, text: '콤보 아레나', sub: 'COMBO ARENA', w: 2.7, h: 1.3, raise: 2.5 },
  { x: A.x, z: A.z+8.30, text: '드론 월드', sub: 'DRONE WORLD', w: 2.7, h: 1.3, raise: 2.5 },
  { x: A.x+3.48, z: A.z+8.30, text: '주술 대난투', sub: 'JUJUTSU SMASH', w: 2.7, h: 1.3, raise: 2.5 },
  { x: danceFloor.x, z: danceFloor.z - 5.8, text: '댄스 플로어', sub: 'GALAXY PARTY', w: 3.85, h: 1.45 },
  { x: wallSpot.x, z: wallSpot.z + 0.69, text: '메시지 월', sub: 'GALAXY CLASS', w: 4.4, h: 1.54 },
  { x: stage.x, z: stage.z + 3.1, text: 'ROCKEFELLER PLAZA', sub: 'GRAND CHRISTMAS AWARDS', w: 12, h: 2 },
]
const signGeo = new THREE.PlaneGeometry()
const jewelGeo = new THREE.OctahedronGeometry(0.23)
const ballGeo = new THREE.SphereGeometry(0.19, 8, 6)
const glow = new THREE.MeshBasicMaterial({ color: '#ffe4a1' })
const panelMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false })

export const FestivalScene = memo(function FestivalScene({ people }: { people: Records['people'] }) {
  const confetti = useRef<THREE.InstancedMesh>(null!)
  const throws = useRef<THREE.InstancedMesh>(null!)
  const loot = useRef<THREE.Group>(null!)
  const gates = useRef<THREE.Mesh>(null!)
  const winner = useRef<THREE.SpotLight>(null!)
  const lights = useRef<THREE.Group>(null!)
  const display = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 300
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return { ctx: canvas.getContext('2d')!, texture, key: '' }
  }, [])
  useEffect(() => () => { display.texture.dispose() }, [display])
  useFrame(({ clock, camera }) => {
    const f = input.festival
    const at = performance.now()
    const score = f?.event?.scores.find(s => s.id === input.self)
    const race = f?.event?.kind === 'race' && f.event.phase === 'running' && !f.event.pausedAt && score && !score.finish
    const gate = race ? score.checkpoint : input.practiceGate
    gates.current.visible = gate>=0 && gate<raceGates.length
    if (gates.current.visible) {
      const [x, z] = raceGates[gate]
      gates.current.position.set(x, height(x, z) + 1.25, z)
      gates.current.rotation.y = clock.elapsedTime
    }
    const dance = f?.event?.kind === 'dance' && f.event.phase === 'running' && !f.event.pausedAt
    lights.current.visible = !!dance && Math.hypot(camera.position.x - danceFloor.x, camera.position.z - danceFloor.z) < 45
    lights.current.rotation.y = clock.elapsedTime * 0.54
    loot.current.children.forEach((mesh, i) => {
      mesh.visible = f?.event?.kind === 'treasure' && f.event.phase === 'running' && !f.event.pausedAt && !!score && !score.found.includes(i)
      mesh.rotation.y = clock.elapsedTime * 1.8
    })
    const c = f?.ceremony
    const count = c?.ends && f ? Math.max(0, Math.ceil((c.ends - (c.pausedAt || f.now)) / 1000)) : 0
    const names = c?.winners.map(id => people.find(p => p.id === id)?.name ?? '').join(' · ')
    const line = c?.phase === 'winner' ? names || '발표된 수상자 없음' : c?.phase === 'finale' ? 'MERRY CHRISTMAS!'
      : c?.phase === 'countdown' ? String(count) : c?.phase === 'nominees' ? 'NOMINEES' : 'GALAXY CLASS'
    const title = c && c.phase !== 'idle' && c.phase !== 'finale' && c.phase !== 'ended' ? f?.categories[c.category]?.name ?? awards[c.category] : 'CHRISTMAS AWARDS'
    const key = title + line + Boolean(c?.pausedAt)
    if (key !== display.key) {
      const { ctx } = display
      display.key = key
      const g = ctx.createLinearGradient(0, 0, 800, 300)
      g.addColorStop(0, '#121630')
      g.addColorStop(1, '#642f53')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 800, 300)
      ctx.strokeStyle = '#c89662'
      ctx.lineWidth = 6
      ctx.strokeRect(13, 13, 774, 274)
      ctx.textAlign = 'center'
      ctx.fillStyle = '#ffc786'
      ctx.font = '600 32px system-ui'
      ctx.fillText(title, 400, 89, 710)
      ctx.font = 'bold 56px system-ui'
      ctx.fillStyle = '#fff4dd'
      ctx.fillText(line, 400, 193, 710)
      if (c?.pausedAt) {
        ctx.font = '600 24px system-ui'
        ctx.fillText('일시정지', 400, 249)
      }
      display.texture.needsUpdate = true
    }
    const delta = c?.effect && f ? Math.max(0, f.now + at - input.festivalAt - c.effect) / 1000 : Infinity
    confetti.current.count = delta < 7 && !c?.pausedAt ? 64 : 0
    for (let i = 0; i < confetti.current.count; i++) {
      const a = i * 2.399963, spread = Math.min(4.8, delta * 2.1)
      batch.position.set(stage.x + Math.sin(a) * spread, 2 + Math.max(0, 6 + i % 4 - (delta - 2) ** 2) + height(stage.x, stage.z),
        stage.z - 3 + Math.cos(a) * spread)
      batch.rotation.set(a + delta * 2, delta * 1.2, a)
      batch.scale.set(0.13, 0.05, 0.09)
      batch.updateMatrix()
      confetti.current.setMatrixAt(i, batch.matrix)
      confetti.current.setColorAt(i, colors[i % colors.length])
    }
    if (confetti.current.count) {
      confetti.current.instanceMatrix.needsUpdate = true
      confetti.current.instanceColor!.needsUpdate = true
    }
    const firstWinner = c?.winners[0]
    const recipient = firstWinner ? input.poses.get(firstWinner) : undefined
    winner.current.visible = !!(c?.phase === 'winner' && c.lighting && Math.hypot(camera.position.x - stage.x, camera.position.z - stage.z) < 55)
    const illuminated = recipient && Math.hypot(recipient.x - stage.x, recipient.z - stage.z) < 21 ? recipient : stage
    winner.current.target.position.set(illuminated.x, height(illuminated.x, illuminated.z), illuminated.z)
    winner.current.target.updateMatrixWorld()
    const effects = input.effects.filter(e => at - e.at < 330)
    throws.current.count = Math.min(effects.length, throws.current.instanceMatrix.count)
    effects.slice(0, throws.current.count).forEach((e, i) => {
      const t = (at - e.at) / 330
      batch.position.set(e.x + t * (e.toX - e.x), e.y + t * (e.toY - e.y) + 0.38 * Math.sin(t * Math.PI), e.z + t * (e.toZ - e.z))
      batch.rotation.set(0, 0, 0)
      batch.scale.setScalar(1)
      batch.updateMatrix()
      throws.current.setMatrixAt(i, batch.matrix)
    })
    if (effects.length) throws.current.instanceMatrix.needsUpdate = true
  })
  return <>
    <Inst items={props} distance={150}><boxGeometry /><meshStandardMaterial roughness={0.66} /></Inst>
    <Inst items={trim} distance={125}><boxGeometry /><meshStandardMaterial roughness={0.81} /></Inst>
    <Inst items={lit} distance={130}><boxGeometry /><meshBasicMaterial toneMapped={false} /></Inst>
    {boardSpecs.map(b => <mesh key={b.text} geometry={signGeo} scale={[b.w, b.h, 1]}
      position={[b.x, height(b.x, b.z) + (b.raise ?? (b.x === stage.x ? 7.15 : 1.72)), b.z]}>
      <meshBasicMaterial map={label({ ...b, color: '#b98a54' })} side={THREE.DoubleSide} />
    </mesh>)}
    {cityBuildings.filter(b => b.label).map(b => <mesh key={b.label} geometry={signGeo}
      position={[b.x, height(b.x, b.z) + (b.x === school.x ? 4.8 : b.h * 0.64), b.z + (b.x === school.x ? 6.22 : -b.d / 2 - 0.17)]}
      rotation-y={b.x === school.x ? 0 : Math.PI} scale={[b.w * 0.91, b.x === school.x ? 0.6 : 3.7, 1]}>
      <meshBasicMaterial map={label({ text: b.label, sub: '', color: '#e49b6d', w: 9, h: b.x === school.x ? 0.6 : 3.7 })} />
    </mesh>)}
    <mesh position={[stage.x, height(stage.x, stage.z) + 4.25, stage.z + 2.54]} rotation-y={Math.PI}
      geometry={signGeo} scale={[12, 4.1, 1]}>
      <meshBasicMaterial map={display.texture} toneMapped={false} />
    </mesh>
    <mesh position={[stage.x + 6.2, height(stage.x, stage.z) + 1.7, stage.z + 1]} material={glow}>
      <cylinderGeometry args={[0.46, 0.22, 0.76, 10]} />
    </mesh>
    <spotLight ref={winner} position={[stage.x, 10, stage.z - 6]} color="#ffe1a4" intensity={480} angle={0.32} penumbra={0.6} distance={38} visible={false} />
    <group ref={lights} position={[danceFloor.x, 3.8, danceFloor.z]} visible={false}>
      <pointLight color="#f15b9c" intensity={60} position-x={4} distance={18} />
      <pointLight color="#63c5ff" intensity={63} position-x={-4} distance={18} />
    </group>
    <group ref={loot}>
      {treasures.map(t => <mesh key={t.hint} position={[t.x, height(t.x, t.z) + 0.43, t.z]} geometry={jewelGeo} material={glow} visible={false} />)}
    </group>
    <mesh ref={gates} visible={false} material={glow}>
      <octahedronGeometry args={[0.56]} />
    </mesh>
    <instancedMesh ref={confetti} args={[cube, panelMaterial, 64]} frustumCulled={false} count={0} />
    <instancedMesh ref={throws} args={[ballGeo, panelMaterial, 15]} frustumCulled={false} count={0} />
  </>
})
