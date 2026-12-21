import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initialize } from '../src/database.ts'
import { Festival } from '../src/festival-server.ts'
import { letterCommand, letterRecords, letterReports } from '../src/letters.ts'
import { ORNAMENTS, ornamentColors } from '../src/world.ts'

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  initialize(db)
  for (let i = 1; i <= 26; i++) db.prepare('INSERT INTO people(id,name) VALUES(?,?)').run(i, '친구' + i)
  db.exec("INSERT INTO letters VALUES(1,6,'이전 편지')")
  const festival = new Festival(db)
  return { db, festival }
}

test('legacy ornaments, 26 stable slots, drafts and private letters remain isolated through edits and release', t => {
  const { db } = fixture(t)
  const send = (id, fields) => letterCommand(db, id, false, { type: 'letter', index: 6, ...fields }, false)
  const locked = id => letterRecords(db, false)(id)
  assert.equal(locked(1).letters[0].message, '이전 편지')
  assert.ok(ornamentColors[locked(1).letters[0].color])
  for (let id = 2; id <= 26; id++) {
    assert.ok(ORNAMENTS[id - 1])
    assert.equal(send(id, { message: '첫 편지', color: 3 }), true)
  }
  assert.equal(send(2, { action: 'draft', message: '공개 초안' }), true)
  assert.equal(send(2, { action: 'draft', recipient: 3, message: '개인 초안' }), true)
  assert.equal(locked(2).drafts.length, 2)
  assert.equal(locked(2).letters[1].message, '첫 편지')
  assert.equal(locked(2).drafts[0].color, 3)
  for (const message of ['비밀', '수정', '수정'])
    assert.equal(send(2, { action: 'seal', recipient: 3, message }), true)
  assert.equal(locked(2).drafts.length, 1)
  assert.equal(locked(2).direct.length, 1)
  assert.equal(locked(2).direct[0].message, '수정')
  assert.equal(locked(1).letters.length, 26)
  assert.equal(locked(2).letters[0].message, undefined)
  for (const id of [1, 3]) {
    assert.equal(locked(id).letters[1].message, undefined)
    assert.deepEqual(locked(id).direct, [])
    assert.deepEqual(locked(id).drafts, [])
  }
  assert.equal(send(2, { message: '수정 공개' }), true)
  new Festival(db)
  const mail = letterRecords(db, true)
  assert.equal(mail(1).letters[1].color, 3)
  assert.equal(mail(1).letters[1].message, '수정 공개')
  assert.equal(mail(1).direct.length, 0)
  assert.equal(mail(3).direct[0].message, '수정')
  assert.equal(mail(3, false).direct.length, 0)
  assert.ok(mail(3, false).letters.every(l => !l.message))
  assert.equal(mail(2).drafts.length, 0)
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(), undefined)
})

test('only recipients may report delivered versions and staff may review only pending reports', t => {
  const { db, festival } = fixture(t)
  const direct = { type: 'letter', action: 'seal', index: 2, recipient: 3, message: '받은 내용' }
  const report = { ...direct, action: 'report', index: 2 }
  const admin = { type: 'admin', action: 'reviewLetter', index: 1 }
  for (const bad of [{ recipient: 0.5 }, { recipient: 2 }, { recipient: 40 }, { message: 'x'.repeat(501) },
    { message: ' ' }, { index: -1 }, { color: 5 }, { action: 'bogus' }])
    assert.equal(typeof letterCommand(db, 2, false, { ...direct, ...bad }, false), 'string')
  assert.equal(letterCommand(db, 2, false, direct, false), true)
  assert.equal(typeof letterCommand(db, 3, false, report, false), 'string')
  assert.equal(typeof letterCommand(db, 4, false, report, true), 'string')
  assert.equal(typeof letterCommand(db, 3, false, { ...report, message: '다른 내용' }, true), 'string')
  assert.deepEqual(letterReports(db), [])
  assert.equal(typeof letterCommand(db, 1, true, admin, true), 'string')
  assert.equal(letterCommand(db, 3, false, report, true), true)
  assert.equal(typeof letterCommand(db, 3, false, report, true), 'string')
  assert.equal(letterReports(db).length, 1)
  assert.ok(!JSON.stringify(festival.view(Date.now())(1, true)).includes(direct.message))
  assert.equal(typeof letterCommand(db, 3, false, admin, true), 'string')
  assert.deepEqual(letterCommand(db, 1, true, admin, true), { review: direct.message })
  assert.equal(letterCommand(db, 1, true, { ...admin, action: 'deleteLetter' }, true), true)
  assert.deepEqual(letterRecords(db, true)(3).direct, [])
  assert.equal(typeof letterCommand(db, 1, true, admin, true), 'string')
  assert.equal(db.prepare('SELECT message FROM direct_letters').get().message, direct.message)
})

test('the SQLite file restores drafts, private mail and release state after reopening', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ornament-test-'))
  const path = join(dir, 'festival.sqlite')
  let db = new DatabaseSync(path)
  t.after(() => {
    if (db.isOpen) db.close()
    rmSync(dir, { recursive: true })
  })
  initialize(db)
  db.exec("INSERT INTO people(id,name) VALUES(1,'하나'),(2,'둘')")
  const festival = new Festival(db)
  const fields = { type: 'letter', recipient: 2, index: 5, color: 1 }
  assert.equal(letterCommand(db, 1, false, { ...fields, message: '봉인한 편지' }, false), true)
  assert.equal(letterCommand(db, 1, false, { ...fields, action: 'draft', message: '수정 초안' }, false), true)
  const pose = { id: 1, x: 0, y: 0, z: 0, yaw: 0, state: 'idle' }
  assert.equal(festival.command(pose, true, { type: 'admin', action: 'unlock', value: 'open' }, Date.now(), [], () => {}), true)
  db.close()
  db = new DatabaseSync(path)
  initialize(db)
  const mail = letterRecords(db, new Festival(db).unlocked)
  assert.equal(mail(2).direct[0].message, '봉인한 편지')
  assert.equal(mail(2).direct[0].color, 1)
  assert.deepEqual(mail(2).drafts, [])
  assert.equal(mail(1).drafts[0].message, '수정 초안')
})
