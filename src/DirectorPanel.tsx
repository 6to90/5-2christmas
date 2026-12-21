'use client'
import { useState } from 'react'
import { itinerary, program, type FestivalView, type Step } from './festival'
import type { Records } from './world'

type Control = (action: string, fields?: object) => void
const phases = {
  draft: '일정 초안', ready: '시작 대기', scheduled: '예약됨', running: '진행 중',
  paused: '일시정지', completed: '종료', cancelled: '취소',
}
const kst = (time: number) => new Date(time + 9 * 3600000).toISOString().slice(0, 16)
const epoch = (time: string) => Date.parse(time + '+09:00')
const hhmm = (seconds: number) => Math.floor(seconds / 60) + '분 ' + seconds % 60 + '초'

export function Schedule({ view, travel }: { view: FestivalView; travel: (place: number) => void }) {
  const d = view.director
  const active = d.steps[d.index]
  let at = d.starts
  return <>
    <h3>{d.rehearsal && '리허설 · '}{phases[d.phase]}{active && ' · ' + active.title}</h3>
    {d.announcement && <p role="status">공지 · {d.announcement}</p>}
    {d.ends > 0 && <p>남은 시간 {hhmm(Math.max(0, Math.ceil((d.ends - (d.pausedAt || view.now)) / 1000)))}</p>}
    {d.notice && <button onClick={() => travel(d.place)}>{d.notice} · 장소로 이동</button>}
    <details>
      <summary>{d.index >= 0 && d.steps[d.index + 1] ? '다음 · ' + d.steps[d.index + 1].title : '전체 일정'} (KST)</summary>
      {d.steps.map((step, i) => {
        const start = i === d.index ? d.started : at
        at = i === d.index ? d.ends : start + step.seconds * 1000
        return <p key={i}>{i === d.index && '▶ '}{d.starts > 0 && kst(start).slice(5).replace('T', ' ') + ' · '}
          {step.title} · {hhmm(step.seconds)}</p>
      })}
    </details>
  </>
}

function ScheduleEditor({ view, direct }: { view: FestivalView; direct: Control }) {
  const d = view.director
  const [steps, setSteps] = useState(d.steps)
  const [starts, setStarts] = useState(d.starts > view.now ? kst(d.starts) : '')
  function edit(i: number, fields: Partial<Step>) {
    setSteps(steps.map((s, j) => j === i ? { ...s, ...fields } : s))
  }
  function move(i: number, target: number) {
    const list = steps.slice()
    list.splice(target, 0, ...list.splice(i, 1))
    setSteps(list)
  }
  return <details>
    <summary>행사 일정 만들기 · 편집</summary>
    <form onSubmit={e => {
      e.preventDefault()
      const automatic = new FormData(e.currentTarget).has('automatic')
      direct('save', { steps, starts: starts ? epoch(starts) : 0, automatic })
    }}>
      <label>시작 시각 (한국 시간, 비워 두면 직접 시작)
        <input type="datetime-local" value={starts} min={kst(view.now + 60000)} onChange={e => setStarts(e.target.value)} />
      </label>
      <label className="choice"><input type="checkbox" name="automatic" defaultChecked={d.automatic} />
        예약 시각에 시작하고 각 순서를 자동으로 진행</label>
      <p>자동 진행은 투표 마감과 시상식, 편지 공개를 포함해요. 필요한 경우 공개를 미리 보류하세요.</p>
      <button type="button" onClick={() => {
        setSteps(itinerary)
        setStarts(kst(view.now + (kst(view.now).slice(11) >= '19:00' ? 86400000 : 0)).slice(0, 10) + 'T19:00')
      }}>19시 기본 일정 불러오기</button>
      {steps.map((s, i) => <article key={i}>
        <label>{i + 1}. 진행 내용<select value={s.kind} onChange={e => {
          const kind = e.target.value as Step['kind']
          edit(i, { kind, title: program[kind] })
        }}>{Object.entries(program).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
        <label>표시 이름<input maxLength={32} required value={s.title} onChange={e => edit(i, { title: e.target.value })} /></label>
        <label>진행 시간 (초)<input type="number" min={10} max={86400} required value={s.seconds || ''}
          onChange={e => edit(i, { seconds: Number(e.target.value) })} /></label>
        <button type="button" disabled={!i} onClick={() => move(i, i - 1)}>위로</button>
        <button type="button" disabled={i === steps.length - 1} onClick={() => move(i, i + 1)}>아래로</button>
        <button type="button" disabled={steps.length === 1} onClick={() => setSteps(steps.filter((_, j) => i !== j))}>삭제</button>
      </article>)}
      <button type="button" disabled={steps.length >= 32} onClick={() => setSteps([...steps, {
        kind: 'break', title: program.break, seconds: 300,
      }])}>순서 추가</button>
      <button>일정 저장</button>
    </form>
  </details>
}

export function DirectorPanel({ view, admin, people }: { view: FestivalView; admin: Control; people: Records['people'] }) {
  const d = view.director
  const [index, setIndex] = useState(0)
  const category = view.categories[index]
  const direct: Control = (value, fields) => admin('director', { value, revision: d.revision, ...fields })
  const running = d.phase === 'running'
  const paused = d.phase === 'paused'
  return <>
    <h3>행사 진행 · {d.rehearsal && '리허설 · '}{phases[d.phase]}</h3>
    {d.steps[d.index] && <p>{d.steps[d.index].title} · 다음 {d.steps[d.index + 1]?.title ?? '종료'}</p>}
    {d.starts > 0 && <p>시작 {kst(d.starts).replace('T', ' ')} KST · {d.automatic ? '자동 진행' : '수동 진행'}</p>}
    {!running && !paused && <ScheduleEditor key={d.revision} view={view} direct={direct} />}
    <div className="festival-controls">
      {['draft', 'ready', 'scheduled'].includes(d.phase) && <button onClick={() => direct('start')}>행사 시작</button>}
      {(running || paused) && <>
        <button onClick={() => direct(paused ? 'resume' : 'pause')}>{paused ? '행사 재개' : '행사 일시정지'}</button>
        <button onClick={() => direct('extend', { seconds: 60 })}>1분 연장</button>
        <button disabled={!running || d.index < 1 || ['vote', 'close', 'unlock', 'awards'].includes(d.steps[d.index - 1]?.kind)}
          onClick={() => direct('previous')}>이전 순서 재실행</button>
        <button disabled={!running} onClick={() => direct('next')}>다음 순서</button>
        <button disabled={!running} onClick={() => direct('skip')}>결과 없이 건너뛰기</button>
        <button onClick={() => confirm('행사를 종료할까요?') && direct('stop')}>행사 종료</button>
      </>}
      {['ready', 'scheduled', 'running', 'paused'].includes(d.phase) &&
        <button onClick={() => confirm('남은 일정을 취소할까요?') && direct('cancel')}>일정 취소</button>}
    </div>
    <form onSubmit={e => {
      e.preventDefault()
      direct('announce', { text: new FormData(e.currentTarget).get('notice') })
    }}>
      <label>전체 공지<input name="notice" required maxLength={120} defaultValue={d.announcement} /></label>
      <button>공지 보내기</button>
      {d.announcement && <button type="button" onClick={() => direct('clear')}>공지 내리기</button>}
    </form>
    <h3>오너먼트와 편지</h3>
    {view.unlocked ? <p>공개 완료</p> : <>
      <p>{view.unlockAt > 0 ? kst(view.unlockAt).replace('T', ' ') + ' KST 공개 예정' :
        view.unlockAt < 0 ? '자동 공개 보류 중' : '봉인 중 · 일정에 따라 공개'}</p>
      <form onSubmit={e => {
        e.preventDefault()
        admin('unlock', { value: 'schedule', at: epoch(String(new FormData(e.currentTarget).get('at'))) })
      }}>
        <label>공개 시각 (한국 시간)<input type="datetime-local" min={kst(view.now + 60000)} name="at" required /></label>
        <button>공개 예약</button>
        <button type="button" onClick={() => admin('unlock', { value: 'delay' })}>공개 보류</button>
        <button type="button" disabled={!['idle', 'ended'].includes(view.ceremony.phase)}
          onClick={() => confirm('한번 공개하면 다시 잠글 수 없습니다. 지금 공개할까요?') && admin('unlock', { value: 'open' })}>편지 공개</button>
      </form>
    </>}
    {view.voting === 'closed' && <details>
      <summary>투표 부문 및 후보 편집</summary>
      <label>편집할 부문<select value={index} onChange={e => setIndex(Number(e.target.value))}>
        {view.categories.map((a, i) => <option key={i} value={i}>{a.name}</option>)}
        {view.categories.length < 24 && <option value={view.categories.length}>새 부문 추가</option>}
      </select></label>
      <form key={index + '-' + category?.name} onSubmit={e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        admin('category', { index, name: form.get('name'), candidates: form.getAll('candidate').map(Number) })
      }}>
        <label>부문 이름<input name="name" required maxLength={30} defaultValue={category?.name} /></label>
        <p>선택하지 않으면 모든 참가자가 후보가 돼요.</p>
        {people.map(p => <label key={p.id} className="choice"><input type="checkbox" name="candidate" value={p.id}
          defaultChecked={category?.candidates.includes(p.id)} />{p.name}</label>)}
        <button>부문 저장</button>
      </form>
    </details>}
  </>
}
