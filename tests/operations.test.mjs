import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { Operations } from '../src/operations.ts'

test('operator promotions are limited to five accounts including the super admin', () => {
  const db = new DatabaseSync(':memory:')
  initialize(db)
  const superAdminInvite = 'super-admin-invite'
  const addPerson = db.prepare('INSERT INTO people(name,invite,expires) VALUES(?,?,?)')
  addPerson.run('총관리자', superAdminInvite, 0)
  for (let id = 1; id <= 5; id++) addPerson.run(`참가자${id}`, `invite-${id}`, 0)

  const operations = new Operations(db, superAdminInvite)
  const promote = target => operations.manage(1, 'SUPER_ADMIN', target, 'PLAYER',
    { action: 'role', value: 'OPERATOR', reason: '운영 지원' }, false)
  for (let target = 2; target <= 5; target++) assert.equal(promote(target), true)
  assert.equal(promote(6), '운영자는 총관리자를 포함해 최대 5명까지 지정할 수 있습니다.')
  assert.equal(operations.manage(1, 'SUPER_ADMIN', 2, 'OPERATOR',
    { action: 'role', value: 'PLAYER', reason: '운영 종료' }, false), true)
  assert.equal(promote(6), true)
  db.close()
})
