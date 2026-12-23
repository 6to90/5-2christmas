import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { Festival } from '../src/festival-server.ts'
import { Operations } from '../src/operations.ts'
import { classLaunchOrigin, worldDatabasePath } from '../src/world-database.ts'

test('class launch uses an empty persistent database while retaining the isolated test file', async t => {
  const dir=await mkdtemp(join(tmpdir(),'christmas-db-generation-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const old=join(dir,'christmas.sqlite')
  const legacy=new DatabaseSync(old)
  initialize(legacy)
  new Festival(legacy)
  new Operations(legacy)
  legacy.prepare('INSERT INTO people(name,invite,session,expires) VALUES(?,?,?,?)').run('test','test-invite','test-session',Date.now()+60000)
  legacy.prepare('INSERT INTO memories(id,title,story) VALUES(?,?,?)').run(1,'test','test')
  legacy.close()
  const fresh=worldDatabasePath(old,classLaunchOrigin,false)
  assert.notEqual(fresh,old)
  assert.equal(worldDatabasePath(old,classLaunchOrigin,false),fresh)
  assert.equal(worldDatabasePath(old,classLaunchOrigin,true),old)
  assert.equal(worldDatabasePath(old,'http://127.0.0.1:3000',false),old)
  assert.equal(worldDatabasePath(':memory:',classLaunchOrigin,false),':memory:')
  let db=new DatabaseSync(fresh)
  initialize(db);new Festival(db);new Operations(db)
  for(const table of ['people','memories','letters','wall','votes','trophies','account_recovery','audit_log']) {
    const row=db.prepare('SELECT COUNT(*) AS n FROM '+table).get()
    assert.equal(row.n,0,table+' must start empty')
  }
  db.prepare('INSERT INTO people(name,invite,session,expires) VALUES(?,?,?,?)').run('real','real-invite','real-session',Date.now()+60000)
  db.close()
  db=new DatabaseSync(worldDatabasePath(old,classLaunchOrigin,false))
  initialize(db);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM people').get().n,1)
  db.close()
  db=new DatabaseSync(old,{readOnly:true})
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM people').get().n,1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM memories').get().n,1)
  db.close()
})
