// Remove letters whose text contains any given term (public letters, personal letters, drafts and reports).
// Safe by default: without --apply it only lists matches. With --apply it first writes a full backup next to the DB.
//   node scripts/remove-letters.mjs --db /data/game.sqlite 지랄 자브레            (preview)
//   node scripts/remove-letters.mjs --db /data/game.sqlite --apply 지랄 자브레    (backup + delete)
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'

const args = process.argv.slice(2)
const dbIndex = args.indexOf('--db')
const path = dbIndex >= 0 ? args[dbIndex + 1] : process.env.GAME_DB
const apply = args.includes('--apply')
const terms = args.filter((a, i) => !a.startsWith('--') && i !== dbIndex + 1)
if (!path || !terms.length) { console.error('usage: node scripts/remove-letters.mjs --db <file> [--apply] <term>...'); process.exit(2) }
if (!existsSync(path)) { console.error('database file not found: ' + path); process.exit(2) }

const db = new DatabaseSync(path)
const like = col => terms.map(() => `${col} LIKE ? ESCAPE '\\'`).join(' OR ')
const params = terms.map(t => '%' + t.replace(/[\\%_]/g, c => '\\' + c) + '%')
const snippet = (text, term) => {
  const i = text.indexOf(term)
  return (i > 8 ? '…' : '') + text.slice(Math.max(0, i - 8), i + term.length + 8) + (i + term.length + 8 < text.length ? '…' : '')
}
const targets = [
  { table: 'letters', key: 'id', cols: 'id author,NULL recipient', where: 'message', label: '공개 편지' },
  { table: 'direct_letters', key: 'id,recipient', cols: 'id author,recipient', where: 'message', label: '개인 편지' },
  { table: 'letter_drafts', key: 'id,recipient', cols: 'id author,recipient', where: 'message', label: '임시 저장' },
  { table: 'letter_reports', key: 'id', cols: 'author,recipient', where: 'message', label: '신고 기록' },
].filter(t => db.prepare("SELECT 1 FROM sqlite_schema WHERE name=?").get(t.table))

const found = []
for (const t of targets) {
  const rows = db.prepare(`SELECT ${t.cols},message FROM ${t.table} WHERE ${like(t.where)}`).all(...params)
  for (const r of rows) {
    const term = terms.find(x => String(r.message).includes(x)) ?? terms[0]
    found.push({ ...t, author: r.author, recipient: r.recipient, text: String(r.message), term })
    console.log(`${apply ? 'DELETE' : 'MATCH '} ${t.label} · 작성자 ${r.author}${r.recipient ? ' → ' + r.recipient : ''} · ${snippet(String(r.message), term)}`)
  }
}
console.log(`${found.length}건 일치 (${terms.join(', ')})`)
if (!apply || !found.length) { if (!apply) console.log('미리보기만 실행했습니다. 삭제하려면 --apply 를 붙이세요.'); process.exit(0) }

const backup = `${path}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
db.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`)
console.log('백업 생성: ' + backup)
db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE')
try {
  db.exec('CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY, actor INTEGER, target INTEGER, command TEXT, reason TEXT, at INTEGER, failure TEXT)')
  for (const t of targets) db.prepare(`DELETE FROM ${t.table} WHERE ${like(t.where)}`).run(...params)
  const log = db.prepare('INSERT INTO audit_log(actor,command,target,reason,at,failure) VALUES(0,?,?,?,?,NULL)')
  for (const f of found) log.run('purgeLetters', f.author, `${f.label}: ${terms.length}개 검색어`, Date.now()) // no letter text in the log
  db.exec('COMMIT')
} catch (error) {
  db.exec('ROLLBACK')
  throw error
}
console.log('삭제 완료')
