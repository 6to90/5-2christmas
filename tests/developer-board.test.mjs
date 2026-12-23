import { test } from 'node:test'
import assert from 'node:assert/strict'
import { developerBoard, developerLetter, nearDeveloperBoard } from '../src/developer-letter.ts'
import { CAPACITY, PLAZA, getSpawns, height, resolve, arrival, places, colliders } from '../src/world.ts'

test('developer board is accessible in Midtown without intersecting the full roster of spawns', () => {
  const b=developerBoard
  assert.ok(Math.hypot(b.x,b.z)<PLAZA)
  assert.ok(colliders.some(c=>c.x===b.x && c.z===b.z && c.h>=1.1+b.height))
  assert.notDeepEqual(resolve(b.x,b.z,height(b.x,b.z)),[b.x,b.z])
  const path=[b.x-2,b.z]
  assert.deepEqual(resolve(...path,height(...path)),path)
  assert.ok(nearDeveloperBoard(...path))
  assert.ok(!nearDeveloperBoard(places[0].x,places[0].z))
  const spawns=getSpawns()
  assert.equal(spawns.length,CAPACITY)
  for(const p of spawns) assert.deepEqual(resolve(p.x,p.z,height(p.x,p.z)),[p.x,p.z])
  const arrived=[]
  for(let i=0;i<CAPACITY;i++){
    const p=arrival(0,arrived)
    assert.deepEqual(resolve(p.x,p.z,height(p.x,p.z)),[p.x,p.z])
    assert.ok(arrived.every(other=>Math.hypot(other.x-p.x,other.z-p.z)>=.94))
    arrived.push(p)
  }
})
test('developer letter is a static complete message, not a student data feed', () => {
  assert.equal(developerLetter.author,'최우경, 박현준, 김예성')
  assert.equal(developerLetter.title,'은하수반에게')
  assert.ok(developerLetter.paragraphs.length>=5)
  assert.ok(developerLetter.paragraphs.some(p=>p.includes('6학년')))
  assert.equal(developerLetter.closing,'함께한 2026년, 고마웠습니다.')
  assert.equal(developerLetter.afterword,'자브레자브레 쇽박')
})
