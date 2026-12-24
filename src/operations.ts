import type { DatabaseSync } from 'node:sqlite'
import { validText } from './festival-server.ts'

export type Role = 'PLAYER' | 'SUPER_ADMIN' | 'OPERATOR' | 'SPECTATOR'
export type StaffView = {
  role: Role
  watching: boolean
  connected: number[]
  latency: number | null
  cpu: number | null
  rss: number
  roles: { id: number; role: Role }[]
  sanctions: { target: number; actor: number; kind: string; reason: string; started: number; expires: number | null; revoked: number | null }[]
  audit: { id: number; actor: number; target: number | null; command: string; reason: string; at: number; failure: string | null }[]
}

const MAX_OPERATORS = 5

export class Operations {
  db: DatabaseSync
  constructor(db: DatabaseSync, superAdminInvite: string | null = null) {
    this.db = db
    this.superAdminInvite = superAdminInvite
    db.exec(`CREATE TABLE IF NOT EXISTS staff(id INTEGER PRIMARY KEY REFERENCES people, role TEXT CHECK(role IN ('OPERATOR','SPECTATOR')));
      CREATE TABLE IF NOT EXISTS sanctions(id INTEGER PRIMARY KEY, target INTEGER REFERENCES people, actor INTEGER REFERENCES people,
        kind TEXT, reason TEXT, started INTEGER, expires INTEGER, revoked INTEGER, revoked_by INTEGER REFERENCES people);
      CREATE INDEX IF NOT EXISTS sanction_target ON sanctions(target,kind,revoked);
      CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY, actor INTEGER, target INTEGER, command TEXT, reason TEXT, at INTEGER, failure TEXT);`)
  }
  private superAdminInvite: string | null

  role(id: number): Role {
    const value = this.db.prepare('SELECT role FROM staff WHERE id=?').get(id)?.role
    return value === 'OPERATOR' || value === 'SPECTATOR' ? value : 'PLAYER'
  }

  active(id: number, kind: 'ban' | 'mute') {
    return this.db.prepare(`SELECT expires FROM sanctions WHERE target=? AND kind=? AND revoked IS NULL
      AND (expires IS NULL OR expires>?)`).get(id, kind, Date.now())
  }

  log(actor: number, command: string, target: number | null, reason: string, failure: string | null) {
    this.db.prepare('INSERT INTO audit_log(actor,command,target,reason,at,failure) VALUES(?,?,?,?,?,?)')
      .run(actor, command, target, reason, Date.now(), failure)
  }

  manage(actor: number, role: Role, target: number, targetRole: Role, m: Record<string, unknown>, connected: boolean) {
    const { action, reason, minutes } = m
    const now = Date.now()
    if (actor === target || targetRole === 'SUPER_ADMIN' || !validText(reason, 140) ||
        (role !== 'SUPER_ADMIN' && (role !== 'OPERATOR' || targetRole !== 'PLAYER')))
      return '대상 권한과 사유를 확인하세요.'
    if (action === 'role' && role === 'SUPER_ADMIN') {
      if (m.value === 'PLAYER') this.db.prepare('DELETE FROM staff WHERE id=?').run(target)
      else if (m.value === 'OPERATOR' || m.value === 'SPECTATOR') {
        if (this.active(target, 'ban')) return '제재 중인 참가자입니다.'
        if (m.value === 'OPERATOR' && targetRole !== 'OPERATOR') {
          const operators = Number(this.db.prepare("SELECT COUNT(*) n FROM staff WHERE role='OPERATOR'").get()?.n)
          const superAdmins = this.superAdminInvite
            ? Number(this.db.prepare('SELECT COUNT(*) n FROM people WHERE invite=?').get(this.superAdminInvite)?.n)
            : 0
          if (operators + superAdmins >= MAX_OPERATORS)
            return '운영자는 총관리자를 포함해 최대 5명까지 지정할 수 있습니다.'
        }
        this.db.prepare('INSERT OR REPLACE INTO staff VALUES(?,?)').run(target, m.value)
      } else return '역할을 확인하세요.'
      return true
    }
    if (action === 'unban' || action === 'unmute') {
      if (action === 'unban' && role !== 'SUPER_ADMIN') return '총관리자만 해제할 수 있습니다.'
      const result = this.db.prepare(`UPDATE sanctions SET revoked=?,revoked_by=? WHERE target=? AND kind=?
        AND revoked IS NULL AND (expires IS NULL OR expires>?)`).run(now, actor, target, action.slice(2), now)
      return result.changes ? true : '활성 제재가 없습니다.'
    }
    let expires: number | null = now
    if (action === 'ban' || action === 'mute') {
      if (this.active(target, action)) return '이미 적용된 제재입니다.'
      if (action === 'ban' && role !== 'SUPER_ADMIN') return '총관리자만 차단할 수 있습니다.'
      if (minutes === 0 && action === 'ban' && m.confirm === target) expires = null
      else if (typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 1 && minutes <= 10080)
        expires = now + minutes * 60000
      else return '기간 또는 영구 차단 확인이 필요합니다.'
    } else if (!connected || (action !== 'warn' && action !== 'kick' && action !== 'spawn')) return '접속 상태와 명령을 확인하세요.'
    this.db.prepare('INSERT INTO sanctions(target,actor,kind,reason,started,expires) VALUES(?,?,?,?,?,?)')
      .run(target, actor, action, reason.trim(), now, expires)
    return true
  }

  dashboard() {
    return {
      roles: this.db.prepare('SELECT * FROM staff').all(),
      sanctions: this.db.prepare(`SELECT * FROM sanctions WHERE id IN (SELECT id FROM sanctions ORDER BY id DESC LIMIT 60)
        OR (revoked IS NULL AND (expires IS NULL OR expires>?)) ORDER BY id DESC`).all(Date.now()),
      audit: this.db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 60').all(),
    }
  }
}
