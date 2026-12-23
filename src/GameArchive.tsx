'use client'
import { useEffect, useRef, useState } from 'react'
import { gameDocument } from './archive-document'

const games = [
  { id: 'combo', title: '콤보 아레나', mark: 'CA', tone: '#6dbdf3', description: '콤보를 연결하는 3D 아레나 대전', modes: '연습 · 대전', device: '키보드·마우스 권장' },
  { id: 'drone', title: '드론 월드', mark: 'DW', tone: '#82d5bc', description: '가상 드론을 조종하고 월드를 탐험하는 게임', modes: '탐험 · 온라인 1:1', device: 'PC 권장' },
  { id: 'smash', title: '주술 대난투', mark: 'JS', tone: '#d5a0f2', description: '캐릭터를 골라 펼치는 액션 대전', modes: '2인 로컬 · 온라인 1:1', device: '키보드·터치 지원' },
] as const

type GameId = typeof games[number]['id']
const storageKey = (id: GameId) => 'galaxy-archive:v1:' + id
// Only non-account gameplay data stays on the current browser.
function allowedKey(id: GameId, key: string) {
  if (key.length > 90) return false
  if (id === 'drone') return key === 'sdc2'
  if (id === 'smash') return ['jjsTutorialDone','jujutsuSmashProfile','jujutsuSmashRanking'].includes(key)
  return key.startsWith('comboArena.') && !['comboArena.accounts','comboArena.last'].includes(key) && !key.startsWith('comboArena.u.')
}
function loadProgress(id: GameId): Record<string,string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(id)) || '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([key,value]) =>
      allowedKey(id,key) && typeof value === 'string' && value.length <= 24000)) as Record<string,string>
  } catch { return {} }
}


export function GameArchive({ onExit }: { onExit: () => void }) {
  const [selected, setSelected] = useState<GameId | null>(null)
  const [doc, setDoc] = useState('')
  const [error, setError] = useState('')
  const frame = useRef<HTMLIFrameElement>(null)
  const fullscreenRoot = useRef<HTMLElement>(null)
  const nonce = useRef('')
  const activeRequest = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  const ownsFullscreen = useRef(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [fullscreenHint, setFullscreenHint] = useState('')
  function leaveFullscreen() {
    if (ownsFullscreen.current && document.fullscreenElement) {
      ownsFullscreen.current = false
      void document.exitFullscreen?.().catch(() => {})
    }
  }
  async function toggleFullscreen() {
    setFullscreenHint('')
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
        ownsFullscreen.current = false
      } else if (fullscreenRoot.current?.requestFullscreen) {
        await fullscreenRoot.current.requestFullscreen()
        ownsFullscreen.current = true
      } else setFullscreenHint('이 기기에서는 브라우저 화면을 최대 크기로 사용해요.')
    } catch {
      setFullscreenHint('브라우저 전체 화면이 지원되지 않아 최대 크기로 표시해요.')
    }
  }
  useEffect(() => {
    mounted.current = true
    const update = () => setFullscreen(!!document.fullscreenElement)
    update()
    document.addEventListener('fullscreenchange', update)
    return () => {
      mounted.current = false
      activeRequest.current?.abort()
      document.removeEventListener('fullscreenchange', update)
      leaveFullscreen()
    }
  }, [])
  useEffect(() => {
    if (!selected) return
    const listen = (event: MessageEvent) => {
      if (event.origin !== 'null' || event.source !== frame.current?.contentWindow) return
      const v = event.data
      if (!v || v.type !== 'galaxy-progress' || v.nonce !== nonce.current ||
          typeof v.key !== 'string' || !allowedKey(selected, v.key) ||
          !(v.value === null || (typeof v.value === 'string' && v.value.length <= 24000))) return
      const next = loadProgress(selected)
      if (v.value === null) delete next[v.key]
      else Object.defineProperty(next, v.key, { value: v.value, enumerable: true, configurable: true })
      try {
        const encoded = JSON.stringify(next)
        if (Object.keys(next).length <= 64 && encoded.length <= 64000) localStorage.setItem(storageKey(selected), encoded)
      } catch { /* game stays playable without browser storage */ }
    }
    addEventListener('message', listen)
    return () => removeEventListener('message', listen)
  }, [selected])
  async function play(id: GameId) {
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setSelected(id); setDoc(''); setError('')
    nonce.current = crypto.randomUUID()
    const token = nonce.current
    try {
      const res = await fetch('/game-archive/' + id, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      if (!res.ok) throw Error('게임 파일을 열 수 없어요. 마을 연결 상태를 확인해 주세요.')
      const source = await res.text()
      if (source.length > 600000 || !/<title\b/i.test(source)) throw Error('게임 파일이 올바르지 않아요.')
      if (mounted.current && nonce.current === token) setDoc(gameDocument(source,loadProgress(id),token))
    } catch (e) {
      if (mounted.current && !controller.signal.aborted) setError(e instanceof Error ? e.message : '게임을 불러오지 못했어요.')
    }
  }
  function back() {
    activeRequest.current?.abort()
    nonce.current = ''; setDoc(''); setSelected(null); setError(''); setFullscreenHint('')
    leaveFullscreen()
    document.exitPointerLock?.()
  }
  const game = games.find(g => g.id === selected)
  return <section ref={fullscreenRoot} className={game ? "game-archive playing" : "game-archive"}>
    {game ? <>
      <div className="archive-game-head">
        <div><strong>{game.title}</strong>{fullscreenHint && <small aria-live="polite">{fullscreenHint}</small>}</div>
        <button onClick={toggleFullscreen} aria-label={fullscreen ? '전체 화면 종료' : '전체 화면'}>{fullscreen ? '⤡ 화면 복원' : '⛶ 전체 화면'}</button>
        <button onClick={back}>게임 목록</button>
        <button onClick={() => { leaveFullscreen(); onExit() }}>마을로 돌아가기</button>
      </div>
      {error ? <div className="archive-loading"><p role="alert">{error}</p><button onClick={() => play(game.id)}>다시 시도</button></div> :
        doc ? <iframe ref={frame} title={game.title} className="archive-frame" srcDoc={doc} sandbox="allow-scripts allow-pointer-lock" allow="autoplay; fullscreen" allowFullScreen referrerPolicy="no-referrer" /> :
        <div className="archive-loading" role="status">게임을 불러오는 중…</div>}
    </> : <>
      <div className="archive-intro">
        <span className="archive-kicker">GALAXY CLASS · GAME ARCHIVE</span>
        <h2>우리 반이 만든 게임</h2>
        <p>친구들의 작품을 한곳에서 즐겨요. 게임을 선택하면 마을 화면은 일시 정지돼요.</p>
      </div>
      <div className="archive-grid">
        {games.map(g => <button key={g.id} className="archive-card" onClick={() => play(g.id)} aria-label={g.title + ' 플레이'}>
          <span className="archive-card-mark" style={{ color: g.tone, borderColor: g.tone }}>{g.mark}</span>
          <span className="archive-card-info"><strong>{g.title}</strong><small>{g.description}</small><small>{g.modes} · {g.device}</small></span>
          <span className="archive-card-arrow">▶</span>
        </button>)}
      </div>
      <p className="archive-foot">게스트 모드를 권장해요. 실제 학교·개인 계정 비밀번호는 입력하지 마세요. 게임 기록은 이 브라우저에만 저장되고, 온라인 대전은 연결 환경에 따라 달라질 수 있어요.</p>
    </>}
  </section>
}
