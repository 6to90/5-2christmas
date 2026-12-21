'use client'
import { decodeFrame } from './frames'
import dynamic from 'next/dynamic'
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { input, movement, resetInput } from './input'
import { nearest, counterAt, offering, places, sweets, INTERACTIONS, type Pose, type Records } from './world'
import { Events } from './Events'
import { FestivalPanel, ceremonyNames } from './FestivalPanel'
import { games, treasures, wallSpot, type FestivalView } from './festival'
import { vehicleKinds } from './vehicles'

const Game = dynamic(() => import('./Game'), {
  ssr: false,
  loading: () => <p className="loading">눈 내리는 마을을 준비하고 있어요…</p>,
})
class Graphics extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <p className="loading">
        3D를 열 수 없어요. WebGL을 확인한 후 <button onClick={() => location.reload()}>다시 시도</button>
      </p>
    ) : (
      this.props.children
    )
  }
}
let audio: AudioContext | undefined
function chime(notes = [659, 784, 988]) {
  if (!audio || audio.state !== 'running') return
  const ctx = audio
  notes.forEach((hz, i) => {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      at = ctx.currentTime + i * 0.14
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.075, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + 1)
  })
}
export default function Village({ me }: { me: { id: number; name: string } }) {
  const captureRef = useRef<(() => void) | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState('')
  const [data, setData] = useState<Records>()
  const [festival, setFestival] = useState<FestivalView>()
  const [online, setOnline] = useState<number[]>([])
  const [area, setArea] = useState(0),
    [action, setAction] = useState('')
  const [panel, setPanel] = useState(''),
    [step, setStep] = useState(0),
    [letter, read] = useState(0)
  const [low, setLow] = useState(innerWidth < 800),
    [sound, setSound] = useState(false),
    [photo, setPhoto] = useState(false)
  const [notice, notify] = useState(''),
    [lost, setLost] = useState(false)
  const [found, collect] = useState<number[]>([])
  const [zoom, setZoom] = useState(input.zoom)
  const show = useCallback((tab: string, n = 0, l = 0) => {
    resetInput()
    document.exitPointerLock?.()
    input.paused = !!tab
    setPanel(tab)
    setStep(n)
    read(l)
    setZoom(input.zoom)
    if (tab) {
      modal.current?.showModal()
      modal.current?.scrollTo(0, 0)
    } else modal.current?.close()
  }, [])
  const open = useCallback((id: number) => show('이벤트', id ? 2 : 0, id), [show])
  const fail = useCallback(() => setLost(true), [])
  const useLow = useCallback(() => setLow(true), [])
  function send(m: object) {
    if (socket.current?.readyState === 1) socket.current.send(JSON.stringify(m))
    else notify('연결을 복구한 후 다시 시도해 주세요.')
  }
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 3600)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    input.self = me.id
    let stopped = false,
      retry = 0,
      timer = 0,
      last = 0,
      ids = '',
      lastFrame = 0
    function connect() {
      void (async () => {
        try {
          const response = await fetch('/session', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
          if (!response.ok) throw Error('WebSocket 티켓 요청 실패: ' + response.status)
          const current = await response.json()
          if (!current?.ticket) {
            location.reload()
            return
          }
          if (stopped) return
          const socketOrigin = (process.env.GAME_SERVER_ORIGIN || location.origin).replace(/^http/, 'ws')
          const ws = new WebSocket(socketOrigin + '/live?ticket=' + encodeURIComponent(current.ticket))
          ws.binaryType = 'arraybuffer'
          socket.current = ws
          lastFrame = performance.now()
          ws.onopen = () => {
            retry = 0
            setStatus('')
          }
          ws.onmessage = (e) => {
            const m = typeof e.data === 'string' ? JSON.parse(e.data) : decodeFrame(new Uint8Array(e.data))
            if (m.error) notify(m.error)
            if (m.ok) {
              notify(m.ok === 'memory' || m.ok === 'letter' || m.ok === 'vote' ? '저장했습니다.' : '처리했습니다.')
              chime()
            }
            if (m.sound) {
              chime(m.sound === 'bell' ? [880, 1320] : [523, 659])
              const snack = m.counter >= 0 ? offering(m.counter)[1] : '쿠키'
              notify(
                m.sound === 'bell'
                  ? '마을 종이 울렸어요!'
                  : (m.from === me.id ? '친구들에게 나눠 줬어요 · ' : '친구가 나눠 줬어요 · ') + snack,
              )
            }
            if (m.records) setData(m.records)
            if (m.vehicles) input.vehicles = m.vehicles
            if (m.festival) {
              input.festival = m.festival
              input.festivalAt = performance.now()
              setFestival(m.festival)
            }
            if (m.effect?.kind === 'throw') {
              input.effects = [...input.effects.slice(-14), { ...m.effect, at: performance.now() }]
            }
            if (!m.poses) return
            lastFrame = performance.now()
            retry = 0
            setStatus('')
            input.train = m.train
            input.trainTime = lastFrame
            const poses: Pose[] = m.poses
            input.poses = new Map(poses.map((p) => [p.id, p]))
            const next = poses.map((p) => p.id)
            if (next.join() !== ids) {
              ids = next.join()
              setOnline(next)
            }
            const p = input.poses.get(me.id)
            if (!p) return
            const { index, distance } = nearest(p.x, p.z)
            const counter = counterAt(p.x, p.z)
            const plaza = Math.hypot(p.x, p.z) < 30
            const desk = INTERACTIONS.LetterWritingInteraction.some((d) => Math.hypot(d.x - p.x, d.z - p.z) <= d.r)
            setArea(plaza ? 0 : index)
            const nearbyVehicle = input.vehicles.find(v => !v.driver && Math.hypot(p.x - v.x, p.z - v.z) <= 5)
            setAction(
              p.state === 'ride'
                ? '열차 하차'
                : p.state === 'wait'
                  ? '열차 대기 취소'
                  : p.state === 'drive'
                    ? '차량 하차'
                    : Math.hypot(p.x - wallSpot.x, p.z - wallSpot.z) < 4
                      ? '메시지 월'
                    : nearbyVehicle
                      ? vehicleKinds[nearbyVehicle.kind].label + ' 탑승'
                  : desk
                    ? '편지 쓰기'
                    : counter >= 0
                      ? offering(counter)[1] + ' 나누기'
                      : plaza
                        ? '소원 트리'
                        : distance < (index === 5 ? 3.9 : index === 7 ? 18 : 10)
                          ? places[index].action
                          : '',
            )
          }
          ws.onclose = (e) => {
            if (stopped) return
            resetInput()
            if (e.code === 4001) {
              setStatus('다른 창에서 접속했습니다.')
              return
            }
            setStatus('')
            if (!stopped) timer = window.setTimeout(connect, Math.min(3000, 300 * 2 ** retry++))
          }
        } catch (error) {
          if (!stopped) {
            console.error('맵 서버 연결 실패', error)
            setStatus('맵 서버 연결 실패 · 재시도 중…')
            timer = window.setTimeout(connect, Math.min(3000, 300 * 2 ** retry++))
          }
        }
      })()
    }
    connect()
    let moving = false
    const interval = setInterval(() => {
      const ws = socket.current
      if (!ws || ws.readyState !== 1) return
      if (performance.now() - lastFrame > 12000) {
        ws.close()
        return
      }
      const m = movement(input.poses.get(me.id)?.state === 'drive'),
        active = !!(m.x || m.z || m.jump)
      if (active || moving || m.type === 'drive' || performance.now() - last > 2500) {
        ws.send(JSON.stringify(m))
        last = performance.now()
      }
      moving = active
    }, 66)
    return () => {
      stopped = true
      clearInterval(interval)
      clearTimeout(timer)
      socket.current?.close()
      input.vehicles = []
      input.festival = undefined
      input.effects = []
      resetInput()
    }
  }, [me.id])
  function throwSnow() {
    const angle = input.yaw + Math.PI
    send({ type: 'festival', action: 'throw', yaw: Math.atan2(Math.sin(angle), Math.cos(angle)) })
  }
  function travel(index: number) {
    send({ type: 'travel', index })
    show('')
    chime()
  }
  function interact() {
    const p = input.poses.get(me.id)
    const ev = festival?.event
    const score = ev?.scores.find(s => s.id === me.id)
    if (p && ev?.kind === 'treasure' && ev.phase === 'running' && score) {
      const index = treasures.findIndex((t, i) => !score.found.includes(i) && Math.hypot(p.x - t.x, p.z - t.z) < 3)
      if (index >= 0) return send({ type: 'festival', action: 'collect', index })
    }
    if (!action) return
    if (action === '메시지 월') show('메시지 월')
    else if (action.startsWith('열차 ')) send({ type: 'ride' })
    else if (action === '차량 하차') send({ type: 'vehicle' })
    else if (action.endsWith(' 탑승')) {
      const p = input.poses.get(me.id)
      const index = input.vehicles.findIndex(v => p && !v.driver && Math.hypot(p.x - v.x, p.z - v.z) <= 5)
      if (index >= 0) send({ type: 'vehicle', index })
    }
    else if (action.endsWith(' 나누기')) send({ type: 'cookie' })
    else if (action === '편지 쓰기' || area === 0 || area === 10) show('이벤트', 2)
    else if (area === 7 || area === 9) show('이벤트', area === 7 ? 1 : 0)
    else if (area === 5) send({ type: 'ride' })
    else if (area === 1) send({ type: 'bell' })
    else if (area === 13 || area === 15 || area === 18) show('활동')
    else if (area === 14) notify('주차 칸의 빈 차량에 다가가 E를 누르세요.')
    else if (area === 16) show('시상식')
    else if (area === 2) {
      const p = input.poses.get(me.id)!
      const i = sweets.findIndex(([x, z], i) => !found.includes(i) && Math.hypot(p.x - x, p.z - z) < 2.6)
      if (i < 0) notify('분홍 사탕 가까이 다가가세요.')
      else {
        collect([...found, i])
        chime()
        notify('사탕 ' + (found.length + 1) + ' / 5 · 작업실에서 포장하세요.')
      }
    } else if (area === 8) {
      if (found.length < 5) notify('사탕 숲에서 분홍 사탕 5개를 모아 오세요. 현재 ' + found.length + '개')
      else {
        collect([])
        send({ type: 'celebrate' })
        notify('선물 포장 완료! 🎁')
        chime()
      }
    } else setPhoto(true)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (photo) setPhoto(false)
        else if (!panel && !document.pointerLockElement) show('설정')
        return
      }
      if (panel || photo || e.repeat) return
      if (e.code === 'KeyE') interact()
      if (e.code === 'KeyM') show('지도')
      if (e.code === 'KeyV') send({ type: 'wave' })
      if (e.code === 'KeyQ' && festival?.event && ['snow', 'teams'].includes(festival.event.kind)) throwSnow()
      if (input.poses.get(me.id)?.state === 'drive') {
        if (e.code === 'KeyF') send({ type: 'vehicle', recover: true })
        if (e.code === 'KeyC') input.chase = !input.chase
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const event = festival?.event
  const score = event?.scores.find(s => s.id === me.id)
  const driving = input.vehicles.find(v => v.driver === me.id)
  const nearTreasure = event?.kind === 'treasure' && event.phase === 'running' && score &&
    treasures.some((t, i) => {
      const p = input.poses.get(me.id)
      return p && !score.found.includes(i) && Math.hypot(p.x - t.x, p.z - t.z) < 3
    })
  return (
    <>
      {lost ? (
        <p className="loading">
          그래픽 연결이 끊겼습니다. <button onClick={() => location.reload()}>다시 불러오기</button>
        </p>
      ) : (
        data &&
        online.length > 0 && (
          <Graphics>
            <Game
              id={me.id}
              captureRef={captureRef}
              online={online}
              records={data}
              low={low}
              photo={photo}
              paused={!!panel}
              found={found}
              open={open}
              fail={fail}
              useLow={useLow}
            />
          </Graphics>
        )
      )}
      {photo ? (
        <nav className="return">
          <button
            onClick={() => {
              if (lost || !captureRef.current) return notify('마을 화면이 준비된 후 다시 시도해 주세요.')
              try {
                captureRef.current()
              } catch {
                notify('이 기기에서 사진을 저장하지 못했어요.')
              }
            }}
          >
            사진 저장
          </button>
          <button onClick={() => setPhoto(false)}>촬영 모드 끝내기</button>
        </nav>
      ) : (
        <>
          <header className="hud">
            <div>
              <b>{me.name}</b> <span>● {online.length}명</span>
              <small>{places[area].name}</small>
            </div>
            <nav>
              <button onClick={() => show('지도')}>지도</button>
              <button onClick={() => show('이벤트')}>이벤트</button>
              <button onClick={() => show('활동')}>페스티벌</button>
              <button onClick={() => show('설정')}>설정</button>
            </nav>
          </header>
          <div className="actions">
            <button aria-label="손 흔들기" onClick={() => send({ type: 'wave' })}>
              👋
            </button>
            {(action || nearTreasure) && (
              <button className="interact" onClick={interact}>
                <kbd>E </kbd>
                {nearTreasure ? '보물 확인' : action}
                {area === 2 ? ' ' + found.length + '/5' : ''}
              </button>
            )}
            {score && event?.phase === 'running' && ['snow', 'teams'].includes(event.kind) &&
              <button onClick={throwSnow}>눈덩이 Q · ♥ {score.health}</button>}
            {action === '차량 하차' && (
              <>
                <button onClick={() => (input.chase = !input.chase)}>카메라 C</button>
                <button onClick={() => send({ type: 'vehicle', recover: true })}>차량 복구 F</button>
              </>
            )}
            <button aria-label="축하하기" onClick={() => send({ type: 'celebrate' })}>
              🎉
            </button>
          </div>
          {driving && <div className="speed">{vehicleKinds[driving.kind].label} · {Math.round(Math.abs(driving.speed) * 3.6)} km/h</div>}
          {(event || (festival && festival.ceremony.phase !== 'idle' && festival.ceremony.phase !== 'ended')) && (
            <div className="festival-live">
              {event && (
                <button onClick={() => show('활동')}>
                  {games[event.kind]}{event.phase === 'lobby' ? ' · 참가 신청' : event.phase === 'finished' ? ' · 결과' :
                    ` · ${Math.max(0, Math.ceil((event.ends - (festival?.now ?? 0)) / 1000))}초`}
                </button>
              )}
              {festival && festival.ceremony.phase !== 'idle' && festival.ceremony.phase !== 'ended' &&
                <button onClick={() => show('시상식')}>{ceremonyNames[festival.ceremony.phase]}</button>}
            </div>
          )}
        </>
      )}
      {(status || (!panel && notice)) && <aside role="status">{status || notice}</aside>}
      <dialog ref={modal} onCancel={() => show('')} aria-label={panel}>
        <div className="bar">
          <strong>✦ {panel}</strong>
          <button aria-label="닫기" onClick={() => show('')}>
            ✕
          </button>
        </div>
        {(notice || status) && <div role="status">{status || notice}</div>}
        {panel === '이벤트' && data && (
          <Events
            step={step}
            go={(n) => {
              setStep(n)
              modal.current?.scrollTo(0, 0)
            }}
            id={me.id}
            data={data}
            send={send}
            letter={letter}
            voting={festival?.voting ?? 'closed'}
            read={read}
          />
        )}
        {festival && data && ['활동', '메시지 월', '친구', '시상식', '관리'].includes(panel) &&
          <FestivalPanel view={festival} tab={panel} data={data} id={me.id} online={online} send={send}
            go={show} travel={travel} throwSnow={() => { throwSnow(); show('') }} />}
        {panel === '지도' && (
          <>
            <h2>어디로 떠날까요?</h2>
            <p>마켓 길 끝의 전구 아치를 지나면 아이스링크예요. 아래에서 모일 장소를 누르면 바로 이동해요.</p>
            <div className="destinations">
              {[11, 12, ...places.map((_, i) => i).filter(i => i !== 11 && i !== 12)].map((i) => (
                <button
                  key={i}
                  onClick={() => travel(i)}
                >
                  {places[i].name}
                  <small>{places[i].action}</small>
                </button>
              ))}
            </div>
          </>
        )}
        {panel === '설정' && (
          <>
            <label>
              카메라 거리
              <input
                type="range"
                min={3}
                max={14}
                value={zoom}
                onChange={(e) => setZoom((input.zoom = Number(e.target.value)))}
              />
            </label>
            <button onClick={() => setLow(!low)}>그래픽 · {low ? '절전' : '고화질'}</button>
            <button
              onClick={async () => {
                try {
                  audio ??= new AudioContext()
                  if (sound) await audio.suspend()
                  else await audio.resume()
                  setSound(!sound)
                  chime()
                } catch {
                  notify('소리를 재생할 수 없습니다.')
                }
              }}
            >
              효과음 · {sound ? '켜짐' : '꺼짐'}
            </button>
            <button
              onClick={async () => {
                try {
                  if (document.fullscreenElement) await document.exitFullscreen()
                  else await document.documentElement.requestFullscreen()
                } catch {
                  notify('이 브라우저에서는 전체 화면을 사용할 수 없습니다.')
                }
              }}
            >
              전체 화면
            </button>
            <button
              onClick={() => {
                show('')
                setPhoto(true)
              }}
            >
              촬영 모드
            </button>
            <button onClick={() => travel(0)}>시작 광장으로 복귀</button>
            <p>PC에서는 M으로 지도, V로 인사, E로 상호작용합니다. 마우스 고정은 Esc로 풀 수 있어요.</p>
            <p>터치 화면 왼쪽을 밀어 이동하고 끝까지 밀어 달리세요. 오른쪽을 드래그하면 시점이 바뀝니다.</p>
          </>
        )}
      </dialog>
    </>
  )
}
