import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { decodeFrame } from '../src/frames.ts'
import { launch, enter } from './fixture.mjs'

const soakMs = Math.min(120000, Math.max(10000, Number(process.env.RELEASE_SOAK_MS) || 20000))
test('26 simultaneous school-style HTTPS players sustain movement, rejoin and retain world state', { timeout: soakMs + 45000 }, async t => {
  const { origin, stop } = await launch(3203)
  t.after(stop)
  const peers = await Promise.all(Array.from({length:26},(_,i)=>enter(origin,i)))
  const getTicket = async p => (await (await fetch(origin+'/session',{headers:{Cookie:p.cookie}})).json()).ticket
  const poll = async (p, body) => {
    const start=performance.now()
    const res=await fetch(origin+'/live/poll',{
      method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:p.cookie},
      body:JSON.stringify(body),
    })
    const value=await res.json()
    return {status:res.status, ms:performance.now()-start,...value}
  }
  for (const p of peers) Object.assign(p,{pollId:randomUUID(),frames:0,latencies:[],bytes:0})
  await Promise.all(peers.map(async p=>{
    const result=await poll(p,{id:p.pollId,ticket:await getTicket(p),messages:[]})
    assert.equal(result.status,200)
    assert.equal(result.close,null)
  }))
  // The first buffered frame can predate the final join. Establish a full
  // roster on every client before measuring steady-state movement.
  let converged=false
  for(let round=0;round<15;round++) {
    await delay(200)
    const snapshots=await Promise.all(peers.map(p=>poll(p,{id:p.pollId,messages:[]})))
    assert.ok(snapshots.every(r=>r.status===200 && r.close===null))
    if(snapshots.every(r=>r.frame && decodeFrame(Buffer.from(r.frame,'base64')).poses.length===26)) {
      converged=true; break
    }
  }
  assert.ok(converged,'all 26 peers must receive the full joined roster before the soak')
  const start=performance.now()
  let rejoins=0
  await Promise.all(peers.map(async (p,i)=>{
    let rejoined=false,n=0
    while (performance.now()-start<soakMs) {
      if (!rejoined && i<6 && performance.now()-start>=soakMs/2) {
        // Simulate a brief client network interruption, then a fresh ticket.
        const oldId=p.pollId
        await delay(1100)
        p.pollId=randomUUID()
        const r=await poll(p,{id:p.pollId,ticket:await getTicket(p),messages:[]})
        assert.equal(r.status,200); assert.equal(r.close,null)
        const retired=await poll(p,{id:oldId,messages:[]})
        assert.equal(retired.close,4001)
        // Match the real HTTP client's minimum inter-request spacing after join.
        await delay(160)
        rejoins++; rejoined=true
      }
      const direction=Math.floor(n/15)%4
      const move={type:'input',x:[1,0,-1,0][direction],z:[0,1,0,-1][direction],run:i%2===0,jump:false}
      const messages=[JSON.stringify(move)]
      if (n===4) messages.push(JSON.stringify({type:'wave'}))
      const r=await poll(p,{id:p.pollId,messages})
      assert.equal(r.status,200,JSON.stringify(r.close)); assert.equal(r.close,null)
      p.latencies.push(r.ms)
      p.bytes+=Buffer.byteLength(JSON.stringify({frame:r.frame,messages:r.messages}))
      if(r.frame) {
        const poses=decodeFrame(Buffer.from(r.frame,'base64')).poses
        assert.ok(poses.length>=25 && poses.length<=26, `unexpected roster size ${poses.length}, client ${p.id}`)
        assert.ok(poses.some(q=>q.id===p.id))
        p.frames++
      }
      n++
      await delay(160+(i%5)*12)
    }
  }))
  const frames=peers.map(p=>p.frames)
  const latencies=peers.flatMap(p=>p.latencies).sort((a,b)=>a-b)
  const p95=Math.round(latencies[Math.ceil(latencies.length*.95)-1])
  assert.equal(rejoins,6)
  assert.ok(Math.min(...frames)>=Math.floor(soakMs/1000)*2, 'all clients need at least two complete updates per second')
  assert.ok(p95<1000,'local server request latency p95 should be under 1 second')
  console.log({clients:26,soakMs,rejoins,requests:latencies.length,minFrames:Math.min(...frames),p95HttpMs:p95,averageBytesPerResponse:Math.round(peers.reduce((s,p)=>s+p.bytes,0)/latencies.length)})
})
