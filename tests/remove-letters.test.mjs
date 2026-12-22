import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/database.ts'
import { initializeLetters } from '../src/letters.ts'

const run = (...a) => execFileSync(process.execPath, ['scripts/remove-letters.mjs', ...a], { encoding: 'utf8' })
test('letter removal: preview changes nothing; apply backs up, deletes only matches and logs without text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'letters-')), file = join(dir, 'game.sqlite')
  const db = new DatabaseSync(file)
  initialize(db); initializeLetters(db)
  db.exec("INSERT INTO people (name) VALUES ('A'),('B'),('C')")
  db.exec("INSERT INTO letters(id,icon,message) VALUES (1,0,'안녕 메리 크리스마스'),(2,1,'지랄의 자브레자브레 나쁜 글')")
  db.exec("INSERT INTO direct_letters(id,recipient,icon,color,message) VALUES (3,1,0,0,'따뜻한 편지'),(2,3,0,0,'자브레 개인 편지')")
  db.exec("INSERT INTO letter_drafts(id,recipient,icon,color,message) VALUES (2,0,0,0,'지랄 임시저장')")
  db.close()
  const preview = run('--db', file, '지랄', '자브레')
  assert.match(preview, /3건 일치/)
  assert.match(preview, /미리보기/)
  assert.ok(!readdirSync(dir).some(f => f.includes('.bak-')), 'preview creates no backup')
  const count = () => { const d = new DatabaseSync(file); const n = [d.prepare('SELECT COUNT(*) n FROM letters').get().n, d.prepare('SELECT COUNT(*) n FROM direct_letters').get().n, d.prepare('SELECT COUNT(*) n FROM letter_drafts').get().n]; d.close(); return n }
  assert.deepEqual(count(), [2, 2, 1])
  const out = run('--db', file, '--apply', '지랄', '자브레')
  assert.match(out, /삭제 완료/)
  assert.deepEqual(count(), [1, 1, 0], 'only matching rows are removed')
  const d = new DatabaseSync(file)
  assert.equal(d.prepare('SELECT message FROM letters').get().message, '안녕 메리 크리스마스')
  assert.equal(d.prepare('SELECT message FROM direct_letters').get().message, '따뜻한 편지')
  const log = d.prepare("SELECT command,reason FROM audit_log WHERE command='purgeLetters'").all()
  assert.equal(log.length, 3)
  assert.ok(!JSON.stringify(log).includes('자브레자브레'), 'audit log holds no letter text')
  d.close()
  const backup = readdirSync(dir).find(f => f.includes('.bak-'))
  assert.ok(backup && existsSync(join(dir, backup)))
  const b = new DatabaseSync(join(dir, backup), { readOnly: true })
  assert.equal(b.prepare('SELECT COUNT(*) n FROM letters').get().n, 2, 'backup still has the original rows')
  b.close()
  assert.match(run('--db', file, '존재하지않는말'), /0건 일치/)
})
