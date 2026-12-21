'use client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { sfx } from './sfx'
import { input } from './input'
import { solo, soloIds, type SoloId } from './solo'
import { soloStore } from './solo-client'
import { allGames } from './leaderboard'
import { arenaStore, type ArenaView } from './arena-client'
import { arenaNames, MAX_PLAYERS, type ArenaKind } from './arena'

type Send = (data: object) => void
const kinds: ArenaKind[] = ['mayhem', 'frost', 'heist']
const blurb: Record<ArenaKind, string> = {
  mayhem: '8인 FPS 눈싸움 · 클릭 발사, R 장전, C 슬라이드 · 3분, 마지막 30초 경기장 축소',
  frost: '8인 장애물 레이스 · 얼음 미끄럼, 회전 사탕, 이동 플랫폼, 무너지는 얼음, 눈사태',
  heist: '4대4 선물 쟁탈전 · 선물을 기지로 운반, Q 태클, F 얼음 함정 · 4분',
}
const phaseName: Record<string, string> = {
  waiting: '모집 중', ready: '모두 준비 완료', countdown: '곧 시작', playing: '진행 중', finishing: '경기 종료', results: '결과', closed: '종료',
}
const useViews = () => useSyncExternalStore(arenaStore.subscribe, arenaStore.get, arenaStore.get)
const serverNow = (v: ArenaView) => v.now + arenaStore.age()
const seconds = (v: ArenaView, at: number) => Math.max(0, Math.ceil((at - serverNow(v)) / 1000))

export function ArenaLobby({ id, name, admin, send, close }: { id: number; name: (id: number) => string; admin: boolean; send: Send; close: () => void }) {
  const views = useViews()
  const tour = arenaStore.tournament()
  const mine = arenaStore.mine(id)
  return <>
    <h2>윈터 아케이드</h2>
    <p>하나의 경기에 최대 {MAX_PLAYERS}명이 참가해요. 가득 차면 대기열에 등록돼요.</p>
    {tour && <section aria-label="토너먼트"><h3>토너먼트 · {arenaNames[tour.kind]} · {tour.done ? '종료' : `${tour.round}/${tour.rounds}조 ${tour.running ? '진행 중' : '대기'}`}</h3>
      <p>이번 조: {tour.group.map(name).join(', ') || '-'}</p>
      <ol>{tour.points.slice(0, 8).map(p => <li key={p.id}>{name(p.id)} · {p.pts}점</li>)}</ol></section>}
    {admin && <p>{kinds.map(k => <button key={k} onClick={() => send({ type: 'admin', action: 'tournamentStart', value: k })}>토너먼트 시작 · {arenaNames[k]}</button>)}
      <button onClick={() => send({ type: 'admin', action: 'tournamentStop' })}>토너먼트 중단</button></p>}
    {kinds.map(kind => {
      const v = views.find(x => x.kind === kind)
      const me = v?.players.find(p => p.id === id)
      const queued = v?.queue.includes(id)
      const lobby = !v || v.phase === 'waiting' || v.phase === 'ready'
      return <article key={kind}>
        <h3>{arenaNames[kind]} · {phaseName[v?.phase ?? 'waiting']}</h3>
        <p>{blurb[kind]}</p>
        <p>참가자 {v?.players.length ?? 0}/{MAX_PLAYERS}{v?.queue.length ? ` · 대기 ${v.queue.length}명` : ''}
          {v?.players.length ? ' · ' + v.players.map(p => name(p.id) + (p.ready ? ' ✔' : '')).join(', ') : ''}</p>
        {!me && !queued && <button disabled={!!mine} onClick={() => send({ type: 'arena', action: 'join', kind })}>참가하기</button>}
        {queued && <button onClick={() => send({ type: 'arena', action: 'leave', kind })}>대기열에서 나가기</button>}
        {me && lobby && <button onClick={() => send({ type: 'arena', action: 'ready', kind, value: !me.ready })}>{me.ready ? '준비 취소' : '준비 완료'}</button>}
        {me && <button onClick={() => send({ type: 'arena', action: 'leave', kind })}>나가기</button>}
        {!me && !!v && !lobby && <button onClick={() => { input.spectating = kind; close() }}>관전하기</button>}
        {admin && <>
          <button onClick={() => send({ type: 'admin', action: 'arenaStart', value: kind })}>관리자 시작</button>
          <button onClick={() => send({ type: 'admin', action: 'arenaAbort', value: kind })}>관리자 중단</button></>}
      </article>
    })}
  </>
}

export function ArenaHud({ id, name, send, fire, touch }: { id: number; name: (id: number) => string; send: Send; fire: () => void; touch: boolean }) {
  useViews()
  const mineView = arenaStore.mine(id)
  const watching = !mineView && input.spectating ? arenaStore.kind(input.spectating) : undefined
  const v = mineView ?? watching
  const last = useRef<{ phase: string; me?: ReturnType<typeof snapshot>; feed: number; second: number } | null>(null)
  useEffect(() => {
    if (input.spectating && (!watching || watching.phase === 'waiting' || watching.phase === 'ready')) input.spectating = ''
    if (!v) { last.current = null; return }
    const me = v.players.find(p => p.id === id)
    const prev = last.current
    const sec = Math.ceil((v.startsAt - serverNow(v)) / 1000)
    if (prev) {
      if (v.phase === 'countdown' && sec !== prev.second && sec > 0) sfx.beep()
      if (prev.phase === 'countdown' && v.phase === 'playing') sfx.go()
      if (prev.phase !== v.phase && v.phase === 'finishing') (v.winners.includes(id) ? sfx.win : sfx.lose)()
      if (me && prev.me) {
        if (me.hp < prev.me.hp) sfx.hurt()
        if (me.kills > prev.me.kills) sfx.kill()
        else if (me.score > prev.me.score) sfx.score()
        if (me.ammo < prev.me.ammo && v.kind === 'mayhem') sfx.fire()
        if (me.reloading && !prev.me.reloading) sfx.reload()
        if (!!me.special !== !!prev.me.special || me.shield > prev.me.shield || (me.boost && !prev.me.boost)) sfx.pickup()
        if (me.dead && !prev.me.dead) sfx.fall()
        if (me.stun && !prev.me.stun) sfx.hit()
      }
    }
    last.current = { phase: v.phase, me: me && snapshot(me), feed: v.feed.length, second: sec }
  })
  if (!v || v.phase === 'waiting' || v.phase === 'ready' || (!mineView && !watching)) return null
  const me = v.players.find(p => p.id === id)
  const sorted = [...v.players].sort((a, b) => b.score - a.score)
  const red = v.teamScore[0], blue = v.teamScore[1]
  return <div className="arena-hud" aria-live="polite">
    <div className="arena-top">
      <b>{arenaNames[v.kind]}</b>
      {v.phase === 'countdown' && <strong>{seconds(v, v.startsAt)}</strong>}
      {v.phase === 'playing' && <span>{Math.floor(seconds(v, v.endsAt) / 60)}:{String(seconds(v, v.endsAt) % 60).padStart(2, '0')}{v.overtime ? ' 연장' : ''}</span>}
      {v.kind === 'heist' && <span>🔴 {red} : {blue} 🔵</span>}
    </div>
    {v.kind === 'mayhem' && v.phase === 'playing' && me && <>
      <div className="crosshair" aria-hidden>+</div>
      <div className="arena-stats">HP {me.hp}{me.shield ? ` +${me.shield}` : ''} · 눈덩이 {me.reloading ? '장전 중' : me.ammo}
        {me.special ? ' · ' + (me.special === 'giant' ? '거대 눈덩이' : '얼음 폭탄') : ''}{me.boost ? ' · 부스트' : ''}{me.dead ? ' · 부활 대기' : me.protect ? ' · 보호' : ''}</div>
    </>}
    {v.kind === 'frost' && v.phase === 'playing' && me && <div className="arena-stats">체크포인트 {me.checkpoint}/5 · 순위 {sorted.length && [...v.players].sort((a, b) => (Number(b.finished) - Number(a.finished)) || b.checkpoint - a.checkpoint).findIndex(p => p.id === id) + 1}/{v.players.length}{me.finished ? ' · 완주!' : ''}</div>}
    {v.kind === 'heist' && v.phase === 'playing' && me && <div className="arena-stats">{me.carry ? `선물 운반 중 (+${me.carry})` : '선물을 찾아 기지로!'}{me.frozen ? ' · 얼었어요' : ''}</div>}
    <ol className="arena-board">{sorted.map(p => <li key={p.id}>{name(p.id)}{v.kind === 'heist' ? (p.team === 1 ? ' 🔴' : ' 🔵') : ''} · {p.score}{!p.connected ? ' (끊김)' : ''}</li>)}</ol>
    <ul className="arena-feed">{v.feed.map((f, i) => <li key={i}>{f.text.replace(/\d+/g, n => name(Number(n)) || n)}</li>)}</ul>
    {(v.phase === 'finishing' || v.phase === 'results') && <div className="arena-results" role="dialog" aria-label="경기 결과">
      <h2>{v.winners.length ? '우승 · ' + v.winners.map(name).join(', ') : v.result.length ? '무승부 또는 완주자 없음' : '경기가 중단되었어요'}</h2>
      <ol>{v.result.map(r => <li key={r.id}>{r.rank}위 {name(r.id)} · {r.score}</li>)}</ol>
      <p>곧 월드로 돌아가요.</p>
    </div>}
    {touch && me && v.phase === 'playing' && <div className="arena-touch">
      {v.kind === 'mayhem' && <><button onClick={fire} aria-label="발사">발사</button>
        <button onClick={() => send({ type: 'arena', action: 'reload' })}>장전</button></>}
      {v.kind === 'heist' && <><button onClick={() => send({ type: 'arena', action: 'tackle' })}>태클</button>
        <button onClick={() => send({ type: 'arena', action: 'trap' })}>함정</button></>}
    </div>}
    {me ? <button className="arena-leave" onClick={() => send({ type: 'arena', action: 'leave', kind: v.kind })}>경기 나가기</button>
      : <button className="arena-leave" onClick={() => { input.spectating = '' }}>관전 종료</button>}
  </div>
}

type Pl = ArenaView['players'][number]
const snapshot = (p: Pl) => ({ hp: p.hp, kills: p.kills, score: p.score, ammo: p.ammo, reloading: p.reloading, special: p.special, shield: p.shield, boost: p.boost, dead: p.dead, stun: p.stun })

const levelNames = ['쉬움', '보통', '어려움']
export function SoloList({ send, id, close }: { send: Send; id: number; close: () => void }) {
  useSyncExternalStore(soloStore.subscribe, soloStore.snapshot, soloStore.snapshot)
  const board = soloStore.board()
  const [levels, setLevels] = useState<Record<string, number>>({ match: 1 })
  return <>
    <h3>혼자 하는 게임 {soloIds.length}종</h3>
    <p>서버가 판을 만들고 기록을 다시 계산해 확인해요. 최고 기록만 랭킹에 반영돼요.</p>
    {soloIds.map((g: SoloId) => {
      const mine = board?.boards[g]?.find(e => e.id === id)
      return <article key={g}><h4>{solo[g].name}</h4><p>{solo[g].blurb}</p>
        <p>내 최고 {mine ? mine.metric : '-'}{mine ? ` · ${mine.rank}위` : ''}</p>
        {solo[g].levels > 1 && <select aria-label={solo[g].name + ' 난이도'} value={levels[g] ?? 0} onChange={e => setLevels({ ...levels, [g]: Number(e.target.value) })}>
          {levelNames.slice(0, solo[g].levels).map((n, i) => <option key={n} value={i}>{n}</option>)}</select>}
        <button onClick={() => { send({ type: 'solo', action: 'start', game: g, level: levels[g] ?? 0 }); close() }}>플레이</button></article>
    })}
  </>
}

const gameName = (g: string) => (solo as Record<string, { name: string }>)[g]?.name ?? ({ snow: '눈싸움', race: '크리스마스 레이싱', treasure: '보물찾기', quiz: '퀴즈 쇼', dance: '댄스 파티', mayhem: 'SNOWBALL MAYHEM', frost: 'FROST RUSH', heist: 'GIFT HEIST' } as Record<string, string>)[g] ?? g
export function Leaderboard({ name, send }: { name: (id: number) => string; send: Send }) {
  useSyncExternalStore(soloStore.subscribe, soloStore.snapshot, soloStore.snapshot)
  const lb = soloStore.board()
  const [game, setGame] = useState<string>(allGames[0])
  useEffect(() => { send({ type: 'leaderboard' }) }, [])
  if (!lb) return <><h2>CHRISTMAS LEADERBOARD</h2><p>불러오는 중…</p></>
  return <>
    <h2>CHRISTMAS LEADERBOARD</h2>
    <p>{lb.total}개 게임의 순위 점수 평균이에요. 원점수를 더하지 않고, 게임마다 최고 기록 순위로 계산해요.</p>
    <ol aria-label="종합 랭킹">{lb.overall.slice(0, 12).map(o => <li key={o.id}>{o.place}위 {name(o.id)} · {o.points}점 · {o.played}/{lb.total}종 · 1위 {o.wins}회 · 플레이 {o.plays}회</li>)}
      {!lb.overall.length && <li>아직 기록이 없어요.</li>}</ol>
    <h3>게임별 최고 기록</h3>
    <select aria-label="게임 선택" value={game} onChange={e => setGame(e.target.value)}>{allGames.map(g => <option key={g} value={g}>{gameName(g)}</option>)}</select>
    <ol>{(lb.boards[game] ?? []).map(e => <li key={e.id}>{e.rank}위 {name(e.id)} · {e.metric}</li>)}{!(lb.boards[game] ?? []).length && <li>기록 없음</li>}</ol>
    <h3>월드 이벤트 · 스케이트 대시 (브라이언트 파크)</h3>
    <ol aria-label="스케이트 대시">{(lb.worldEvents?.skate ?? []).map(e => <li key={e.id}>{e.rank}위 {name(e.id)} · {(e.best / 1000).toFixed(2)}초 ({e.runs}회)</li>)}
      {!(lb.worldEvents?.skate ?? []).length && <li>아직 기록이 없어요. 스케이트장 출발선에서 E를 눌러 보세요.</li>}</ol>
    <h3>최근 기록</h3>
    <ul>{lb.recent.map((r, i) => <li key={i}>{name(r.id)} · {gameName(r.game)} · {r.score}</li>)}</ul>
  </>
}

// Awards ceremony tie-in: the overall CHRISTMAS LEADERBOARD podium.
export function Champions({ name, send }: { name: (id: number) => string; send: Send }) {
  useSyncExternalStore(soloStore.subscribe, soloStore.snapshot, soloStore.snapshot)
  useEffect(() => { send({ type: 'leaderboard' }) }, [])
  const top = soloStore.board()?.overall.slice(0, 3) ?? []
  return <p>{top.length ? top.map(o => `${o.place}위 ${name(o.id)} (${o.points}점)`).join(' · ') : '아직 경기 결과가 없어요.'}</p>
}
