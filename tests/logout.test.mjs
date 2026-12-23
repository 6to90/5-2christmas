import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { launch, invites } from './fixture.mjs'

test('logout revokes the cookie, pending tickets and live connection; recovery retains identity', {timeout:45000}, async t=>{
  const {origin,stop}=await launch(3204,':memory:',600000,{GAME_CLASS_CODE:'TEST-ONLY-CLASS'})
  t.after(stop)
  const request=(method, body, cookie, from=origin)=>fetch(origin+'/session',{
    method,headers:{Origin:from,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  })
  const code=randomBytes(16).toString('hex')
  const first=await request('POST',{name:'친구1',classCode:'TEST-ONLY-CLASS'})
  assert.equal(first.status,201)
  const identity=await first.json(), oldCookie=first.headers.get('set-cookie').split(';')[0]
  const second=await request('POST',{name:'친구2',classCode:'TEST-ONLY-CLASS'})
  assert.equal(second.status,201)
  const otherCookie=second.headers.get('set-cookie').split(';')[0]
  const get=async cookie=>(await (await request('GET',undefined,cookie)).json())
  const active=await get(oldCookie), pending=await get(oldCookie)
  const ws=new WebSocket(origin.replace('http','ws')+'/live?ticket='+active.ticket,{origin})
  const closed=once(ws,'close')
  t.after(()=>ws.terminate())
  await once(ws,'open')
  let stored=false
  ws.on('message',(buf,binary)=>{if(!binary){const m=JSON.parse(buf);if(m.records?.memories.some(v=>v.id===identity.id&&v.title==='기억'))stored=true}})
  ws.send(JSON.stringify({type:'memory',title:'기억',story:'보존'}))
  for(let i=0;i<60&&!stored;i++) await delay(50)
  assert.ok(stored,'original account saves a memory before logout')
  assert.equal((await request('DELETE',{recoveryCode:code},oldCookie,'https://untrusted.invalid')).status,403)
  assert.equal((await request('DELETE',{recoveryCode:'guess'},oldCookie)).status,400)
  assert.equal((await get(oldCookie)).id,identity.id)
  const logout=await request('DELETE',{recoveryCode:code},oldCookie)
  assert.equal(logout.status,200)
  assert.deepEqual(await logout.json(),{loggedOut:true})
  assert.match(logout.headers.get('set-cookie'),/^village=; Path=\/; HttpOnly; SameSite=Strict; Max-Age=0/)
  assert.equal((await closed)[0],4006)
  assert.deepEqual(await get(oldCookie),{requiresClassCode:true})
  assert.equal((await get(otherCookie)).name,'친구2')
  assert.equal((await fetch(origin+'/game-archive/combo',{headers:{Cookie:oldCookie}})).status,403)
  assert.equal((await fetch(origin+'/live/poll',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:oldCookie},
    body:JSON.stringify({id:randomUUID(),ticket:pending.ticket,messages:[]})})).status,401)
  const rejected=new WebSocket(origin.replace('http','ws')+'/live?ticket='+pending.ticket,{origin})
  assert.match(String((await once(rejected,'error'))[0]),/403/)
  assert.equal((await request('POST',{name:'친구1',classCode:'TEST-ONLY-CLASS'})).status,409)
  assert.equal((await request('POST',{name:'친구2',recoveryCode:code})).status,403)
  assert.equal((await request('POST',{name:'친구1',recoveryCode:'f'.repeat(32)})).status,403)
  const restored=await request('POST',{name:'친구1',recoveryCode:code})
  assert.equal(restored.status,201)
  assert.deepEqual(await restored.json(),identity)
  const newCookie=restored.headers.get('set-cookie').split(';')[0]
  assert.notEqual(newCookie,oldCookie)
  assert.equal((await get(newCookie)).id,identity.id)
  const resumed=await get(newCookie)
  const restoredWs=new WebSocket(origin.replace('http','ws')+'/live?ticket='+resumed.ticket,{origin})
  t.after(()=>restoredWs.terminate())
  let recoveredMemory=false
  restoredWs.on('message',(buf,binary)=>{if(!binary){const m=JSON.parse(buf);if(m.records?.memories.some(v=>v.id===identity.id&&v.title==='기억'&&v.story==='보존'))recoveredMemory=true}})
  await once(restoredWs,'open')
  for(let i=0;i<60&&!recoveredMemory;i++) await delay(50)
  assert.ok(recoveredMemory,'recovered account retains the original memory')
  assert.equal((await request('POST',{name:'친구1',recoveryCode:code})).status,403)
  const admin=await request('POST',{name:'운영자',staff:1,code:invites[0]})
  assert.equal(admin.status,201)
  const adminIdentity=await admin.json(), adminCookie=admin.headers.get('set-cookie').split(';')[0]
  const adminRecovery=randomBytes(16).toString('hex')
  assert.equal((await request('DELETE',{recoveryCode:adminRecovery},adminCookie)).status,200)
  const adminAgain=await request('POST',{name:'다른이름',staff:1,code:invites[0]})
  assert.equal(adminAgain.status,201)
  assert.deepEqual(await adminAgain.json(),adminIdentity)
  assert.equal((await request('POST',{name:'운영자',recoveryCode:adminRecovery})).status,403)
})
