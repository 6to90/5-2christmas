'use client'
import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { voiceClient } from './voice-client'
import { ArenaLobby, Champions, Leaderboard, SoloList } from './ArenaPanel'
import { DirectorPanel, Schedule } from './DirectorPanel'
import { nearest, places, type Records } from './world'
import { input } from './input'
import { games, raceLaps, treasures, type AdminQuestion, type ChatChannel, type FestivalView } from './festival'

const phase = { lobby: '참가 신청', countdown: '시작 카운트다운', running: '진행 중', finished: '종료', cancelled: '취소' }
export const ceremonyNames = {
  idle: '시상식 대기', opening: '시상식 개막', intro: '부문 소개', nominees: '후보 소개', countdown: '수상자 발표',
  winner: '수상자 발표', finale: '단체 사진 피날레', ended: '시상식 종료',
}
type Send = (data: object) => void
function form(action: (data: FormData) => void, reset = false) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    action(new FormData(e.currentTarget))
    if (reset) e.currentTarget.reset()
  }
}

function QuizEditor({ question, send }: { question?: AdminQuestion; send: Send }) {
  return (
    <form onSubmit={form(data => send({ type: 'admin', action: 'question', index: question?.id,
      text: data.get('text'), choices: data.getAll('choice'), answer: Number(data.get('answer')) }), !question)}>
      <label>문제<input required name="text" maxLength={200} defaultValue={question?.text} /></label>
      {[0, 1, 2, 3].map(i => (
        <label key={i}>선택지 {i + 1}<input required name="choice" maxLength={80} defaultValue={question?.choices[i]} /></label>
      ))}
      <label>정답<select name="answer" defaultValue={question?.answer ?? 0}>
        {[0, 1, 2, 3].map(i => <option key={i} value={i}>{i + 1}</option>)}
      </select></label>
      <button>{question ? '문제 저장' : '문제 추가'}</button>
    </form>
  )
}

export function FestivalPanel({ view, tab, data, id, online, send, go, travel, throwSnow }: {
  view: FestivalView; tab: string; data: Records; id: number; online: number[]; send: Send
  go: (tab: string) => void; travel: (index: number) => void; throwSnow: () => void
}) {
  const [category, setCategory] = useState(0)
  const [editing, setEditing] = useState<number | null>(null)
  const [friend, setFriend] = useState<number>()
  const name = (i: number) => data.people.find(p => p.id === i)?.name ?? '참가자'
  const awards = view.categories.map(a => a.name)
  const event = view.event
  const active = !!event && !['cancelled', 'finished'].includes(event.phase)
  const c = view.ceremony
  const score = event?.scores.find(s => s.id === id)
  const admin = (action: string, fields = {}) => send({ type: 'admin', action, ...fields })
  const play = (action: string, fields = {}) => send({ type: 'festival', action, ...fields })
  const present = (value: string) => admin('ceremony', { index: category, value, manual: true })
  const ready = c.phase === 'winner' && c.presentation === 'trophy' && !c.pausedAt
  const tabs = ['활동', '아케이드', '리더보드', '메시지 월', '친구', '시상식', ...(view.admin ? ['관리'] : [])]
  const time = (ends: number, now = view.now) => Math.max(0, Math.ceil((ends - now) / 1000))
  const rank = event ? [...event.scores].sort((a, b) => event.kind === 'race'
    ? (a.finish || Infinity) - (b.finish || Infinity) || b.score - a.score : b.score - a.score) : []
  return (
    <div className="festival-panel">
      <nav aria-label="페스티벌">{tabs.map(t => <button key={t} aria-pressed={tab === t} onClick={() => go(t)}>{t}</button>)}</nav>
      {tab === '활동' && (
        <>
          <Schedule view={view} travel={travel} />
          <h2>{event ? games[event.kind] : '페스티벌 활동'}</h2>
          {view.badges.length > 0 && <p>내 우승 배지 · {view.badges.map(k => games[k]).join(', ')}</p>}
          {!!view.raceBest && <p>내 최고 기록 · {(view.raceBest / 1000).toFixed(2)}초</p>}
          {!event ? <p>진행자가 참가 신청을 열면 여기에 표시돼요.</p> : (
            <>
              <p>{event.pausedAt ? '일시정지' : phase[event.phase]} {event.ends > 0 && '· ' + time(event.ends, event.pausedAt || view.now) + '초'}</p>
              {event.previous && <p>{event.previous.text} · 정답 {event.previous.correct}</p>}
              {!event.pausedAt && event.phase === 'lobby' && <>
                {event.kind === 'race' && <p>출발선에 차량을 가져온 다음 참가하세요. 두 바퀴를 달려요.</p>}
                <button onClick={() => play(score ? 'leave' : 'join')}>{score ? '참가 취소' : '참가 신청'}</button>
              </>}
              {!event.pausedAt && event.phase === 'running' && score && <>
                {event.kind === 'quiz' && event.question && (
                  <form key={event.question.id} onSubmit={form(d => play('answer', { question: event.question?.id, answer: Number(d.get('answer')) }))}>
                    <h3>{event.question.text}</h3>
                    {event.question.choices.map((s, i) => <label className="choice" key={i}>
                      <input type="radio" name="answer" value={i} required disabled={event.answered} />{s}
                    </label>)}
                    <button disabled={event.answered}>{event.answered ? '제출 완료' : '답변 제출'}</button>
                  </form>
                )}
                {(event.kind === 'snow' || event.kind === 'teams') && <>
                  <p>체력 {score.health}/3 · Q 또는 던지기 버튼으로 시선 방향에 눈덩이를 던져요.</p>
                  <button onClick={throwSnow}>눈덩이 던지기</button>
                </>}
                {event.kind === 'race' && <p>{score.lap}/{raceLaps}바퀴 · 다음 체크포인트 {score.checkpoint + 1} · {event.dispute}</p>}
                {event.kind === 'dance' && <>
                  <button onClick={() => play('dance', { index: 0 })}>스윙</button>
                  <button onClick={() => play('dance', { index: 1 })}>트위스트</button>
                </>}
                {event.kind === 'treasure' && treasures.map((t, i) => <article key={t.hint}>
                  {score.found.includes(i) ? '✓ ' : ''}{t.hint}
                  {!score.found.includes(i) && <button onClick={() => play('collect', { index: i })}>여기서 찾기</button>}
                </article>)}
              </>}
              {event.kind === 'teams' && event.teamScore && <p>빨강 {event.teamScore[0]} · 파랑 {event.teamScore[1]}</p>}
              {['snow', 'teams'].includes(event.kind) && !score && <button onClick={() => travel(18)}>관람석으로 이동</button>}
              {event.phase === 'finished' && !!event.winners.length && <h3>우승 · {event.winners.map(name).join(', ')}</h3>}
              <ol>{rank.map(s => <li key={s.id}>{name(s.id)} {s.team ? (s.team === 1 ? '🔴' : '🔵') : ''}
                {event.kind === 'race' ? s.finish ? ' · ' + (s.finish / 1000).toFixed(2) + '초' : ' · 체크포인트 ' + s.score
                  : event.kind === 'dance' ? '' : ' · ' + s.score + '점'}</li>)}</ol>
            </>
          )}
          {event && active && <button onClick={() => travel(event.kind === 'quiz' ? 15 : event.kind === 'race' ? 14 : 13)}>활동 장소로 이동</button>}
          <button onClick={() => travel(13)}>페스티벌 입구로 이동</button>
          <button onClick={() => travel(14)}>차량 대여소로 이동</button>
        </>
      )}
      {tab === '메시지 월' && <>
        <h2>메시지 월</h2>
        <form onSubmit={form(d => send({ type: 'wall', action: 'write', text: d.get('text'), anonymous: d.has('anonymous') }), true)}>
          <label>메시지<textarea name="text" required maxLength={240} /></label>
          <label className="choice"><input type="checkbox" name="anonymous" />친구들에게 익명으로 공개</label>
          <button>검토 요청</button>
        </form>
        {view.wall.map(w => <article key={w.id}>
          <b>{w.author}{w.pending ? ' · 승인 대기' : ''}</b><p>{w.text}</p>
          {!w.pending && <button onClick={() => send({ type: 'wall', action: 'report', index: w.id })}>신고</button>}
        </article>)}
      </>}
      {tab === '아케이드' && <><ArenaLobby id={id} name={name} admin={view.admin} send={send} close={() => go('')} /><SoloList send={send} id={id} close={() => go('')} /></>}
      {tab === '리더보드' && <Leaderboard name={name} send={send} />}
      {tab === '친구' && <>
        <h2>친구와 채팅</h2>
        <Chat view={view} id={id} name={name} send={send} />
        <VoicePanel id={id} name={name} admin={view.admin} send={send} friends={online} />
        <h3>접속한 친구</h3>
        {online.map(i => {
          const p = input.poses.get(i)
          const index = p ? nearest(p.x, p.z).index : 0
          return <article key={i}>{name(i)}{i !== id && <>
          <button onClick={() => setFriend(friend === i ? undefined : i)}>지역 확인</button>
          {friend === i && <button onClick={() => travel(index)}>{places[index].name}으로 이동</button>}
          <button onClick={() => send({ type: 'report', target: i })}>신고</button>
        </>}</article>
        })}
      </>}
      {tab === '시상식' && <>
        <h2>{ceremonyNames[c.phase]}</h2>
        {c.phase !== 'idle' && c.phase !== 'ended' && <p>{['opening', 'finale'].includes(c.phase) ? '록펠러 플라자에서 모여요.' : awards[c.category]}</p>}
        {c.pausedAt > 0 && <p>잠시 멈췄어요.</p>}
        {c.ends > 0 && <p>{time(c.ends, c.pausedAt || view.now)}초</p>}
        {c.nominees.length > 0 && c.phase !== 'winner' && <p>후보 · {c.nominees.map(name).join(', ')}</p>}
        {c.phase === 'winner' && <h3>{c.winners.map(name).join(', ') || '이 부문에는 제출된 표가 없어요.'}</h3>}
        {c.phase === 'winner' && c.presentation === 'entrance' && <p>수상자는 록펠러 플라자의 레드카펫을 따라 무대로 올라와 주세요.</p>}
        {ready && c.winners.includes(id) && <p>축하합니다! 트로피를 받았어요.</p>}
        <h3>CHRISTMAS LEADERBOARD 시상대</h3>
        <Champions name={name} send={send} />
        <h3>내 트로피</h3>
        <p>{view.trophies.filter(t => t.id === id).map(t => awards[t.category]).join(', ') || '아직 받은 트로피가 없어요.'}</p>
        <button onClick={() => travel(16)}>록펠러 플라자로 이동</button>
      </>}
      {tab === '관리' && view.moderation && <>
        <h2>운영</h2>
        <p>접속 {online.length}명 · 저장 및 처리 오류 {view.moderation.errors}건</p>
        <p>{online.map(name).join(', ')}</p>
        <DirectorPanel view={view} admin={admin} people={data.people} />
        <h3>활동 진행</h3>
        <div className="festival-controls">
          {Object.entries(games).map(([kind, label]) => <button key={kind} disabled={active}
            onClick={() => admin('lobby', { kind })}>{label} 접수 열기</button>)}
          <button disabled={event?.phase !== 'lobby' || !!event.pausedAt || !event.scores.length} onClick={() => admin('start')}>시작</button>
          <button disabled={!active} onClick={() => admin(event?.pausedAt ? 'resume' : 'pause')}>{event?.pausedAt ? '활동 재개' : '활동 일시정지'}</button>
          <button disabled={!active} onClick={() => admin('cancel')}>활동 취소</button>
          <button disabled={!active} onClick={() => admin('stop')}>활동 종료</button>
        </div>
        <h3>투표와 시상식</h3>
        <div className="festival-controls">
          <button disabled={view.voting !== 'closed'} onClick={() => admin('voting', { value: 'open' })}>투표 열기</button>
          <button disabled={view.voting !== 'open'} onClick={() => admin('voting', { value: 'ended' })}>투표 마감</button>
          <label>시상 부문<select value={category} onChange={e => setCategory(Number(e.target.value))}>
            {awards.map((a, i) => <option key={a} value={i}>{a}</option>)}
          </select></label>
          <button disabled={view.voting !== 'ended' || !!c.pausedAt || (c.phase === 'winner' && !ready) || c.presented.includes(category) || !['idle', 'opening', 'winner', 'intro', 'ended'].includes(c.phase)}
            onClick={() => present('intro')}>선택 부문 소개</button>
          <button disabled={c.phase !== 'intro' || !!c.pausedAt} onClick={() => present('nominees')}>후보 표시</button>
          <button disabled={c.phase !== 'nominees' || !!c.pausedAt} onClick={() => present('reveal')}>발표 카운트다운</button>
          <button disabled={c.phase === 'idle' || c.phase === 'ended'}
            onClick={() => present(c.pausedAt ? 'resume' : 'pause')}>{c.pausedAt ? '재개' : '일시정지'}</button>
          <button disabled={view.voting !== 'ended' || !!c.pausedAt} onClick={() => present('lights')}>스포트라이트 {c.lighting ? '끄기' : '켜기'}</button>
          <button disabled={c.phase !== 'winner' || c.presentation !== 'reveal' || !!c.pausedAt} onClick={() => present('entrance')}>수상자 입장</button>
          <button disabled={c.phase !== 'winner' || c.presentation !== 'entrance' || !!c.pausedAt} onClick={() => present('trophy')}>트로피 지급</button>
          <button disabled={!ready} onClick={() => present('celebrate')}>축하 효과</button>
          <button disabled={!ready || c.category >= awards.length - 1 || c.presented.includes(c.category + 1)} onClick={() => {
            setCategory(c.category + 1)
            admin('ceremony', { index: c.category + 1, value: 'intro' })
          }}>다음 부문</button>
          <button disabled={!ready} onClick={() => present('finale')}>피날레</button>
          <button disabled={c.phase === 'idle' || c.phase === 'ended'} onClick={() => present('end')}>시상식 종료</button>
        </div>
        <h3>메시지 검토</h3>
        {!view.moderation.wall.length && <p>검토할 메시지가 없어요.</p>}
        {view.moderation.wall.map(w => <article key={w.id}>
          <b>{w.author} · 신고 {w.reports}</b><p>{w.text}</p>
          {w.pending && <button onClick={() => admin('approveWall', { index: w.id })}>승인</button>}
          <button onClick={() => admin('deleteWall', { index: w.id })}>삭제</button>
        </article>)}
        <h3>신고된 편지</h3>
        {!view.moderation.letters.length && <p>신고된 편지가 없어요.</p>}
        {view.moderation.letters.map(l => <article key={l.id}>
          <b>{name(l.author)}</b><p>{l.text}</p>
          <button onClick={() => admin('reviewLetter', { index: l.id })}>신고 본문 확인</button>
          <button onClick={() => admin('dismissLetter', { index: l.id })}>신고 기각</button>
          <button onClick={() => admin('deleteLetter', { index: l.id })}>편지 숨기기</button>
        </article>)}
        <h3>플레이어 신고</h3>
        {view.moderation.reports.map(r => <article key={r.target}>
          {name(r.target)} · {r.count}건 <button onClick={() => admin('dismissReport', { index: r.target })}>처리 완료</button>
        </article>)}
        <h3>퀴즈 문제</h3>
        {view.moderation.questions.map(q => <article key={q.id}>
          <button onClick={() => setEditing(editing === q.id ? null : q.id)}>{q.text}</button>
          {editing === q.id && <QuizEditor key={q.id} question={q} send={send} />}
        </article>)}
        <QuizEditor send={send} />
      </>}
    </div>
  )
}

const channels: [ChatChannel, string][] = [['all', '전체'], ['near', '근처'], ['team', '팀'], ['staff', '관리자']]
const hhmm = (at: number) => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
function loadBlocked() {
  try { return new Set<number>(JSON.parse(localStorage.getItem('chatBlocked') ?? '[]')) } catch { return new Set<number>() }
}
function Chat({ view, id, name, send }: { view: FestivalView; id: number; name: (id: number) => string; send: Send }) {
  const [channel, setChannel] = useState<ChatChannel>('all')
  const [blocked, setBlocked] = useState(loadBlocked)
  const block = (who: number) => {
    const next = new Set(blocked).add(who)
    setBlocked(next)
    try { localStorage.setItem('chatBlocked', JSON.stringify([...next])) } catch { /* private mode: block lasts this session */ }
  }
  const rows = view.chat.filter(c => (c.ch === channel || c.ch === 'notice') && !blocked.has(c.id))
  return <>
    <div role="tablist">{channels.filter(([c]) => c !== 'staff' || view.admin).map(([c, label]) =>
      <button key={c} role="tab" aria-selected={channel === c} onClick={() => setChannel(c)}>{label}</button>)}</div>
    <ol aria-live="polite">{rows.map((entry, i) => <li key={i}>
      <small>{hhmm(entry.at)}</small> <b>{entry.ch === 'notice' ? '📢 공지' : name(entry.id)}</b> {entry.text}
      {entry.id !== id && entry.ch !== 'notice' && <>
        {' '}<button onClick={() => send({ type: 'report', target: entry.id })}>신고</button>
        <button onClick={() => block(entry.id)}>차단</button></>}
    </li>)}</ol>
    <form onSubmit={form(d => send(channel === 'staff'
      ? { type: 'admin', action: 'staffChat', text: d.get('text') }
      : { type: 'chat', channel, text: d.get('text') }), true)}>
      <label>채팅 메시지<input name="text" maxLength={140} required /></label><button>보내기</button>
    </form>
    {view.admin && channel === 'all' && <button onClick={() => {
      const text = (document.querySelector('input[name=text]') as HTMLInputElement | null)?.value.trim()
      if (text) send({ type: 'admin', action: 'announce', text })
    }}>공지로 보내기</button>}
  </>
}

function VoicePanel({ id, name, admin, send, friends }: { id: number; name: (id: number) => string; admin: boolean; send: Send; friends: number[] }) {
  useSyncExternalStore(voiceClient.subscribe, voiceClient.snapshot, voiceClient.snapshot)
  const v = voiceClient, s = v.server
  const linked = friends.filter(f => f !== id && v.peers.has(f))
  return <section aria-label="음성 채팅">
    <h3>음성 채팅 {v.wanted ? '켜짐' : '꺼짐'}</h3>
    <button onClick={() => v.wanted ? v.disable() : void v.enable()}>{v.wanted ? '🎤 마이크 끄기' : '🎤 마이크 켜기'}</button>
    {v.error && <p role="alert">{v.error}</p>}
    {s.mode === 'one' && <p>한 명씩 말하기 · {s.speaker ? (s.speaker === id ? '내가 말하는 중' : name(s.speaker) + ' 말하는 중') : '발언자 없음'}
      {s.speaker === id
        ? <button onClick={() => v.floor(false)}>발언 마치기</button>
        : <button disabled={!v.wanted || s.speaker !== 0} onClick={() => v.floor(true)}>발언권 요청</button>}</p>}
    {v.wanted && !linked.length && <p>근처(30m)나 같은 팀에 음성을 켠 친구가 없어요.</p>}
    {linked.map(f => <div key={f}>{v.speaking.has(f) ? '🔊' : '🔈'} {name(f)} <small>{v.peers.get(f)?.pc.connectionState ?? ''}{v.quality.get(f) ? ` · ${v.quality.get(f)!.route} · RTT ${v.quality.get(f)!.rtt ?? '-'}ms · 지터 ${v.quality.get(f)!.jitter ?? '-'}ms · 손실 ${v.quality.get(f)!.loss ?? '-'}%` : ''}</small>
      <input type="range" min={0} max={1} step={0.1} aria-label={name(f) + ' 음량'} value={v.volume.get(f) ?? 1} onChange={e => v.setVolume(f, Number(e.target.value))} />
      <button onClick={() => v.mute(f)}>{v.muted.has(f) ? '음소거 해제' : '음소거'}</button></div>)}
    {admin && <p>
      <button onClick={() => send({ type: 'admin', action: 'voiceMode', value: s.mode === 'one' ? 'free' : 'one' })}>
        {s.mode === 'one' ? '자유 대화로 전환' : '한 명씩 말하기로 전환'}</button>
      <button onClick={() => send({ type: 'admin', action: 'voiceRelease' })}>발언권 회수</button></p>}
  </section>
}
