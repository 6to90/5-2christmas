'use client'
import { memo, useMemo } from 'react'
import * as THREE from 'three'
import { Inst, label, type P } from './Landmarks'
import { height, raceCourse, ROADS } from './world'
const track=ROADS.circuit
const stripes:P[]=[], tiles:P[]=[]
for(let i=0;i<track.pts.length-1;i++){
  const [x,z]=track.pts[i],[nx,nz]=track.pts[i+1]
  const dx=nx-x,dz=nz-z,len=Math.hypot(dx,dz)||1,yaw=Math.atan2(dx,dz)
  for(const side of [-1,1]){
    const px=(x+nx)/2+side*dz/len*3.68,pz=(z+nz)/2-side*dx/len*3.68
    stripes.push({p:[px,height(px,pz)+.12,pz],s:[.32,.035,len+.09],ry:yaw,c:i%4<2?'#d84a5b':'#f4f4ee'})
  }
  if(i%5<2)stripes.push({p:[(x+nx)/2,height((x+nx)/2,(z+nz)/2)+.12,(z+nz)/2],s:[.14,.03,len+.04],ry:yaw,c:'#e5d4b5'})
}
const [sx,sz]=raceCourse[0], [tx,tz]=raceCourse[1], yaw=Math.atan2(tx-sx,tz-sz)
for(let u=0;u<8;u++)for(let v=0;v<3;v++){
  const x=sx+(u-3.5)*Math.cos(yaw)+(v-1)*Math.sin(yaw)*.65
  const z=sz-(u-3.5)*Math.sin(yaw)+(v-1)*Math.cos(yaw)*.65
  tiles.push({p:[x,height(x,z)+.16,z],ry:yaw,s:[.99,.05,.65],c:(u+v)%2===0?'#f6f2e9':'#161c2b'})
}
export const RaceTrack=memo(function RaceTrack(){
  const sign=useMemo(()=>label({text:'GALAXY RACING',sub:'START / FINISH · 2 LAPS',color:'#d74c61',w:7.8,h:1.6}),[])
  return <>
    <Inst items={stripes} distance={110}><boxGeometry/><meshStandardMaterial roughness={.86}/></Inst>
    <Inst items={tiles} distance={110}><boxGeometry/><meshStandardMaterial roughness={.78}/></Inst>
    {/* Overhead sign; no physical barrier in the driving lane. */}
    <group position={[sx,height(sx,sz)+5.1,sz]} rotation-y={yaw}>
      <mesh><boxGeometry args={[8.45,1.72,.22]}/><meshStandardMaterial color="#24304a"/></mesh>
      {[0,Math.PI].map(r=><group key={r} rotation-y={r}><mesh position-z={.121}><planeGeometry args={[7.8,1.6]}/><meshBasicMaterial map={sign} toneMapped={false} side={THREE.FrontSide}/></mesh></group>)}
      {[-4.35,4.35].map(x=><mesh key={x} position={[x,-2.55,0]}><boxGeometry args={[.18,5.1,.18]}/><meshStandardMaterial color="#b9c4d5"/></mesh>)}
    </group>
  </>
})
