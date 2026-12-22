import type { DatabaseSync, SQLOutputValue } from 'node:sqlite'
import { validText } from './festival-server.ts'
import { ornamentColors, ornaments, type Letter } from './world.ts'

export function initializeLetters(db: DatabaseSync) {
  // Keep the original public letters table intact, including its three-column insert contract.
  db.exec(`CREATE TABLE IF NOT EXISTS letter_colors(
      id INTEGER PRIMARY KEY REFERENCES letters ON DELETE CASCADE, color INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS direct_letters(
      id INTEGER NOT NULL REFERENCES people, recipient INTEGER NOT NULL REFERENCES people CHECK(recipient>0),
      icon INTEGER NOT NULL, color INTEGER NOT NULL, message TEXT NOT NULL,
      PRIMARY KEY(id,recipient));
    CREATE TABLE IF NOT EXISTS letter_drafts(
      id INTEGER NOT NULL REFERENCES people, recipient INTEGER NOT NULL, icon INTEGER NOT NULL, color INTEGER NOT NULL, message TEXT NOT NULL,
      PRIMARY KEY(id,recipient));
    CREATE TABLE IF NOT EXISTS letter_reports(
      id INTEGER PRIMARY KEY, author INTEGER REFERENCES people, recipient INTEGER NOT NULL, reporter INTEGER REFERENCES people,
      message TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', UNIQUE(author,recipient,reporter,message));
    CREATE VIEW IF NOT EXISTS festival_letters AS
      SELECT id,0 recipient,icon,COALESCE(color, icon % ${ornamentColors.length}) color,message
      FROM letters LEFT JOIN letter_colors USING(id)
      UNION ALL SELECT id,recipient,icon,color,message FROM direct_letters;`)
}

const visible = `SELECT * FROM festival_letters l WHERE NOT EXISTS (
  SELECT 1 FROM letter_reports r WHERE r.state='hidden' AND r.author=l.id AND r.recipient=l.recipient AND r.message=l.message)`

export function letterRecords(db: DatabaseSync, unlocked: boolean) {
  const isLetter = (r: Record<string, SQLOutputValue>): r is Letter =>
    integer(r.id) && integer(r.recipient) && integer(r.icon) && integer(r.color) && typeof r.message === 'string'
  const all = db.prepare(visible + ' ORDER BY id,recipient').all().filter(isLetter)
  const tree = all.filter(l => l.recipient === 0)
  const direct = all.filter(l => l.recipient > 0)
  const drafts = db.prepare('SELECT * FROM letter_drafts').all().filter(isLetter)
  return (id: number, participant = true) => ({
    unlocked,
    letters: unlocked && participant ? tree : tree.map(l => participant && l.id === id
      ? l : { id: l.id, icon: l.icon, color: l.color, recipient: 0 }),
    direct: participant ? direct.filter(l => l.id === id || (unlocked && l.recipient === id)) : [],
    drafts: participant ? drafts.filter(l => l.id === id) : [],
  })
}

export function letterReports(db: DatabaseSync) {
  return db.prepare("SELECT id,author,recipient FROM letter_reports WHERE state='pending' ORDER BY id").all()
    .map(r => ({ id: Number(r.id), author: Number(r.author), text: r.recipient ? '신고된 개인 편지' : '신고된 공개 편지' }))
}

const invalid = '편지 내용과 받는 친구를 확인해 주세요.'
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

export function letterCommand(db: DatabaseSync, id: number, admin: boolean, m: Record<string, unknown>, unlocked: boolean):
  true | string | { review: string } {
  const { type, action, index, message, recipient = 0 } = m
  if (type === 'admin') {
    if (!admin || !integer(index)) return invalid
    if (action === 'reviewLetter') {
      const row = db.prepare("SELECT message FROM letter_reports WHERE id=? AND state='pending'").get(index)
      return row ? { review: String(row.message) } : invalid
    }
    if (action !== 'deleteLetter' && action !== 'dismissLetter') return invalid
    return db.prepare("UPDATE letter_reports SET state=? WHERE id=? AND state='pending'")
      .run(action === 'deleteLetter' ? 'hidden' : 'dismissed', index).changes ? true : invalid
  }
  if (type !== 'letter' || !integer(index) || !integer(recipient) || !validText(message, 500)) return invalid
  if (action === 'report') {
    if (!unlocked || id === index || (recipient && recipient !== id)) return invalid
    // A report covers exactly the visible version, never a later edit or another recipient's letter.
    return db.prepare(`INSERT OR IGNORE INTO letter_reports(author,recipient,reporter,message)
      SELECT id,recipient,?,message FROM (${visible}) WHERE id=? AND recipient=? AND message=?`)
      .run(id, index, recipient, message).changes ? true : invalid
  }
  if (action !== undefined && action !== 'draft' && action !== 'seal') return invalid
  if (!ornaments[index] || recipient === id ||
      (recipient && !db.prepare('SELECT 1 FROM people WHERE id=?').get(recipient))) return invalid
  const color = m.color === undefined
    ? db.prepare('SELECT color FROM festival_letters WHERE id=? AND recipient=?').get(id, recipient)?.color
      ?? index % ornamentColors.length
    : m.color
  if (!integer(color) || !ornamentColors[color]) return invalid
  if (action === 'draft') {
    db.prepare('INSERT OR REPLACE INTO letter_drafts VALUES(?,?,?,?,?)').run(id, recipient, index, color, message)
    return true
  }
  if (db.prepare("SELECT 1 FROM letter_reports WHERE state='hidden' AND author=? AND recipient=? AND message=?")
    .get(id, recipient, message.trim())) return '숨김 처리된 메시지입니다.'
  db.exec('SAVEPOINT seal')
  try {
    if (recipient) {
      db.prepare('INSERT OR REPLACE INTO direct_letters VALUES(?,?,?,?,?)').run(id, recipient, index, color, message.trim())
    } else {
      db.prepare(`INSERT INTO letters(id, icon, message) VALUES(?,?,?) ON CONFLICT(id)
        DO UPDATE SET icon=excluded.icon,message=excluded.message`).run(id, index, message.trim())
      db.prepare('INSERT OR REPLACE INTO letter_colors VALUES(?,?)').run(id, color)
    }
    db.prepare('DELETE FROM letter_drafts WHERE id=? AND recipient=?').run(id, recipient)
    db.exec('RELEASE seal')
  } catch (error) {
    db.exec('ROLLBACK TO seal; RELEASE seal')
    throw error
  }
  return true
}
