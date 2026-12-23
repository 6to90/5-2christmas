import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { launch, enter } from './fixture.mjs'
import { decodeFrame } from '../src/frames.ts'
import { places } from '../src/world.ts'

test('26 classmates sharing one address can all refresh their tickets without one account blocking the class', { timeout: 60000 }, async t => {
  const { origin, stop } = await launch(3205)
  t.after(stop)
  const players = await Promise.all(Array.from({length:26},(_,i)=>enter(origin,i)))
  const get = p => fetch(origin+'/session',{headers:{Cookie:p.cookie}})
  // Six request waves from a single address previously exceeded the shared limit of 120.
  for(let wave=0;wave<6;wave++) {
    const results=await Promise.all(players.map(async p=>{
      const r=await get(p)
      return {status:r.status, ticket: !!(await r.json()).ticket}
    }))
    assert.ok(results.every(r=>r.status===200&&r.ticket))
  }
  // Per-account protection remains active; another classmate can still reconnect.
  for(let i=6;i<24;i++) assert.equal((await get(players[0])).status,200)
  assert.equal((await get(players[0])).status,429)
  assert.equal((await get(players[1])).status,200)
})

test('26 simultaneous WebSocket and HTTP players share the city, archive destination and reconnect', { timeout: 60000 }, async t => {
  const { origin, stop } = await launch(3206)
  t.after(stop)
  const players = await Promise.all(Array.from({length:26},(_,i)=>enter(origin,i)))
  const ticket=async p=>{
    const r=await fetch(origin+'/session',{headers:{Cookie:p.cookie}})
    assert.equal(r.status,200)
    return (await r.json()).ticket
  }
  const poll=async (p,messages=[],first=false)=>{
    const r=await fetch(origin+'/live/poll',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:p.cookie},
      body:JSON.stringify({id:p.pollId,messages:messages.map(message=>JSON.stringify(message)),...(first?{ticket:await ticket(p)}:{})})})
    assert.equal(r.status,200)
    const data=await r.json()
    assert.equal(data.close,null)
    if(data.frame)p.poses=decodeFrame(Buffer.from(data.frame,'base64')).poses
  }
  const startSocket=async p=>{
    const ws=new WebSocket(origin.replace('http','ws')+'/live?ticket='+await ticket(p),{origin})
    p.ws=ws
    t.after(()=>ws.terminate())
    ws.on('message',(buf,binary)=>{if(binary)p.poses=decodeFrame(buf).poses})
    await once(ws,'open')
  }
  const sockets=players.slice(0,13), http=players.slice(13)
  await Promise.all([...sockets.map(startSocket),...http.map(async p=>{
    p.pollId=randomUUID()
    await poll(p,[],true)
  })])
  async function converge(check,label) {
    for(let i=0;i<24;i++){
      await delay(180)
      await Promise.all(http.map(p=>poll(p)))
      if(players.every(p=>p.poses&&check(p.poses)))return
    }
    assert.fail(label)
  }
  await converge(poses=>poses.length===26,'all 26 players must be visible to both transports')
  const destination=places[18]
  const travel={type:'travel',index:18}
  for(const p of sockets)p.ws.send(JSON.stringify(travel))
  await delay(100)
  await Promise.all(http.map(p=>poll(p,[travel])))
  await converge(poses=>poses.length===26&&poses.every(p=>Math.hypot(p.x-destination.x,p.z-destination.z)<10),
    'all 26 players should reach the same game archive')
  // Reconnect one of each transport without re-registering and without losing the world roster.
  const a=sockets[0],b=http[0]
  const old=a.ws
  const closed=once(old,'close')
  old.close()
  await closed
  await startSocket(a)
  b.pollId=randomUUID()
  await poll(b,[],true)
  await converge(poses=>poses.length===26&&poses.some(p=>p.id===a.id)&&poses.some(p=>p.id===b.id),
    'both reconnecting identities must return to all 26 peers')
})
