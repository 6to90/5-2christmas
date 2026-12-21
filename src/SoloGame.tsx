'use client'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { input } from './input'
import { flight, quizShow, quizSymbols, solo, windAt, type Log, type SoloId } from './solo'
import { soloStore, type Session } from './solo-client'
import { note, sfx } from './sfx'

type Send = (m: object) => void
type Cfg = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- per-game config shapes live in solo.ts
const W = 360, H = 480

// Shared run state: the same deterministic sim the server uses, driven by the player's timestamped input log.
function useRun(s: Session) {
  const cfg = useMemo(() => solo[s.game].make(s.seed, s.level) as Cfg, [s])
  const log = useRef<Log>([])
  const t0 = useRef(performance.now())
  const [, force] = useState(0)
  const now = () => Math.floor(performance.now() - t0.current)
  const push = (...e: number[]) => { log.current.push([now(), ...e]); force(n => n + 1) }
  const outcome = (t = now()) => solo[s.game].run(cfg, log.current, t)
  return { cfg, log, now, push, outcome, force }
}
type Run = ReturnType<typeof useRun>

// Canvas loop helper: redraws every animation frame and calls finish() once the sim reports `over`.
function useFrame(run: Run, draw: (g: CanvasRenderingContext2D, t: number) => void, done: (score: number) => void) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    let id = 0
    const loop = () => {
      const g = canvas.current?.getContext('2d')
      const t = run.now()
      if (g) draw(g, t)
      if (!finished.current && run.outcome(t).over) { finished.current = true; done(run.outcome(Infinity).score); return }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  })
  return canvas
}
const Canvas = ({ c }: { c: React.RefObject<HTMLCanvasElement | null> }) => <canvas ref={c} width={W} height={H} style={{ width: 'min(92vw, 360px)', maxHeight: '62dvh', background: '#0b1630', borderRadius: 12, touchAction: 'none' }} />
const Pad = ({ children }: { children: ReactNode }) => <div style={{ display: 'flex', gap: 8, justifyContent: 'center', margin: '8px 0', flexWrap: 'wrap' }}>{children}</div>
const keyDir = (setDir: (d: number) => void) => {
  const down = (e: KeyboardEvent) => { if (e.repeat) return; if (e.code === 'ArrowLeft' || e.code === 'KeyA') setDir(-1); else if (e.code === 'ArrowRight' || e.code === 'KeyD') setDir(1) }
  const up = (e: KeyboardEvent) => { if (['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD'].includes(e.code)) setDir(0) }
  addEventListener('keydown', down); addEventListener('keyup', up)
  return () => { removeEventListener('keydown', down); removeEventListener('keyup', up) }
}

function Roll({ run, done }: { run: Run; done: (n: number) => void }) {
  const dir = useRef(0)
  const set = (d: number) => { if (dir.current !== d) { dir.current = d; run.push(d) } }
  useEffect(() => keyDir(set), [])
  const c = useFrame(run, (g, t) => {
    const { state } = run.outcome(t) as unknown as { state: { z: number; x: number; size: number; lives: number } }
    g.fillStyle = '#eaf3ff'; g.fillRect(0, 0, W, H)
    const sy = (z: number) => H - 110 - (z - state.z) * 14, sx = (x: number) => W / 2 + x * 38
    g.fillStyle = '#c9dcf2'; g.fillRect(sx(-4.5), 0, 9 * 38, H)
    g.fillStyle = '#fff'
    for (const p of run.cfg.patches) if (Math.abs(p.z - state.z) < 40) { g.beginPath(); g.arc(sx(p.x), sy(p.z), 8, 0, 7); g.fill() }
    for (const r of run.cfg.rocks) if (Math.abs(r.z - state.z) < 40) { g.fillStyle = '#5b6475'; g.beginPath(); g.arc(sx(r.x), sy(r.z), r.r * 22, 0, 7); g.fill() }
    g.fillStyle = '#fff'; g.strokeStyle = '#7aa0cf'; g.lineWidth = 3
    g.beginPath(); g.arc(sx(state.x), sy(state.z), 10 + state.size * 9, 0, 7); g.fill(); g.stroke()
    g.fillStyle = '#10213f'; g.font = '16px sans-serif'; g.fillText(`크기 ${state.size.toFixed(1)}  목숨 ${'❤'.repeat(Math.max(0, state.lives))}  진행 ${Math.min(100, Math.round(state.z / run.cfg.L * 100))}%`, 10, 22)
  }, done)
  return <><Canvas c={c} /><Pad><button onPointerDown={() => set(-1)} onPointerUp={() => set(0)}>◀ 왼쪽</button><button onPointerDown={() => set(1)} onPointerUp={() => set(0)}>오른쪽 ▶</button></Pad></>
}

function Rhythm({ run, done }: { run: Run; done: (n: number) => void }) {
  const lanes = ['KeyD', 'KeyF', 'KeyJ', 'KeyK']
  const used = useRef(new Set<number>())
  const [text, setText] = useState('')
  const press = (lane: number) => {
    const t = run.now()
    let best = -1, gap = 151
    run.cfg.notes.forEach((n: Cfg, k: number) => { if (!used.current.has(k) && n.lane === lane && Math.abs(n.t - t) < gap) { best = k; gap = Math.abs(n.t - t) } })
    run.push(lane)
    if (best >= 0) { used.current.add(best); setText(gap <= 40 ? 'Perfect!' : gap <= 80 ? 'Great' : 'Good'); sfx.score() } else setText('Miss')
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { const i = lanes.indexOf(e.code); if (i >= 0 && !e.repeat) press(i) }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  const c = useFrame(run, (g, t) => {
    const o = run.outcome(t) as unknown as { score: number; state: { combo: number } }
    g.fillStyle = '#0b1630'; g.fillRect(0, 0, W, H)
    const laneW = W / 4, line = H - 90
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#13254a' : '#0f1d3b'; g.fillRect(i * laneW, 0, laneW, H) }
    g.fillStyle = '#ffd24a'; g.fillRect(0, line, W, 4)
    run.cfg.notes.forEach((n: Cfg, k: number) => {
      const y = line - (n.t - t) * .28
      if (used.current.has(k) || y < -20 || y > H + 20) return
      g.fillStyle = n.orn ? '#ff4d6d' : '#cfe8ff'; g.beginPath(); g.arc(n.lane * laneW + laneW / 2, y, n.orn ? 18 : 14, 0, 7); g.fill()
    })
    g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText(`점수 ${o.score}  콤보 ${o.state.combo}`, 10, 22); g.fillText(text, W / 2 - 30, 48)
  }, done)
  return <><Canvas c={c} /><Pad>{['D', 'F', 'J', 'K'].map((k, i) => <button key={k} style={{ minWidth: 72, minHeight: 56 }} onPointerDown={() => press(i)}>{k}</button>)}</Pad></>
}

function Chimney({ run, done }: { run: Run; done: (n: number) => void }) {
  const dir = useRef(0)
  const set = (d: number) => { if (dir.current !== d) { dir.current = d; run.push(d) } }
  useEffect(() => keyDir(set), [])
  const c = useFrame(run, (g, t) => {
    const o = run.outcome(t) as unknown as { score: number; state: { x: number; streak: number } }
    g.fillStyle = '#10213f'; g.fillRect(0, 0, W, H)
    const px = (x: number) => 20 + x * ((W - 40) / 8)
    const icons = { gift: '🎁', coal: '⚫', snowball: '⚪', firework: '🧨' } as const
    g.font = '24px sans-serif'
    for (const it of run.cfg.items as Cfg[]) {
      const fall = (10 / it.speed) * 1000, age = t - it.t
      if (age < 0 || age > fall) continue
      let x = it.x
      for (let s = it.t; s < it.t + age; s += 50) x += windAt(run.cfg, s) * .05
      g.fillText(icons[it.kind as keyof typeof icons], px(Math.max(0, Math.min(8, x))) - 12, 40 + (age / fall) * (H - 130))
    }
    g.fillStyle = '#8b5a2b'; g.fillRect(px(o.state.x) - 28, H - 70, 56, 28)
    g.fillStyle = '#fff'; g.font = '16px sans-serif'
    const w = windAt(run.cfg, t)
    g.fillText(`점수 ${o.score}  연속 ${o.state.streak}  ${Math.max(0, Math.ceil((30000 - t) / 1000))}초  바람 ${w === 0 ? '없음' : w > 0 ? '→' : '←'}`, 10, 22)
  }, done)
  return <><Canvas c={c} /><Pad><button onPointerDown={() => set(-1)} onPointerUp={() => set(0)}>◀</button><button onPointerDown={() => set(1)} onPointerUp={() => set(0)}>▶</button></Pad></>
}

function Runner({ run, done }: { run: Run; done: (n: number) => void }) {
  const lane = useRef(1), last = useRef(-1e9)
  const go = (l: number) => {
    const t = run.now(), nl = Math.max(0, Math.min(2, l))
    if (nl === lane.current || t - last.current < 150) return
    lane.current = nl; last.current = t; run.push(nl)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.repeat) return; if (e.code === 'ArrowLeft' || e.code === 'KeyA') go(lane.current - 1); if (e.code === 'ArrowRight' || e.code === 'KeyD') go(lane.current + 1) }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  const c = useFrame(run, (g, t) => {
    const o = run.outcome(t) as unknown as { score: number; state: { metres: number; canes: number; lane: number; crashed: boolean } }
    g.fillStyle = '#dff0ff'; g.fillRect(0, 0, W, H)
    for (let i = 0; i < 3; i++) { g.fillStyle = i % 2 ? '#c9e2f7' : '#d6ebfb'; g.fillRect(30 + i * 100, 0, 100, H) }
    const dy = (d: number) => H - 110 - (d - o.state.metres) * 6
    g.font = '30px sans-serif'
    for (const row of run.cfg.rows as Cfg[]) {
      const y = dy(row.d); if (y < -30 || y > H + 30) continue
      for (const ob of row.obstacles) g.fillText({ tree: '🌲', rock: '🪨', pit: '🕳️' }[ob.kind as 'tree'], 30 + ob.lane * 100 + 35, y)
      if (y < H - 100 || true) g.fillText('🍬', 30 + row.cane * 100 + 35, y)
    }
    g.fillText(o.state.crashed ? '💥' : '🦌', 30 + o.state.lane * 100 + 35, H - 80)
    g.fillStyle = '#10213f'; g.font = '16px sans-serif'; g.fillText(`${o.state.metres}m  사탕 ${o.state.canes}  점수 ${o.score}`, 10, 22)
  }, done)
  return <><Canvas c={c} /><Pad><button onPointerDown={() => go(lane.current - 1)}>◀ 왼쪽 레인</button><button onPointerDown={() => go(lane.current + 1)}>오른쪽 레인 ▶</button></Pad></>
}

const bits = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]]
function Circuit({ run, done }: { run: Run; done: (n: number) => void }) {
  const o = run.outcome() as unknown as { won: boolean; state: { tiles: number[]; moves: number; lit: number[] } }
  const n = run.cfg.n as number
  useEffect(() => { if (o.won) done(run.outcome(Infinity).score) })
  return <div>
    <p>이동 {o.state.moves}회 · 켜진 전구 {o.state.lit.length}/{n * n}</p>
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${n}, 54px)`, gap: 3, justifyContent: 'center' }}>
      {o.state.tiles.map((m, i) => {
        const on = o.state.lit.includes(i)
        return <button key={i} aria-label={`타일 ${i + 1}`} onClick={() => { run.push(i); sfx.pickup() }} style={{ width: 54, height: 54, padding: 0, background: on ? '#3a3210' : '#13254a' }}>
          <svg viewBox="-27 -27 54 54" width={50} height={50}>
            {bits.map(([dx, dy, b]) => m & b ? <line key={b} x1={0} y1={0} x2={dx * 27} y2={dy * 27} stroke={on ? '#ffd24a' : '#7a8aa8'} strokeWidth={7} strokeLinecap="round" /> : null)}
            <circle r={i === 0 ? 11 : 6} fill={i === 0 ? '#52e08a' : on ? '#ffd24a' : '#4a5a78'} />
          </svg></button>
      })}
    </div>
  </div>
}

function Match({ run, done }: { run: Run; done: (n: number) => void }) {
  const [peek, setPeek] = useState<number[]>([])
  const o = run.outcome() as unknown as { won: boolean; state: { matched: number[]; first: number; moves: number } }
  useEffect(() => { if (o.won) done(run.outcome(Infinity).score) })
  const flip = (i: number) => {
    if (peek.length || o.state.matched.includes(i) || i === o.state.first) return
    const first = o.state.first
    run.push(i)
    if (first >= 0) { setPeek([first, i]); setTimeout(() => setPeek([]), 650) }
  }
  const cols = run.cfg.deck.length === 12 ? 4 : run.cfg.deck.length === 16 ? 4 : 6
  return <div>
    <p>시도 {o.state.moves}회 · 찾은 짝 {o.state.matched.length / 2}/{run.cfg.deck.length / 2}</p>
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 56px)`, gap: 6, justifyContent: 'center' }}>
      {run.cfg.deck.map((face: number, i: number) => {
        const open = o.state.matched.includes(i) || i === o.state.first || peek.includes(i)
        return <button key={i} aria-label={open ? run.cfg.symbols[face] : `카드 ${i + 1}`} onClick={() => flip(i)} style={{ width: 56, height: 64, fontSize: 28, padding: 0 }}>{open ? run.cfg.symbols[face] : '❔'}</button>
      })}
    </div>
  </div>
}

const cookieColors = ['#d99a4a', '#8b5a2b', '#f2d6a2', '#c64f4f']
function Cookie({ run, done }: { run: Run; done: (n: number) => void }) {
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 100); return () => clearInterval(id) }, [])
  const o = run.outcome() as unknown as { over: boolean; state: { round: number; idx: number; failed: boolean; showFrom: number; reveal: number } }
  const t = run.now(), st = o.state
  useEffect(() => { if (o.over) done(run.outcome(Infinity).score) })
  const since = t - st.showFrom
  const showing = since < st.reveal
  const lit = showing && since >= 500 ? Math.floor((since - 500) / 600) : -1
  const litCookie = lit >= 0 && lit < st.round ? run.cfg.seq[lit] : -1
  useEffect(() => { if (litCookie >= 0) note(330 + litCookie * 110) }, [lit])
  const press = (i: number) => { if (showing || o.over) return; note(330 + i * 110); run.push(i) }
  return <div>
    <p>라운드 {Math.min(st.round, 30)} · {showing ? '순서를 보세요' : `내 차례 ${st.idx}/${st.round}`}{st.failed ? ' · 틀렸어요' : ''}</p>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, maxWidth: 280, margin: '0 auto' }}>
      {cookieColors.map((c, i) => <button key={i} aria-label={`쿠키 ${i + 1}`} onClick={() => press(i)} disabled={showing}
        style={{ height: 110, fontSize: 40, background: litCookie === i ? '#fff3b0' : c, opacity: showing && litCookie !== i ? .55 : 1 }}>🍪</button>)}
    </div>
  </div>
}

function Toss({ run, done }: { run: Run; done: (n: number) => void }) {
  const [angle, setAngle] = useState(45), [power, setPower] = useState(18)
  const o = run.outcome() as unknown as { over: boolean; score: number; state: { thrown: number; results: { d: number; goal: boolean }[] } }
  useEffect(() => { if (o.over) done(run.outcome(Infinity).score) })
  const n = o.state.thrown, shot = run.cfg.shots[Math.min(n, 4)]
  const [path, setPath] = useState<[number, number][]>([])
  return <div>
    <p>던진 횟수 {n}/5 · 점수 {o.score} · 거리 {shot.d.toFixed(1)}m · 바람 {shot.wind > 0 ? '→' : '←'} {Math.abs(shot.wind).toFixed(1)}</p>
    <svg viewBox="0 0 360 160" width="min(92vw,360px)" style={{ background: '#0b1630', borderRadius: 12 }} aria-label="투척 화면">
      <line x1={10} y1={140} x2={350} y2={140} stroke="#7a8aa8" />
      <text x={10 + shot.d * 10} y={136} fontSize={22}>🧦</text>
      <polyline fill="none" stroke="#ffd24a" strokeWidth={2} points={path.map(([x, y]) => `${10 + x * 10},${140 - y * 10}`).join(' ')} />
    </svg>
    <label>각도 {angle}°<input type="range" min={10} max={80} value={angle} onChange={e => setAngle(Number(e.target.value))} /></label>
    <label>힘 {power}<input type="range" min={8} max={30} value={power} onChange={e => setPower(Number(e.target.value))} /></label>
    <button disabled={o.over} onClick={() => {
      setPath(flightPath(run.cfg, n, angle, power)); run.push(angle, power); sfx.fire()
    }}>🎁 던지기</button>
    {o.state.results.map((r, i) => <small key={i} style={{ display: 'block' }}>{i + 1}번째: {r.goal ? '골인!' : `${r.d.toFixed(1)}m 차이`}</small>)}
  </div>
}
const flightPath = (cfg: Cfg, i: number, a: number, p: number) => flight(cfg, i, a, p).path

const sizes = ['작은 상자', '중간 상자', '큰 상자'], ribbons = ['빨강', '초록', '파랑', '금색'], cards = ['메리 크리스마스', '해피 뉴 이어', '고마워요']
const ribbonColor = ['#d4363f', '#2f9e5b', '#3571d4', '#ffd24a']
function Wrap({ run, done }: { run: Run; done: (n: number) => void }) {
  const [pick, setPickState] = useState<[number, number, number]>([0, 0, 0])
  const pickRef = useRef<[number, number, number]>([0, 0, 0]) // fast taps must not read a stale render
  const setPick = (f: (p: [number, number, number]) => [number, number, number]) => { pickRef.current = f(pickRef.current); setPickState(pickRef.current) }
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 100); return () => clearInterval(id) }, [])
  const o = run.outcome() as unknown as { over: boolean; score: number; state: { order: number; start: number; streak: number } }
  useEffect(() => { if (o.over) done(run.outcome(Infinity).score) })
  const order = run.cfg.orders[Math.min(o.state.order, 7)]
  const left = Math.max(0, 10 - (run.now() - o.state.start) / 1000)
  const row = (label: string, names: string[], k: 0 | 1 | 2) => <Pad>{names.map((n, i) => <button key={n} aria-pressed={pick[k] === i}
    style={k === 1 ? { borderColor: ribbonColor[i], borderWidth: 3 } : undefined} onClick={() => setPick(p => { const q = [...p] as [number, number, number]; q[k] = i; return q })}>{label} {n}</button>)}</Pad>
  return <div>
    <p>주문 {Math.min(o.state.order + 1, 8)}/8 · 점수 {o.score} · 연속 {o.state.streak} · {left.toFixed(1)}초</p>
    <div role="status" style={{ background: '#13254a', borderRadius: 10, padding: 8 }}>주문서: <b>{sizes[order.size]}</b> · 리본 <b style={{ color: ribbonColor[order.ribbon] }}>{ribbons[order.ribbon]}</b> · 카드 <b>"{cards[order.card]}"</b></div>
    {row('', sizes, 0)}{row('리본', ribbons, 1)}{row('', cards, 2)}
    <button disabled={o.over} onClick={() => { run.push(...pickRef.current); sfx.pickup() }}>🎀 포장하기</button>
  </div>
}

function Carol({ run, done }: { run: Run; done: (n: number) => void }) {
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 100); return () => clearInterval(id) }, [])
  const o = run.outcome() as unknown as { over: boolean; score: number; state: { question: number; start: number; right: number } }
  useEffect(() => { if (o.over) done(run.outcome(Infinity).score) })
  const q = run.cfg.qs[Math.min(o.state.question, 5)], since = run.now() - o.state.start
  const shownEnd = quizShow(q.seq.length)
  const lit = since >= 500 && since < shownEnd ? Math.floor((since - 500) / 700) : -1
  useEffect(() => { if (lit >= 0 && lit < q.seq.length) note(262 + q.seq[lit] * 60) }, [lit, o.state.question])
  return <div>
    <p>문제 {Math.min(o.state.question + 1, 6)}/6 · 점수 {o.score}</p>
    <div style={{ fontSize: 56, minHeight: 72 }} aria-live="polite">{lit >= 0 && lit < q.seq.length ? quizSymbols[q.seq[lit]] : since < shownEnd ? '…' : '❓'}</div>
    {since >= shownEnd && <><p>{q.ask + 1}번째로 나온 장식은?</p>
      <Pad>{q.options.map((opt: number, i: number) => <button key={i} style={{ fontSize: 30 }} onClick={() => { run.push(i); sfx.pickup() }}>{quizSymbols[opt]}</button>)}</Pad></>}
  </div>
}

const views: Record<SoloId, (p: { run: Run; done: (n: number) => void }) => ReactNode> = {
  roll: Roll, rhythm: Rhythm, chimney: Chimney, runner: Runner, circuit: Circuit, match: Match, cookie: Cookie, toss: Toss, wrap: Wrap, carol: Carol,
}

// Keep the submitted log inside the 4 KB WebSocket frame: very long mashing logs are trimmed to a chronological prefix.
const fit = (log: Log) => { let n = log.length; while (n > 0 && JSON.stringify(log.slice(0, n)).length > 3300) n--; return log.slice(0, n) }

function Playing({ session, send }: { session: Session; send: Send }) {
  const run = useRun(session)
  const [submitted, setSubmitted] = useState(false)
  const done = () => { if (submitted) return; setSubmitted(true); send({ type: 'solo', action: 'submit', log: fit(run.log.current) }) }
  const View = views[session.game]
  return <View run={run} done={done} />
}

export function SoloOverlay({ send }: { send: Send }) {
  useSyncExternalStore(soloStore.subscribe, soloStore.snapshot, soloStore.snapshot)
  const s = soloStore.active(), result = soloStore.result()
  useEffect(() => {
    if (!s) return
    input.paused = true
    return () => { input.paused = false }
  }, [!!s])
  if (!s) return null
  const g = solo[s.game]
  const close = () => { if (!result) send({ type: 'solo', action: 'cancel' }); soloStore.close() }
  return <div role="dialog" aria-label={g.name} className="solo-overlay">
    <div className="solo-card">
      <header><b>{g.name}</b><button onClick={close} aria-label="게임 닫기">✕</button></header>
      <p>{g.blurb}</p>
      {!result ? <Playing key={s.seed} session={s} send={send} /> : <div role="status">
        <h2>{result.won ? '성공! ' : ''}점수 {result.score}</h2>
        <p>내 최고 기록 {result.best}</p>
        <Pad><button onClick={() => send({ type: 'solo', action: 'start', game: s.game, level: s.level })}>다시 하기</button>
          <button onClick={() => { send({ type: 'leaderboard' }); soloStore.close() }}>닫기</button></Pad></div>}
    </div>
  </div>
}
