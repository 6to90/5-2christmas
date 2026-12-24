import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Fleet, parking, clearVehicle } from '../src/vehicles.ts'
import { CAPACITY, ROADS, height, places, arrival, resolve } from '../src/world.ts'
import { advancePractice, freshPractice, practiceGates, racePlace, practiceLaps } from '../src/practice-race.ts'
import { fireworksCue, fireworksInterval, fireworksDuration, fireworksMessages } from '../src/fireworks.ts'
import { HttpLiveSocket } from '../src/http-live-server.ts'
const player=(id,idx)=>({id,...parking[idx],y:height(parking[idx].x,parking[idx].z),state:'idle'})
test('all 40 users may rent the same car, motorcycle or bike; releases reclaim space',()=>{
  for(const idx of [0,3,6]){
    const f=new Fleet(), players=Array.from({length:CAPACITY},(_,i)=>player(i+1,idx))
    for(const p of players){assert.ok(f.board(p,idx));assert.equal(p.state,'drive');assert.equal(f.mounted(p.id).kind,Math.floor(idx/3));assert.equal(f.board(p,idx),false)}
    assert.equal(f.vehicles.length,parking.length+CAPACITY)
    assert.equal(f.vehicles.filter(v=>v.driver).length,CAPACITY)
    assert.equal(f.vehicles.slice(0,parking.length).filter(v=>!v.driver).length,parking.length)
    assert.equal(f.board(player(CAPACITY+1,idx),idx),false)
    for(const v of f.vehicles.filter(v=>v.driver))assert.ok(clearVehicle(v,v.x,v.z,v.yaw,f.vehicles))
    for(const p of players)f.release(p.id)
    assert.equal(f.vehicles.length,parking.length)
    for(let i=0;i<100;i++){const p=player(1,idx);assert.ok(f.board(p,idx));f.release(p.id)}
    assert.equal(f.vehicles.length,parking.length)
    assert.equal(f.board({...player(1,idx),x:0,z:0},idx),false)
    assert.equal(f.board(player(1,idx),parking.length),false)
  }
})
test('racing loop has a safe map arrival and a drivable 206m centre line',()=>{
  assert.equal(places[racePlace].name,'갤럭시 레이싱 서킷')
  const p=arrival(racePlace,[]);assert.deepEqual(resolve(p.x,p.z,height(p.x,p.z)),[p.x,p.z])
  assert.ok(ROADS.circuit.cum.at(-1)>200)
  const r=ROADS.circuit;for(let i=0;i<r.pts.length;i++){
    const [x,z]=r.pts[i], [nx,nz]=r.pts[Math.min(i+1,r.pts.length-1)], yaw=Math.atan2(nx-x,nz-z)
    assert.ok(clearVehicle({kind:0,driver:1,x,z,yaw,speed:0,steer:0},x,z,yaw,[]),`checkpoint ${i}`)
  }
})
test('practice race starts only when driving, requires all ordered checkpoints and 2 laps',()=>{
  const at=(i,state='drive')=>({x:practiceGates[i][0],z:practiceGates[i][1],state})
  let race=freshPractice(),now=1000
  assert.equal(advancePractice(race,at(0,'idle'),now).started,0)
  race=advancePractice(race,at(0),now);assert.equal(race.target,1)
  assert.equal(advancePractice(race,at(2),now+1).target,1)
  for(let lap=0;lap<practiceLaps;lap++)for(let g=1;g<=practiceGates.length;g++)race=advancePractice(race,at(g%practiceGates.length),now+=2000)
  assert.equal(race.laps,2);assert.ok(race.finished>race.started)
  assert.equal(advancePractice(race,at(2),now+1000).started,0)
})
test('fireworks cycle every 30 seconds, show multiple different messages, end in 7.5 seconds',()=>{
  assert.equal(fireworksInterval,30_000)
  assert.equal(fireworksCue(0).active,true)
  assert.equal(fireworksCue(fireworksDuration-1).active,true)
  assert.equal(fireworksCue(fireworksDuration).active,false)
  assert.equal(fireworksCue(fireworksInterval-1).active,false)
  assert.equal(fireworksCue(fireworksInterval).active,true)
  const set=new Set(fireworksMessages.map((_,i)=>fireworksCue(i*fireworksInterval).message))
  assert.equal(set.size,fireworksMessages.length)
})
test('HTTPS polling coalesces full vehicle snapshots, not ordered control messages',()=>{
  const s=new HttpLiveSocket('vehicles')
  s.send('{"vehicles":[1]}');s.send('control');s.send('{"vehicles":[2]}')
  assert.deepEqual(s.poll([]).messages,['control','{"vehicles":[2]}'])
  assert.equal(s.bufferedAmount,0);assert.deepEqual(s.poll([]).messages,[])
})

test('26 school-style HTTP riders rent, drive, observe and release together', {timeout:90000}, async t=>{
  const {launch,enter}=await import('./fixture.mjs')
  const {decodeFrame}=await import('../src/frames.ts')
  const {randomUUID}=await import('node:crypto')
  const {setTimeout:delay}=await import('node:timers/promises')
  const {origin,stop}=await launch(3211);t.after(stop)
  const peers=await Promise.all(Array.from({length:26},(_,i)=>enter(origin,i)))
  let latencies=[],maxBytes=0
  const poll=async(p,messages=[],first=false)=>{
    const start=performance.now()
    const ticket=first?(await (await fetch(origin+'/session',{headers:{Cookie:p.cookie}})).json()).ticket:undefined
    const res=await fetch(origin+'/live/poll',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:p.cookie},body:JSON.stringify({id:p.pollId,messages:messages.map(m=>JSON.stringify(m)),...(first?{ticket}:{})})})
    const r=await res.json();latencies.push(performance.now()-start)
    assert.equal(res.status,200);assert.equal(r.close,null)
    maxBytes=Math.max(maxBytes,Buffer.byteLength(JSON.stringify(r)))
    for(const data of r.messages){const m=JSON.parse(data);if(m.vehicles)p.vehicles=m.vehicles;if(m.error)p.error=m.error}
    if(r.frame)p.poses=decodeFrame(Buffer.from(r.frame,'base64')).poses
  }
  for(const p of peers)p.pollId=randomUUID()
  await Promise.all(peers.map(p=>poll(p,[],true)))
  const round=async(fn=()=>[])=>{await delay(175);await Promise.all(peers.map(p=>poll(p,fn(p))))}
  for(let i=0;i<20&&!peers.every(p=>p.poses?.length===26);i++)await round()
  await round(()=>[{type:'travel',index:14}])
  const spot=parking[0]
  for(let i=0;i<35;i++){
    await round(p=>{
      const pos=p.poses?.find(x=>x.id===p.id);if(!pos)return []
      const dx=spot.x-pos.x,dz=spot.z-pos.z,l=Math.hypot(dx,dz)
      if(l<4.5)return [{type:'input',x:0,z:0,jump:false,run:false}]
      return [{type:'input',x:dx/l,z:dz/l,jump:false,run:false}]
    })
    if(peers.every(p=>{const q=p.poses?.find(x=>x.id===p.id);return q&&Math.hypot(q.x-spot.x,q.z-spot.z)<4.6}))break
  }
  await round(()=>[{type:'vehicle',index:0}])
  for(let i=0;i<25&&!peers.every(p=>p.vehicles?.filter(v=>v.driver).length===26);i++)await round()
  assert.ok(peers.every(p=>p.vehicles?.filter(v=>v.driver).length===26),JSON.stringify(peers.map(p=>({id:p.id,error:p.error,mounted:p.vehicles?.some(v=>v.driver===p.id)}))))
  const starting=new Map(peers[0].vehicles.filter(v=>v.driver).map(v=>[v.driver,v]))
  latencies=[];maxBytes=0
  const driven=new Set()
  for(let i=0;i<48;i++){
    await round(p=>[{type:'drive',x:i<15?0:p.id%2?.6:-.6,z:i<25?1:i<36?-1:1,brake:false}])
    for(const v of peers[0].vehicles)if(v.driver&&Math.hypot(v.x-starting.get(v.driver).x,v.z-starting.get(v.driver).z)>1)driven.add(v.driver)
  }
  const moved=driven.size
  const p95=Math.round(latencies.sort((a,b)=>a-b)[Math.ceil(latencies.length*.95)-1])
  assert.equal(moved,26,`only ${moved} vehicles moved`)
  assert.ok(p95<1000,`HTTP p95 ${p95}ms`)
  assert.ok(maxBytes<24_000,`packet ${maxBytes} bytes`)
  await round(()=>[{type:'vehicle',recover:true}])
  for(let i=0;i<20&&!peers.every(p=>p.vehicles?.filter(v=>v.driver).length===0);i++)await round()
  assert.ok(peers.every(p=>p.vehicles?.length===parking.length))
  console.log({riders:26,moved,p95,maxBytes,released:26})
})
