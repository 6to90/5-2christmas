'use client'
import { useState } from 'react'
import { input } from './input'

type Send = (m: object) => void
// Staff tools: every switch that changes game state is checked by the server (role, vehicle/train/match restrictions)
// and recorded in the audit log. ESP only draws information every client already receives.
export function AdminTools({ send, online, name, self }: { send: Send; online: number[]; name: (id: number) => string; self: number }) {
  const [esp, setEsp] = useState(input.esp)
  const [fly, setFly] = useState(input.fly)
  const [assist, setAssist] = useState(input.assist)
  const [speed, setSpeed] = useState(1)
  const [target, setTarget] = useState(0)
  const admin = (action: string, extra: object = {}) => send({ type: 'admin', action, ...extra })
  return <section aria-label="관리자 도구">
    <h3>관리자 도구</h3>
    <label className="choice"><input type="checkbox" checked={esp} onChange={e => { input.esp = e.target.checked; setEsp(e.target.checked) }} />ESP · 모든 참가자 이름·거리·상태를 벽 너머로 표시</label>
    <label className="choice"><input type="checkbox" checked={fly} onChange={e => { input.fly = e.target.checked; setFly(e.target.checked); admin('fly', { value: e.target.checked }) }} />비행 · Space 상승, Ctrl/C 하강, Shift 고속 (벽 통과)</label>
    <label>이동 속도
      <select value={speed} onChange={e => { const v = Number(e.target.value); setSpeed(v); admin('speed', { value: v }) }}>
        <option value={1}>1배</option><option value={2}>2배</option><option value={3}>3배</option></select></label>
    <label className="choice"><input type="checkbox" checked={assist} onChange={e => { input.assist = e.target.checked; setAssist(e.target.checked) }} />에임봇 · 관리자끼리만 하는 테스트 경기에서만 작동 (일반 참가자가 있으면 서버가 거부)</label>
    <label>순간이동
      <select value={target} onChange={e => setTarget(Number(e.target.value))}>
        <option value={0}>참가자 선택</option>
        {online.filter(i => i !== self).map(i => <option key={i} value={i}>{name(i)}</option>)}</select></label>
    <button disabled={!target} onClick={() => admin('teleport', { target })}>선택한 참가자 옆으로 이동</button>
  </section>
}
