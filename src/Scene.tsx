'use client'
import { Stars, MeshReflectorMaterial, useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Instanced } from './Instanced'
import { NewYork } from './NewYork'
import { Landmarks } from './Landmarks'
import { Snow, particleSeed } from './Snow'
import { FestivalScene, Vehicles } from './FestivalScene'
import { DeveloperBoard } from './DeveloperBoard'
import { RaceTrack } from './RaceTrack'
import { PlazaFireworks } from './PlazaFireworks'
import { type Records, district, rink, FIRE, LAKE, festoon, PLAZA, ROADS, W, WORLD_R, halos, height, lakeR, smoke, treeBulbs, TREE_S } from './world'

const CAST = new Set(['cottage', 'stall', 'tree-star', 'streetlamp', 'snowman'])
const flat = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }

function Terrain() {
  const geo = useMemo(() => {
    const S = WORLD_R * 2 + 40
    const g = new THREE.PlaneGeometry(S, S+98, 230, 280).rotateX(-Math.PI / 2).translate(0,0,49)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)))
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial color="#dfe6f3" roughness={1} />
    </mesh>
  )
}

/** Ribbon following the terrain along a road polyline. */
function RoadMesh({ pts, w, paving, color, raise = 0.07 }: {
  pts: [number, number][]; w: number; paving?: THREE.Texture; color?: string; raise?: number
}) {
  const geo = useMemo(() => {
    const v: number[] = [], idx: number[] = []
    pts.forEach(([x, z], i) => {
      const [ax, az] = pts[Math.max(0, i - 1)], [bx, bz] = pts[Math.min(pts.length - 1, i + 1)]
      const l = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / l, nz = -(bx - ax) / l
      for (const s of [-1, 1]) {
        const px = x + nx * s * w / 2, pz = z + nz * s * w / 2
        v.push(px, height(px, pz) + raise, pz)
      }
      if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    const uv=[]
    for(let i=0;i<v.length;i+=3)uv.push(v[i]/7,-v[i+2]/7)
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }, [pts, w, raise])
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial color={color ?? (paving?'#dbdef3':'#b4bdd0')} map={paving} roughness={.74} side={THREE.DoubleSide} {...flat} />
    </mesh>
  )
}

const bikeLane = ROADS.west.pts.map(([x, z], i, pts): [number, number] => {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz)
  return [x + dz / length * 2.95, z - dx / length * 2.95]
})

function Lake({low}:{low:boolean}) {
  const [mirror,setMirror]=useState(false)
  useFrame(({camera})=>{
    const near=!low&&Math.hypot(camera.position.x-LAKE.x,camera.position.z-LAKE.z)<(mirror?46:40)
    if(near!==mirror)setMirror(near)
  })
  const geo = useMemo(() => {
    const g = new THREE.CircleGeometry(1, 64)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = -p.getY(i), r = lakeR(Math.atan2(x, z))
      p.setXYZ(i, x * r, -z * r, 0)
    }
    return g
  }, [])
  return (
    <mesh geometry={geo} rotation-x={-Math.PI/2} position={[LAKE.x, 0.08, LAKE.z]}>
      {mirror?<MeshReflectorMaterial resolution={256} color="#add9f8" roughness={.3} metalness={.22} mirror={.42} mixStrength={.65} {...flat}/>:
        <meshStandardMaterial color="#a8cde3" roughness={0.15} metalness={0.25} {...flat} />}
    </mesh>
  )
}

function Rink({low}:{low:boolean}){
  const [mirror,setMirror]=useState(false)
  useFrame(({camera})=>{
    const near=!low && Math.hypot(camera.position.x-rink.x,camera.position.z-rink.z)<(mirror?60:54)
    if(near!==mirror)setMirror(near)
  })
  return <mesh position={[rink.x,.075,rink.z]} rotation-x={-Math.PI/2} receiveShadow>
    <planeGeometry args={[rink.w,rink.d]}/>
    {mirror?<MeshReflectorMaterial resolution={256} color="#9cc6eb" roughness={.27} metalness={.18} mirror={.58} mixStrength={.92}/>:
      <meshStandardMaterial color="#aedbf9" roughness={.24} metalness={.15}/>}
  </mesh>
}

// Render roads only from the enlarged plaza edge; their logical routes remain
// unchanged, so the square has one uninterrupted stone surface.
function outsidePlaza(pts: [number,number][]): [number,number][] {
  const start=pts.findIndex(([x,z])=>Math.hypot(x,z)>=PLAZA-.65)
  if(start<=0)return pts
  const [ax,az]=pts[start-1],[bx,bz]=pts[start]
  let lo=0,hi=1
  for(let i=0;i<14;i++){
    const m=(lo+hi)/2
    if(Math.hypot(ax+(bx-ax)*m,az+(bz-az)*m)<PLAZA-.65)lo=m
    else hi=m
  }
  return [[ax+(bx-ax)*hi,az+(bz-az)*hi],...pts.slice(start)]
}
const plazaRoadMeshes = Object.entries(ROADS).map(([key,r])=>({key,r,pts:outsidePlaza(r.pts)}))
const plazaBikeLane = outsidePlaza(bikeLane)

function Ground({low}:{low:boolean}) {
  const stone=useTexture('/granite.webp')
  const paving=useMemo(()=>{
    const texture=stone.clone()
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping
    texture.anisotropy=low?2:8
    return texture
  },[stone,low])
  useLayoutEffect(()=>()=>paving.dispose(),[paving])
  const square=useMemo(()=>{
    const texture = paving.clone()
    texture.repeat.set(20,16)
    return texture
  },[paving])
  useLayoutEffect(()=>()=>square.dispose(),[square])
  const plaza=useMemo(()=>{
    const g=new THREE.CircleGeometry(PLAZA,96)
    const uv=g.attributes.uv,p=g.attributes.position
    for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/7,p.getY(i)/7)
    return g
  },[])
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={0.04} geometry={plaza} receiveShadow>
        <meshStandardMaterial color="#e3e4f7" map={paving} roughness={.54} {...flat} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.05}>
        <ringGeometry args={[PLAZA - 2.5, PLAZA, 96]} />
        <meshStandardMaterial color="#e8edf8" roughness={1} {...flat} />
      </mesh>
      {/* A narrow, muted inlay defines the gathering space without adding obstacles. */}
      <mesh rotation-x={-Math.PI / 2} position-y={.065}>
        <ringGeometry args={[12.05,12.24,96]} />
        <meshStandardMaterial color="#b3a188" roughness={.82} {...flat} />
      </mesh>
      {plazaRoadMeshes.map(({key,r,pts}) => <RoadMesh key={key} paving={['market','west','station','hall'].includes(key)?paving:undefined} pts={pts} w={r.w} color={key==='circuit'?'#343b4a':undefined} />)}
      <RoadMesh pts={plazaBikeLane} w={1.85} raise={0.105} color="#5f8a80" />
      <mesh position={[district.x,.045,232]} rotation-x={-Math.PI/2} receiveShadow>
        <planeGeometry args={[144,114]}/>
        <meshStandardMaterial color="#d1d6ed" map={square} roughness={.62}/>
      </mesh>
      <Rink low={low}/>
      <Lake low={low}/>
    </group>
  )
}

/** Soft rising chimney smoke: a handful of fading billboards per chimney. */
function Smoke() {
  const mat = useRef<THREE.ShaderMaterial>(null!)
  const { pos, seed } = useMemo(() => {
    const P: number[] = [], S: number[] = [];
    smoke.forEach(([x, y, z]) => { for (let i = 0; i < 10; i++) { P.push(x, y, z); S.push(i / 10 + particleSeed(S.length) * 0.05) } })
    return { pos: new Float32Array(P), seed: new Float32Array(S) }
  }, [])
  useFrame(({ clock }) => (mat.current.uniforms.uTime.value = clock.elapsedTime))
  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[pos, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[seed, 1]} />
      </bufferGeometry>
      <shaderMaterial ref={mat} transparent depthWrite={false} uniforms={{ uTime: { value: 0 } }}
        vertexShader={`uniform float uTime; attribute float aSeed; varying float vA;
          void main(){ float t = fract(uTime*0.09 + aSeed); vec3 p = position;
            p.y += t*7.; p.x += t*t*3. + sin(aSeed*50.+t*4.)*0.4; p.z += cos(aSeed*30.)*0.4;
            vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
            gl_PointSize = (30. + t*110.) / -mv.z * 16.; vA = (1.-t) * smoothstep(0.,.08,t) * .9; }`}
        fragmentShader={`varying float vA; void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(.78,.8,.86, vA*(1.-smoothstep(.1,.5,d))); }`} />
    </points>
  )
}

/** Campfire: stone ring, two logs, and ~28 additive flame particles that rise, shrink and cool from yellow to red. */
function Campfire() {
  const mat = useRef<THREE.ShaderMaterial>(null!)
  const { pos, seed } = useMemo(() => {
    const P: number[] = [], S: number[] = []
    for (let i = 0; i < 28; i++) { P.push(FIRE.x, 0.3, FIRE.z); S.push(i / 28) }
    return { pos: new Float32Array(P), seed: new Float32Array(S) }
  }, [])
  useFrame(({ clock }) => (mat.current.uniforms.uTime.value = clock.elapsedTime))
  const y = height(FIRE.x, FIRE.z)
  return (
    <group position={[FIRE.x, y, FIRE.z]}>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[Math.sin(i * 0.698) * 1.1, 0.14, Math.cos(i * 0.698) * 1.1]} rotation-y={i * 0.698} scale={[0.34, 0.26, 0.24]}>
          <dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#6b7080" roughness={1} />
        </mesh>
      ))}
      {[0.5, -0.5].map((r) => (
        <mesh key={r} position-y={0.22} rotation={[Math.PI / 2, 0, r]}>
          <cylinderGeometry args={[0.11, 0.11, 1.5, 6]} /><meshStandardMaterial color="#3b2a1e" roughness={1} />
        </mesh>
      ))}
      <points frustumCulled={false} position={[0, 0.2, 0]}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(pos.length), 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[seed, 1]} />
        </bufferGeometry>
        <shaderMaterial ref={mat} transparent depthWrite={false} blending={THREE.AdditiveBlending} uniforms={{ uTime: { value: 0 } }}
          vertexShader={`uniform float uTime; attribute float aSeed; varying float vT;
            void main(){ float t = fract(uTime*0.9 + aSeed); vT = t;
              vec3 p = vec3(sin(aSeed*80.+uTime*3.)*0.28*(1.-t), t*1.9, cos(aSeed*60.+uTime*2.)*0.28*(1.-t));
              vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
              gl_PointSize = (1.-t*.75) * 700. / -mv.z; }`}
          fragmentShader={`varying float vT; void main(){ float d = length(gl_PointCoord-.5); float a = (1.-smoothstep(.05,.5,d)) * (1.-vT);
            gl_FragColor = vec4(mix(vec3(1.,.82,.35), vec3(.9,.25,.05), vT), a*.9); }`} />
      </points>
    </group>
  )
}

function FireLight() {
  const l = useRef<THREE.PointLight>(null!)
  useFrame(({ clock }) => (l.current.intensity = 140 + Math.sin(clock.elapsedTime * 11) * 25 + Math.sin(clock.elapsedTime * 23) * 15))
  return <pointLight ref={l} position={[FIRE.x, 1.6, FIRE.z]} color="#ff9a3c" distance={26} decay={2} />
}

function TreeLights({ bulbs, pulse = false, r = 0.09 }: { bulbs: typeof treeBulbs; pulse?: boolean; r?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), c = new THREE.Color()
    bulbs.forEach((b, i) => {
      ref.current.setMatrixAt(i, m.makeTranslation(b.x, b.y!, b.z))
      ref.current.setColorAt(i, c.set(b.color!))
    })
  }, [bulbs])
  // pulse scales about the origin, so only the tree at (0,0) may use it
  useFrame(({ clock }) => pulse && ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.005))
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, bulbs.length]}>
      <sphereGeometry args={[r, 8, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

const haloMat = {
  vert: `void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mv; gl_PointSize = 420. / -mv.z; }`,
  frag: `void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(1.,.72,.35, pow(max(0.,1.-d*2.),2.) * .4); }`,
}
function Halos() {
  const pos = useMemo(() => new Float32Array(halos.flat()), [])
  return (
    <points frustumCulled={false}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /></bufferGeometry>
      <shaderMaterial vertexShader={haloMat.vert} fragmentShader={haloMat.frag} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  )
}

/** Moon light + shadow box follow the player so a small shadow map stays sharp. */
function Moon({ target }: { target: React.RefObject<THREE.Object3D | null> }) {
  const light = useRef<THREE.DirectionalLight>(null!)
  const sky = useRef<THREE.Group>(null!)
  useFrame(({ camera }) => {
    const t = target.current?.position ?? camera.position
    light.current.position.set(t.x - 30, t.y + 50, t.z - 20)
    light.current.target.position.copy(t)
    light.current.target.updateMatrixWorld()
    sky.current.position.copy(camera.position)
  })
  const small = typeof window !== 'undefined' && window.innerWidth < 800
  return (
    <>
      <directionalLight ref={light} color="#a9c0ff" intensity={1.6} castShadow shadow-mapSize={small ? 1024 : 2048}
        shadow-camera-left={-45} shadow-camera-right={45} shadow-camera-top={45} shadow-camera-bottom={-45}
        shadow-camera-near={1} shadow-camera-far={140} shadow-bias={-0.0005} shadow-normalBias={0.05} />
      <group ref={sky}>
        <mesh renderOrder={-100}>
          <sphereGeometry args={[515,48,24]} />
          <shaderMaterial side={THREE.BackSide} depthWrite={false}
            vertexShader={`varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
            fragmentShader={`varying vec3 dir;void main(){
              vec3 d=normalize(dir);
              float moon=max(0.,dot(d,normalize(vec3(-187.,130.,-320.))));
              vec3 twilight=mix(vec3(.49,.34,.46),vec3(.105,.17,.35),smoothstep(-.09,.26,d.y));
              vec3 night=mix(twilight,vec3(.018,.026,.105),smoothstep(.13,.68,d.y));
              gl_FragColor=vec4(night+vec3(.62,.55,.42)*(pow(moon,460.)+.22*pow(moon,36.)),1.);
            }`}/>
        </mesh>
        <Stars radius={425} depth={40} count={1300} factor={6} fade speed={0.5} />
        <mesh position={[-187, 130, -320]}>
          <sphereGeometry args={[12, 24, 16]} />
          <meshBasicMaterial color="#fff4d0" fog={false} toneMapped={false} />
        </mesh>
      </group>
    </>
  )
}

export function Scene({ player,records,open,low,found }: { records:Records; open:(id:number)=>void; low:boolean; found:number[]; player: React.RefObject<THREE.Object3D | null> }) {
  const k = TREE_S / 7
  return (
    <>
      <color attach="background" args={['#101d42']} />
      <fog attach="fog" args={['#263765', low?30:48, low?100:200]} />
      <hemisphereLight args={['#5f7cc4', '#c9d6f2', 0.9]} />
      <Moon target={player} />
      <NewYork/>
      <pointLight position={[0, 17 * k, 0]} color="#ffd98a" intensity={700} distance={55} decay={2} />
      <pointLight position={[0, 4, 0]} color="#ffb86b" intensity={420} distance={34} decay={2} />
      <FireLight />
      <Campfire />
      <Terrain />
      <Ground low={low}/>
      {Object.entries(W).map(([model, items]) => (
        <Instanced key={model} model={model} items={items} cast={CAST.has(model)} />
      ))}
      <Landmarks records={records} found={found} open={open}/>
      <FestivalScene people={records.people} />
      <RaceTrack />
      <PlazaFireworks low={low}/>
      <DeveloperBoard />
      <Vehicles />
      {!low && <Aurora/>}
      <TreeLights bulbs={treeBulbs} pulse />
      <TreeLights bulbs={festoon} r={0.045} />
      {!low && <><Halos /><Smoke /></>}
      <Snow low={low}/>
    </>
  )
}

function Aurora(){
  const mat=useRef<THREE.ShaderMaterial>(null!)
  useFrame(({clock})=>{mat.current.uniforms.t.value=clock.elapsedTime})
  return <mesh position={[25,44,-202]}>
    <planeGeometry args={[370,68,128,4]}/>
    <shaderMaterial ref={mat} transparent depthWrite={false} blending={THREE.AdditiveBlending}
      uniforms={{t:{value:0}}}
      vertexShader={`uniform float t; varying vec2 v;
        void main(){v=uv;vec3 p=position;p.y+=7.*sin(v.x*19.+t*.27)+5.*sin(v.x*38.-t*.2);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`}
      fragmentShader={`uniform float t; varying vec2 v;
        void main(){float a=smoothstep(.0,.16,v.y)*pow(1.-v.y,2.)*sin(v.x*3.14159);
        a*=.68+.22*sin(v.x*100.+t)+.09*sin(v.x*870.);
        gl_FragColor=vec4(mix(vec3(.05,.94,.65),vec3(.63,.25,.98),v.y*1.6),a);}`}/>
  </mesh>
}
