import { test } from 'node:test'
import assert from 'node:assert/strict'
import { W, PLAZA, height, resolve, stallSigns, getSpawns, CAPACITY, LETTER_DESKS } from '../src/world.ts'
import { developerBoard, nearDeveloperBoard } from '../src/developer-letter.ts'
test('Midtown remains an uncluttered plaza with clear axial walkways and preserved letter desks',()=>{
  assert.ok(!stallSigns.some(p=>Math.hypot(p.x,p.z)<PLAZA))
  assert.ok(!W.stall.some(p=>Math.hypot(p.x,p.z)<PLAZA))
  assert.ok(!(W.train??[]).some(p=>Math.hypot(p.x,p.z)<PLAZA))
  assert.equal(PLAZA,38)
  assert.equal(W['candy-cane'].filter(p=>Math.hypot(p.x,p.z)<PLAZA).length,8)
  const isClear=(x,z)=>assert.deepEqual(resolve(x,z,height(x,z)),[x,z])
  // Four open cardinal promenades connect the tree area to road entrances.
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])for(let d=7;d<=PLAZA-1;d+=.5)
    for(const offset of [-.5,0,.5])isClear(dx*d+dz*offset,dz*d+dx*offset)
  for(const desk of LETTER_DESKS)isClear(desk.stand.x,desk.stand.z)
  const spawns=getSpawns()
  assert.equal(spawns.length,CAPACITY)
  for(let i=0;i<spawns.length;i++){
    const p=spawns[i]
    assert.ok(Math.hypot(p.x,p.z)<PLAZA)
    isClear(p.x,p.z)
    assert.ok(spawns.slice(0,i).every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=3.8),'40 slots keep generous separation')
  }
  isClear(developerBoard.x-2,developerBoard.z)
  assert.ok(nearDeveloperBoard(developerBoard.x-2,developerBoard.z))
})
