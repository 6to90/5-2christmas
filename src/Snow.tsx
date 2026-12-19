'use client'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

const N = 6000, BOX = 90, H = 45

const vert = /* glsl */ `
uniform float uTime; uniform vec3 uCam; uniform float uPx;
attribute float aSeed;
void main(){
  vec3 p = position;
  p.y -= uTime * (1.2 + aSeed * 1.2);
  p.x += sin(uTime * 0.4 + aSeed * 40.0) * 1.2 + uTime * 0.6;
  p.z += cos(uTime * 0.3 + aSeed * 25.0) * 1.2;
  vec3 w = uCam + mod(p - uCam + vec3(BOX/2., 10., BOX/2.), vec3(BOX, H, BOX)) - vec3(BOX/2., 10., BOX/2.);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (0.5 + aSeed * 0.7) / -mv.z;
}`.replace(/BOX/g, BOX.toFixed(1)).replace(/\bH\b/g, H.toFixed(1))
const frag = /* glsl */ `
void main(){ float d = length(gl_PointCoord - .5); if(d > .5) discard; gl_FragColor = vec4(1.,1.,1., (1.-smoothstep(.1,.5,d)) * .85); }`

export function particleSeed(i:number) {
  const n = Math.sin((i+1)*12.9898)*43758.5453
  return n-Math.floor(n)
}

export function Snow({low}:{low:boolean}) {
  const mat = useRef<THREE.ShaderMaterial>(null!)
  const { pos, seed } = useMemo(() => {
    const pos = new Float32Array(N * 3), seed = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      pos.set([particleSeed(i*4) * BOX, particleSeed(i*4+1) * H, particleSeed(i*4+2) * BOX], i * 3)
      seed[i] = particleSeed(i*4+3)
    }
    return { pos, seed }
  }, [])
  useFrame(({ clock, camera, size }) => {
    const u = mat.current.uniforms
    u.uTime.value = clock.elapsedTime
    u.uCam.value.copy(camera.position)
    u.uPx.value = size.height * 0.14
  })
  return (
    <points frustumCulled={false}>
      <bufferGeometry drawRange={{start:0,count:low?1800:N}}>
        <bufferAttribute attach="attributes-position" args={[pos, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[seed, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={mat} vertexShader={vert} fragmentShader={frag} transparent depthWrite={false}
        uniforms={{ uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uPx: { value: 80 } }}
      />
    </points>
  )
}
