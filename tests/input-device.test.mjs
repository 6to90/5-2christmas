import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasTouchInput, modeForPointer, preferLowQuality, operationsShortcut } from '../src/input-device.ts'

test('desktop, touchscreen Chromebook and mobile detect touch without disabling keyboard or mouse',()=>{
  assert.equal(hasTouchInput(false,false,0),false)
  assert.equal(hasTouchInput(false,true,0),true)
  assert.equal(hasTouchInput(false,false,10),true)
  assert.equal(hasTouchInput(true,false,1),true)
  assert.equal(modeForPointer('touch','keyboard'),'touch')
  assert.equal(modeForPointer('pen','keyboard'),'touch')
  assert.equal(modeForPointer('mouse','touch'),'keyboard')
  assert.equal(modeForPointer('','touch'),'touch')
})
test('low-resource Chromebooks and phones start in economy mode without penalizing a powerful PC',()=>{
  assert.equal(preferLowQuality(1366,4,4),true)
  assert.equal(preferLowQuality(1366,8,4),true)
  assert.equal(preferLowQuality(390,8,8),true)
  assert.equal(preferLowQuality(1280,8,8),false)
  assert.equal(preferLowQuality(1440,8,undefined),false)
})

test('H opens operations only for authorized staff, not ordinary players or typing',()=>{
  const allowed=(role,admin=true,typing=false,repeat=false,photo=false,code='KeyH')=>operationsShortcut(code,repeat,typing,photo,role,admin)
  assert.ok(allowed('SUPER_ADMIN'))
  assert.ok(allowed('OPERATOR'))
  for(const role of [undefined,'PLAYER','SPECTATOR'])assert.ok(!allowed(role))
  assert.ok(!allowed('SUPER_ADMIN',false))
  assert.ok(!allowed('SUPER_ADMIN',true,true))
  assert.ok(!allowed('SUPER_ADMIN',true,false,true))
  assert.ok(!allowed('SUPER_ADMIN',true,false,false,true))
  assert.ok(!allowed('SUPER_ADMIN',true,false,false,false,'KeyJ'))
})

test('economy draw range preserves unmarked local-coordinate groups and restores configured world range', async()=>{
  const {staticDrawRange}=await import('../src/input-device.ts');
  assert.equal(staticDrawRange(undefined,true),Infinity);
  assert.equal(staticDrawRange(undefined,false),Infinity);
  assert.equal(staticDrawRange(165,true),88);
  assert.equal(staticDrawRange(165,false),165);
  assert.equal(staticDrawRange(60,true),60);
})
