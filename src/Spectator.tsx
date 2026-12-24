'use client'
import { useState } from 'react'
import type { StaffView } from './operations'
import { input, type ViewMode } from './input'
import type { Records } from './world'
import { games } from './festival'

export const modes = {
  free: '자유 카메라', first: '1인칭', third: '3인칭', vehicle: '차량 추적',
  train: '열차 외부', cabin: '객차 내부', event: '행사장',
}

export function Spectator({ people, online, watch, exit, manage, logout, locked }: {
  people: Records['people']; online: number[]
  watch: (mode: ViewMode, id?: number, car?: number) => void
  exit: () => void; manage: () => void; logout: () => void; locked: boolean
}) {
  const { mode, target, car } = input.camera
  return <nav className="spectator" aria-label="3D 관전">
    <select aria-label="관전 대상" value={target} onChange={e => watch('third', Number(e.target.value))}>
      <option disabled value={0}>참가자 선택</option>
      {people.filter(p => online.includes(p.id)).map(p => <option key={p.id} value={p.id}>{p.name} · {input.poses.get(p.id)?.state}</option>)}
    </select>
    {Object.entries(modes).map(([key, title]) => <button key={key} aria-pressed={mode === key}
      disabled={['first','third','vehicle'].includes(key) && !target}
      onClick={() => watch(key as ViewMode, target)}>{title}</button>)}
    {mode === 'cabin' && [1,2,3].map(n => <button key={n} aria-pressed={car === n} onClick={() => watch('cabin', target, n)}>{n}호차</button>)}
    {mode === 'event' && <select aria-label="관전 장소" value={input.camera.event} onChange={e => {
      input.camera.event = e.target.value
      watch('event', target)
    }}>
      <option value="">현재 행사</option>
      {Object.entries({...games, awards:'시상식'}).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
    </select>}
    {!locked && <><button onClick={manage}>운영 H</button><button onClick={exit}>관전 종료</button></>}
    <button onClick={logout}>로그아웃</button>
  </nav>
}

const labels: Record<string, string> = { warn: '경고', spawn: '광장 복귀', kick: '퇴장', mute: '채팅 제한', unmute: '채팅 허용',
  ban: '차단', unban: '차단 해제', removeChat: '채팅 삭제', role: '역할 변경' }
const stamp = (ms: number) => new Date(ms).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'})
export function OperationsPanel({ staff, people, online, send, watch, now, self }: {
  staff: StaffView; people: Records['people']; online: number[]; send: (data: object) => void
  watch: (mode: ViewMode, id?: number) => void; now: number; self: number
}) {
  const [query, setQuery] = useState('')
  const [player, setPlayer] = useState(input.camera.target)
  const [action, setAction] = useState('warn')
  const root = staff.role === 'SUPER_ADMIN'
  const active = staff.sanctions.filter(s => !s.revoked && (!s.expires || s.expires > now))
  const name = (id: number) => people.find(p => p.id === id)?.name
  const list = people.filter(p => p.id !== self && p.name.toLowerCase().includes(query.trim().toLowerCase()))
  const target = list.find(p => p.id === player)?.id ?? list[0]?.id
  const onlineTarget = !!target && online.includes(target)
  return <section className="operations">
    <h2>현장 운영 · {staff.connected.length}명 연결</h2>
    <p>{staff.role} · RTT {staff.latency === null ? 'UNAVAILABLE' : staff.latency + ' ms'} · CPU {staff.cpu}% · RSS {staff.rss} MiB · 활성 제재 {active.length}건</p>
    <button onClick={() => watch('free')}>3D 자유 관전</button>
    <details open>
      <summary>참가자와 제재</summary>
      <label>참가자 검색<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
      {!target ? <p>대상 없음</p> : <>
        <select aria-label="운영 대상" value={target} onChange={e => setPlayer(Number(e.target.value))}>
          {list.map(p => <option key={p.id} value={p.id}>{staff.connected.includes(p.id) ? '●' : '○'} {p.name} #{p.id} {staff.roles.find(r => r.id === p.id)?.role}</option>)}
        </select>
        <button disabled={!onlineTarget} onClick={() => watch('first', target)}>1인칭 관전</button>
        <button disabled={!onlineTarget} onClick={() => watch('third', target)}>3인칭 관전</button>
        <form key={target} onSubmit={e => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const minutes = Number(data.get('minutes'))
          const permanent = action === 'ban' && minutes === 0
          if (permanent && !confirm(name(target) + ' 참가자를 영구 차단할까요?')) return
          send({ type: action === 'removeChat' ? 'admin' : 'manage', action, target,
            value: data.get('role'), minutes, confirm: permanent ? target : undefined, reason: data.get('reason') })
        }}>
          <label>조치<select value={action} onChange={e => setAction(e.target.value)}>
            {Object.entries(labels).filter(([key]) => root || !['role','ban','unban'].includes(key))
              .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {action === 'role' && <>
            <label>역할<select name="role"><option>PLAYER</option><option>SPECTATOR</option><option>OPERATOR</option></select></label>
            <p>운영자는 총관리자를 포함해 최대 5명까지 지정할 수 있습니다.</p>
          </>}
          {(action === 'ban' || action === 'mute') && <label>기간 (분){action === 'ban' && ' · 0은 영구 차단'}
            <input name="minutes" type="number" required min={action === 'ban' ? 0 : 1} max={10080} defaultValue={10} /></label>}
          <label>사유<input name="reason" required maxLength={140} /></label>
          <button>{name(target)} · {labels[action]} 적용</button>
        </form>
        {staff.sanctions.filter(s => s.target === target).map((s,i) => <p key={i}>
          {stamp(s.started)} · {labels[s.kind]} · {s.reason} · {s.revoked ? '해제' : !s.expires ? '영구' : s.expires > now ? stamp(s.expires) + '까지' : '종료'}
        </p>)}
      </>}
    </details>
    <details><summary>운영 감사 로그 · 최근 60건</summary>
      {staff.audit.length ? staff.audit.map(a => <p key={a.id}>#{a.id} · {stamp(a.at)} · {name(a.actor)} → {a.target ? name(a.target) : '행사'} · {a.command} · {a.failure ?? '성공'} {a.reason}</p>) : <p>기록 없음</p>}
    </details>
  </section>
}
