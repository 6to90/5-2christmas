import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { Festival } from '../src/festival-server.ts'
import { awards } from '../src/world.ts'
import { launch, invites } from './fixture.mjs'

test('awards list contains only the three active categories', () => {
  assert.deepEqual(awards, ['분위기 메이커', '리액션왕', '숨은 능력자'])
})

test('external winners are admin-only, validated and kept secret until the award reveal', () => {
  const db = new DatabaseSync(':memory:')
  try {
    initialize(db)
    for (let i=1;i<=3;i++) db.prepare('INSERT INTO people(name,invite,session,expires) VALUES(?,?,?,?)').run('Friend '+i,'invite'+i,'session'+i,Date.now()+100000)
    let festival = new Festival(db)
    const p={id:1,x:0,y:0,z:0,yaw:0,state:'idle'}
    const now=Date.now()
    const cmd=(admin,action,fields={},at=now)=>festival.command(p,admin,{type:'admin',action,...fields},at,[p],()=>{})
    assert.notEqual(cmd(false,'confirmExternalVoting'),true)
    assert.equal(cmd(true,'confirmExternalVoting'),true)
    assert.notEqual(cmd(false,'externalWinners',{index:0,winners:[2]}),true)
    assert.notEqual(cmd(true,'externalWinners',{index:0,winners:[999]}),true)
    assert.equal(cmd(true,'externalWinners',{index:0,winners:[2,3]}),true)
    festival=new Festival(db)
    assert.deepEqual(festival.view(now)(1,true,p).moderation.awardWinners[0],[2,3])
    assert.equal(festival.view(now)(2,false,p).moderation,undefined)
    assert.deepEqual(festival.publicRecords(),[])
    assert.equal(cmd(true,'ceremony',{value:'intro',index:0}),true)
    assert.equal(cmd(true,'ceremony',{value:'nominees'}),true)
    assert.equal(cmd(true,'ceremony',{value:'reveal'}),true)
    assert.deepEqual(festival.view(now)(2,false,p).ceremony.winners,[])
    assert.notEqual(cmd(true,'externalWinners',{index:0,winners:[1]}),true)
    festival.tick(now+5100,[p],()=>{})
    assert.deepEqual(festival.view(now+5100)(2,false,p).ceremony.winners,[2,3])
    assert.deepEqual(festival.publicRecords().map(r=>r.candidate),[2,3])
  } finally { db.close() }
})

test('optional class admission rejects strangers and preserves valid class and staff sessions', { timeout:45000 }, async t => {
  const {origin,stop}=await launch(3202,':memory:',600000,{GAME_CLASS_CODE:'TEST-ONLY-2026'})
  t.after(stop)
  const enter=body=>fetch(origin+'/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.deepEqual(await (await fetch(origin+'/session')).json(),{requiresClassCode:true})
  assert.equal((await enter({name:'stranger'})).status,403)
  assert.equal((await enter({name:'wrong-code',classCode:'wrong'})).status,403)
  const friend=await enter({name:'Classmate',classCode:'TEST-ONLY-2026'})
  assert.equal(friend.status,201)
  const cookie=friend.headers.get('set-cookie').split(';')[0]
  const session=await (await fetch(origin+'/session',{headers:{Cookie:cookie}})).json()
  assert.equal(session.name,'Classmate')
  assert.ok(session.ticket)
  assert.equal((await enter({name:'Staff',staff:1,code:invites[0]})).status,201)
})
