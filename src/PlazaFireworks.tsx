'use client'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { fireworksCue, fireworksColors } from './fireworks'
import { input } from './input'
// Three staggered, deterministic bursts with a single particle draw call and a
// single text sprite. No networking/physics and no per-frame React state.
export function PlazaFireworks({low}:{low:boolean}) {
  const group=useRef<THREE.Group>(null!), points=useRef<THREE.Points>(null!), sprite=useRef<THREE.Sprite>(null!)
  const last=useRef('')
  const count=low?90:216
  const fx=useMemo(()=>{
    const positions=new Float32Array(count*3), colors=new Float32Array(count*3), directions=new Float32Array(count*3)
    const c=new THREE.Color()
    for(let i=0;i<count;i++){
      const a=i*2.399963, y=1-2*((i%Math.ceil(count/3))+.5)/Math.ceil(count/3), r=Math.sqrt(Math.max(0,1-y*y))
      const speed=4.8+3.2*((Math.sin(i*45.23)*12345.67)%1+1)%1
      directions.set([Math.cos(a)*r*speed,y*speed,Math.sin(a)*r*speed],i*3)
      c.set(fireworksColors[i%fireworksColors.length]);colors.set([c.r,c.g,c.b],i*3)
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3).setUsage(THREE.DynamicDrawUsage))
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=192
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace
    return {positions,colors,directions,geometry,canvas,texture,c}
  },[count])
  useEffect(()=>{last.current='';return()=>{fx.geometry.dispose();fx.texture.dispose()}},[fx])
  useFrame(({camera})=>{
    const now=input.festival?input.festival.now+Math.max(0,performance.now()-input.festivalAt):Date.now()
    const cue=fireworksCue(now), near=Math.hypot(camera.position.x,camera.position.z)<80
    group.current.visible=cue.active&&near
    if(!group.current.visible)return
    if(last.current!==cue.message){
      const ctx=fx.canvas.getContext('2d');if(ctx){
        ctx.clearRect(0,0,1024,192);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 74px system-ui, sans-serif';ctx.lineWidth=9;ctx.strokeStyle='#111a36';ctx.strokeText(cue.message,512,96,960);ctx.fillStyle='#fff1c5';ctx.fillText(cue.message,512,96,960);fx.texture.needsUpdate=true
      }
      last.current=cue.message
    }
    const sec=cue.elapsed/1000
    let visible=0
    for(let i=0;i<count;i++){
      const b=i%3,t=sec-(.6+b*.8),j=i*3
      if(t<=0||t>4.8)continue
      const q=visible++*3,d=Math.min(t,3.2),fade=Math.max(.1,1-t/4.8)
      fx.positions[q]=[-17,0,17][b]+fx.directions[j]*d
      fx.positions[q+1]=[22,29,25][b]+fx.directions[j+1]*d-.65*d*d
      fx.positions[q+2]=[3,-12,5][b]+fx.directions[j+2]*d
      fx.c.set(fireworksColors[(i+b+cue.minute)%fireworksColors.length]);fx.c.multiplyScalar(fade);fx.colors.set([fx.c.r,fx.c.g,fx.c.b],q)
    }
    fx.geometry.setDrawRange(0,visible);fx.geometry.attributes.position.needsUpdate=true;fx.geometry.attributes.color.needsUpdate=true
    sprite.current.visible=sec>=1&&sec<7.3
    sprite.current.material.opacity=Math.min(1,Math.max(0,sec-1),Math.max(0,7.3-sec))
  })
  return <group ref={group} visible={false}>
    <points ref={points} geometry={fx.geometry} frustumCulled={false}><pointsMaterial size={low?.58:.65} vertexColors transparent opacity={.88} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false}/></points>
    <sprite ref={sprite} position={[0,34,0]} scale={[33,6.2,1]}><spriteMaterial map={fx.texture} transparent depthWrite={false} toneMapped={false}/></sprite>
  </group>
}
