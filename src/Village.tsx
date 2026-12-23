'use client'
import { decodeFrame } from './frames'
import { HttpLiveClient } from './http-live-client'
import { GameArchive } from './GameArchive'
import { developerLetter, developerLetterAction, developerLetterPanel, nearDeveloperBoard } from './developer-letter'
import { preferLowQuality, operationsShortcut } from './input-device'
import dynamic from 'next/dynamic'
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { rideLabel } from './train'
import { OperationsPanel, Spectator } from './Spectator'
import type { StaffView } from './operations'
import { input, movement, resetInput, type ViewMode } from './input'
import { voiceClient } from './voice-client'
import { AdminTools } from './AdminTools'
import { applyCamera, defaults, loadCamera, type CameraSettings } from './camera-settings'
import { ambience } from './sfx'
import { nearSeat, onBryantIce, seatTaken, secrets } from './park'
import { nearest, counterAt, offering, places, sweets, PLAZA, INTERACTIONS, type Pose, type Records } from './world'
import { Events } from './Events'
import { FestivalPanel, ceremonyNames } from './FestivalPanel'
import { games, wallSpot, type FestivalView } from './festival'
import { vehicleKinds } from './vehicles'
import { advancePractice, freshPractice, nearRaceTrack, practiceGates, practiceLaps, racePlace } from './practice-race'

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
  const socket = useRef<WebSocket | HttpLiveClient | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState('연결 중…')
  const [staff, setStaff] = useState<StaffView>()
  const [countdown, setCountdown] = useState(0)
  const [cameraVersion, refreshCamera] = useState(0)
  const watching = !!staff?.watching
  const [data, setData] = useState<Records>()
  const [festival, setFestival] = useState<FestivalView>()
  const [online, setOnline] = useState<number[]>([])
  const foundSecrets = useRef(new Set<number>())
  const adminShown = useRef(false)
  const [cam, setCam] = useState<CameraSettings>(defaults)
  useEffect(() => { const s = loadCamera(); setCam(s); applyCamera(s) }, [])
  const camera = (change: Partial<CameraSettings>) => { const s = { ...cam, ...change }; setCam(s); applyCamera(s); setZoom(s.zoom) }
  const practice = useRef(freshPractice())
  const [raceHud,setRaceHud] = useState('')
  const raceText = useRef('')
  const [area, setArea] = useState(0),
    [action, setAction] = useState('')
  const [panel, setPanel] = useState(''),
    [step, setStep] = useState(0),
    [letter, read] = useState(0)
  const [low, setLow] = useState(() => preferLowQuality(innerWidth, navigator.hardwareConcurrency, (navigator as Navigator & {deviceMemory?:number}).deviceMemory)),
    [sound, setSound] = useState(false),
    [photo, setPhoto] = useState(false)
  const [notice, notify] = useState(''),
    [lost, setLost] = useState(false)
  const [found, collect] = useState<number[]>([])
  const [zoom, setZoom] = useState(input.zoom)
  const [recoveryCode, setRecoveryCode] = useState('')
  const [recoverySaved, setRecoverySaved] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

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
  function prepareLogout() {
    setRecoveryCode(Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join(''))
    setRecoverySaved(false)
    show('로그아웃')
  }
  async function logout() {
    if (!recoverySaved || loggingOut) return
    setLoggingOut(true)
    try {
      const res = await fetch('/session', { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recoveryCode }) })
      const value = await res.json()
      if (!res.ok || !value?.loggedOut) {
        notify(typeof value === 'string' ? value : '로그아웃을 실패했어요. 복구 코드를 보관한 후 다시 시도해 주세요.')
        return
      }
      location.replace('/')
    } catch { notify('연결을 확인해 주세요. 복구 코드는 꼭 보관해 주세요.') }
    finally { setLoggingOut(false) }
  }
  function send(m: object) {
    if (socket.current?.readyState === 1) socket.current.send(JSON.stringify(m))
    else notify('연결을 복구한 후 다시 시도해 주세요.')
  }
  function watch(mode: ViewMode, target = 0, car = input.camera.car) {
    if (!staff) return
    if (!watching) send({ type:'observe', active:true })
    Object.assign(input.camera, { mode, target, car })
    refreshCamera(n => n + 1)
    show('')
  }
  function exitWatch() {
    if (staff?.role !== 'SPECTATOR') send({ type:'observe', active:false })
    document.exitPointerLock?.()
  }
  function takePhoto(active: boolean) {
    input.photo = active
    input.camera.mode = 'free'
    resetInput()
    setCountdown(0)
    setPhoto(active)
  }
  useEffect(() => {
    if (!countdown) return
    const timer = setTimeout(() => {
      setCountdown(countdown - 1)
      if (countdown === 1) {
        try { captureRef.current?.() }
        catch { notify('이 기기에서 사진을 저장하지 못했어요.') }
      }
    }, 1000)
    return () => clearTimeout(timer)
  }, [countdown])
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
    let useHttp = false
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
          const ws = useHttp ? new HttpLiveClient(current.ticket) : new WebSocket(socketOrigin + '/live?ticket=' + encodeURIComponent(current.ticket))
          const deadline = window.setTimeout(() => { if (ws.readyState === 0) ws.close() }, 6000)
          ws.binaryType = 'arraybuffer'
          socket.current = ws
          lastFrame = performance.now()
          ws.onopen = () => {
            clearTimeout(deadline)
            input.httpMode = ws instanceof HttpLiveClient
            voiceClient.attach(d => ws.send(JSON.stringify(d)), me.id)
            retry = 0
            setStatus('')
          }
          ws.onmessage = (e: MessageEvent) => {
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
            if (m.voice) voiceClient.handle(m.voice)
            if (m.review) window.alert('신고된 편지 · 열람 기록이 남습니다.\n\n' + m.review)
            if (m.staff) {
              input.watching = m.staff.watching
              setStaff(m.staff)
              if (!adminShown.current && (m.staff.role === 'SUPER_ADMIN' || m.staff.role === 'OPERATOR')) { adminShown.current = true; show('관리') } // staff land on the control panel at login
            }
            if (m.records) {
              if (m.records.unlocked && input.festival?.unlocked === false) notify('편지와 오너먼트가 열렸어요!')
              setData(m.records)
            }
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
            input.poseAt = lastFrame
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
            if (input.watching && input.camera.target && !input.poses.has(input.camera.target)) {
              input.camera.target = 0
              input.camera.mode = 'free'
              notify('관전 대상이 나가 자유 카메라로 돌아왔어요.')
            }
            const p = input.poses.get(me.id)
            if (!p) return
            const activeRace=input.festival?.event?.kind==='race' && ['countdown','running'].includes(input.festival.event.phase)
            const localRace=p.state==='drive' && !activeRace && nearRaceTrack(p.x,p.z)
            practice.current=localRace ? advancePractice(practice.current,p,performance.now()) : freshPractice()
            const pr=practice.current
            input.practiceGate=localRace && !pr.finished ? pr.target : -1
            const text=localRace ? pr.finished ? `완주! · ${((pr.finished-pr.started)/1000).toFixed(1)}초` : pr.started ? `연습 ${pr.laps+1}/${practiceLaps}랩 · 체크포인트 ${pr.target||practiceGates.length}/${practiceGates.length} · ${Math.floor((performance.now()-pr.started)/1000)}초` : '출발선을 지나면 연습 레이스 시작' : ''
            if(text!==raceText.current){raceText.current=text;setRaceHud(text)}
            const { index, distance } = nearest(p.x, p.z)
            const counter = counterAt(p.x, p.z)
            const plaza = Math.hypot(p.x, p.z) < PLAZA
            const desk = INTERACTIONS.LetterWritingInteraction.some((d) => Math.hypot(d.x - p.x, d.z - p.z) <= d.r)
            setArea(plaza ? 0 : index)
            const here = index === 21 && distance < 12 ? 'cafe' : index === 20 && distance < 24 ? 'park' : 'outdoor'
            if (here !== sound) { sound = here; ambience(here) }
            const seat = nearSeat(p.x, p.z)
            const nearbyVehicle = input.vehicles.find(v => !v.driver && Math.hypot(p.x - v.x, p.z - v.z) <= 5)
            setAction(
              rideLabel(p, m.train) || (p.state === 'drive'
                    ? '차량 하차'
                    : p.state === 'sit'
                      ? '일어나기'
                    : seat && !seatTaken(seat, input.poses.values(), me.id)
                      ? '앉기'
                    : nearDeveloperBoard(p.x, p.z)
                      ? developerLetterAction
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
                          : ''),
            )
          }
          ws.onclose = (e: CloseEvent) => {
            clearTimeout(deadline)
            if (stopped) return
            input.httpMode = false
            resetInput()
            if (e.code === 4004 || e.code === 4005 || e.code === 4010) {
              setStaff(undefined)
              setData(undefined)
              input.watching = false
              show('')
              if (e.code === 4004) setStatus('운영자가 퇴장시켰습니다. 다시 입장하려면 새로고침하세요.')
              else location.reload()
              return
            }
            if (e.code === 4001) {
              setStatus('다른 창에서 접속했습니다.')
              return
            }
            if (e.code === 4003 || e.code === 4006) { location.replace('/'); return }
            if (e.code === 1008 || e.code === 1007) {
              setStatus('연결이 제한되었습니다. 새로고침해 주세요.')
              return
            }
            if (!useHttp && (e.code === 1006 || e.code === 1000)) {
              useHttp = true
              setStatus('호환 연결 중…')
              timer = window.setTimeout(connect, 300)
              return
            }
            setStatus('연결이 끊겼어요 · 재연결 중…')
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
    let sound = ''
    const interval = setInterval(() => {
      const ws = socket.current
      if (!ws || ws.readyState !== 1) return
      if (performance.now() - lastFrame > 12000) {
        ws.close()
        return
      }
      if (input.watching || input.photo) return
      const m: Record<string, unknown> & ReturnType<typeof movement> = movement(input.poses.get(me.id)?.state === 'drive'),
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
      input.watching = input.photo = input.httpMode = false
      input.vehicles = []
      input.festival = undefined
      input.effects = []
      resetInput()
    }
  }, [me.id, show])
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
    if (!action) return
    if (action === '앉기' || action === '일어나기') return send({ type: 'sit' })
    if (action === developerLetterAction) show(developerLetterPanel)
    else if (action === '메시지 월') show('메시지 월')
    else if (action.startsWith('열차 ')) send({ type: 'ride', action: action === '열차 탑승' ? 'board' : undefined })
    else if (action === '차량 하차') send({ type: 'vehicle' })
    else if (action.endsWith(' 탑승')) {
      const p = input.poses.get(me.id)
      const index = input.vehicles.findIndex(v => p && !v.driver && Math.hypot(p.x - v.x, p.z - v.z) <= 5)
      if (index >= 0) send({ type: 'vehicle', index })
    }
    else if (action.endsWith(' 나누기')) send({ type: 'cookie' })
    else if (action === '편지 쓰기' || area === 0 || area === 10) show('이벤트', 2)
    else if (area === 7 || area === 9) show('이벤트', area === 7 ? 1 : 0)
    else if (area === 5) send({ type: 'ride', action: 'board' })
    else if (area === 1) send({ type: 'bell' })
    else if (area === 18) show('게임 아카이브')
    else if (area === 13 || area === 15) show('활동')
    else if (area === 20) {
      const p = input.poses.get(me.id)!
      const s = secrets.findIndex((q, i) => !foundSecrets.current.has(i) && Math.hypot(p.x - q.x, p.z - q.z) < 3)
      if (s < 0) notify('반짝이는 보석 모양에 가까이 다가가 보세요. 찾은 선물 ' + foundSecrets.current.size + ' / ' + secrets.length)
      else { foundSecrets.current.add(s); chime(); notify(secrets[s].text + ' (' + foundSecrets.current.size + ' / ' + secrets.length + ')') }
    }
    else if (area === racePlace) show('레이싱 안내')
    else if (area === 14) notify('대여소의 차량에 다가가 E를 누르면 계속 이용할 수 있어요.')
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
    } else takePhoto(true)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && !!e.target.closest('input,textarea,select,[contenteditable="true"]')
      if (operationsShortcut(e.code, e.repeat, typing, photo, staff?.role, !!festival?.admin)) {
        e.preventDefault()
        show(panel === '관리' ? '' : '관리')
        return
      }
      if (e.key === 'Escape') {
        if (photo) takePhoto(false)
        else if (!panel && watching) exitWatch()
        else if (!panel && !document.pointerLockElement) show('설정')
        return
      }
      if (panel || photo || e.repeat) return
      if (staff && ['F1','F2','F3','F4'].includes(e.code)) {
        e.preventDefault()
        const id = input.camera.target || online.find(v => v !== me.id)
        if (e.code === 'F4' && festival?.admin) show('관리')
        else if (e.code === 'F1') watch('free')
        else if (id) watch(e.code === 'F2' ? 'first' : 'third', id)
        return
      }
      if (watching) return
      if (e.code === 'KeyE') interact()
      if (e.code === 'KeyM') show('지도')
      if (e.code === 'KeyV') {
        const mine = input.poses.get(me.id)
        if (mine && (mine.state === 'ride' || mine.state === 'aisle')) input.seatThird = !input.seatThird
        else input.first = !input.first
        notify(input.seatThird && (mine?.state === 'ride' || mine?.state === 'aisle') ? '3인칭 시점' : input.first ? '1인칭 시점' : '3인칭 시점')
      }
      if (e.code === 'KeyB') send({ type: 'wave' })
      if (e.code === 'KeyQ' && festival?.event && ['snow', 'teams'].includes(festival.event.kind)) throwSnow()
      if (input.poses.get(me.id)?.state === 'drive') {
        if (e.code === 'KeyF' || e.code === 'KeyR') send({ type: 'vehicle', recover: true })
        if (e.code === 'KeyC') input.chase = !input.chase
      }
    }
    const click = (_e: MouseEvent) => {}
    addEventListener('keydown', key)
    return () => { removeEventListener('keydown', key) }
  })
  const event = festival?.event
  const score = event?.scores.find(s => s.id === me.id)
  const driving = input.vehicles.find(v => v.driver === me.id)
  return (
    <>
      {lost ? (
        <p className="loading">
          그래픽 연결이 끊겼습니다. <button onClick={() => location.reload()}>다시 불러오기</button>
        </p>
      ) : (
        data &&
        (online.length > 0 || watching) && (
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
              staff={!!staff && staff.role !== 'PLAYER'}
            />
          </Graphics>
        )
      )}
      {photo ? (
        <nav className="return">
          <button disabled={!!countdown} onClick={() => {
            if (lost || !captureRef.current) return notify('마을 화면이 준비된 후 다시 시도해 주세요.')
            setCountdown(3)
          }}>{countdown || '사진 저장'}</button>
          <button onClick={() => takePhoto(false)}>촬영 모드 끝내기</button>
        </nav>
      ) : watching && data ? (
        <Spectator key={cameraVersion} people={data.people} online={online} watch={watch} exit={exitWatch}
          manage={() => show('관리')} logout={prepareLogout} locked={staff.role === 'SPECTATOR'} />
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
            {(action) && (
              <button className="interact" onClick={interact}>
                <kbd>E </kbd>
                {action}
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
          {driving && <div className="speed">{vehicleKinds[driving.kind].label} · {Math.round(Math.abs(driving.speed) * 3.6)} km/h{raceHud && <small style={{display:"block"}}>{raceHud}</small>}{event?.kind==='race' && score && event.phase==='running' && <small style={{display:"block"}}>{score.finish?'완주!':`공식 ${score.lap+1}/${practiceLaps}랩 · 체크포인트 ${score.checkpoint||practiceGates.length}/${practiceGates.length}`}</small>}</div>}
          {festival && (festival.director.notice || festival.director.announcement) &&
            <button className="broadcast" onClick={() => show('활동')}>{festival.director.announcement || festival.director.notice}</button>}
          {(event || (festival && festival.ceremony.phase !== 'idle' && festival.ceremony.phase !== 'ended')) && (
            <div className="festival-live">
              {event && (
                <button onClick={() => show('활동')}>
                  {games[event.kind]}{event.phase === 'lobby' ? ' · 참가 신청' : event.phase === 'finished' ? ' · 결과' : event.phase === 'cancelled' ? ' · 취소' : event.pausedAt ? ' · 일시정지' :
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
      <dialog ref={modal} onCancel={() => show('')} aria-label={panel} className={panel === '게임 아카이브' ? 'archive-dialog' : undefined}>
        <div className="bar">
          <strong>✦ {panel}</strong>
          <button aria-label="닫기" onClick={() => show('')}>
            ✕
          </button>
        </div>
        {(notice || status) && <div role="status">{status || notice}</div>}
        {panel === '레이싱 안내' && <>
          <h2>GALAXY RACING · 자유 연습</h2>
          <p>약 206m 순환 코스를 두 바퀴 달려 보세요. 차량에 탑승한 뒤 체크무늬 출발선부터 빛나는 체크포인트를 순서대로 통과하면 기록이 표시됩니다.</p>
          <p>PC: W/S 가속·후진, A/D 조향, Space 브레이크. 모바일: 이동 조이스틱으로 운전하고 브레이크 버튼을 사용하세요.</p>
          <button onClick={()=>travel(14)}>차량 대여소로 이동</button>
          <button onClick={()=>show('')}>레이싱 트랙으로 돌아가기</button>
        </>}
        {panel === '게임 아카이브' && <GameArchive onExit={() => show('')} />}
        {panel === developerLetterPanel && (
          <article className="developer-letter">
            <div className="developer-letter-cover">
              <span>CHRISTMAS 2026 · GALAXY CLASS</span>
              <h2>{developerLetter.title}</h2>
              <small>은하수반 친구들에게 전하는 개발자의 편지</small>
            </div>
            <div className="developer-letter-body">
              {developerLetter.paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
              <div className="developer-letter-signoff">
                <strong>{developerLetter.closing}</strong>
                <span>2026.12 · 개발자 {developerLetter.author}</span>
                <span>{developerLetter.afterword}</span>
              </div>
            </div>
            <button className="gold" onClick={() => show('')}>마을로 돌아가기</button>
          </article>
        )}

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
            categories={festival?.categories}
            voting={festival?.voting ?? 'closed'}
            read={read}
          />
        )}
        {panel === '관리' && staff && festival?.admin && data &&
          <AdminTools send={send} online={online} self={me.id} name={n => data.people.find(p => p.id === n)?.name ?? '#' + n} />}
        {panel === '관리' && staff && festival?.admin && data &&
          <OperationsPanel staff={staff} people={data.people} online={online} self={me.id} send={send} watch={watch} now={festival.now} />}
        {festival && data && ['활동', '메시지 월', '친구', '시상식', '관리'].includes(panel) &&
          <FestivalPanel view={festival} tab={panel} data={data} id={me.id} online={online} send={send}
            go={show} travel={travel} canSetWinners={staff?.role === 'SUPER_ADMIN'} throwSnow={() => { throwSnow(); show('') }} />}
        {panel === '지도' && (
          <>
            <h2>어디로 떠날까요?</h2>
            <p>마켓 길 끝의 전구 아치를 지나면 아이스링크예요. 아래에서 모일 장소를 누르면 바로 이동해요.</p>
            <button className="letter-map-link" onClick={() => show(developerLetterPanel)}>
              ✉ 미드타운 광장 · 개발자의 편지 읽기
            </button>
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
        {panel === '로그아웃' && (
          <>
            <h2>로그아웃할까요?</h2>
            <p>기존 계정의 편지와 기록은 유지돼요. 다시 입장할 때 닉네임과 아래 일회용 복구 코드가 필요해요.</p>
            <label>내 복구 코드
              <input aria-label="복구 코드" value={recoveryCode} readOnly onFocus={e => e.target.select()} />
            </label>
            <button onClick={async () => {
              try { await navigator.clipboard.writeText(recoveryCode); notify('복구 코드를 복사했어요. 안전한 곳에 저장해 주세요.') }
              catch { notify('코드를 직접 선택해 복사해 주세요.') }
            }}>복구 코드 복사</button>
            <label className="choice"><input type="checkbox" checked={recoverySaved} disabled={loggingOut}
              onChange={e => setRecoverySaved(e.target.checked)} />복구 코드를 안전한 곳에 저장했어요.</label>
            <button className="gold" disabled={!recoverySaved || loggingOut} onClick={logout}>
              {loggingOut ? '로그아웃 중…' : '로그아웃'}
            </button>
            <button disabled={loggingOut} onClick={() => show('설정')}>취소</button>
          </>
        )}
        {panel === '설정' && (
          <>
            {festival?.admin && (staff?.role === 'SUPER_ADMIN' || staff?.role === 'OPERATOR') &&
              <button onClick={() => show('관리')}>운영자 패널 열기 (H)</button>}
            <label>기본 시점
              <select value={cam.first ? 'first' : 'third'} onChange={e => camera({ first: e.target.value === 'first' })}>
                <option value="third">3인칭</option><option value="first">1인칭</option></select></label>
            <label>마우스·터치 감도 {cam.sens.toFixed(1)}
              <input type="range" min={0.4} max={2.5} step={0.1} value={cam.sens} onChange={e => camera({ sens: Number(e.target.value) })} /></label>
            <label>시야각(FOV) {cam.fov}°
              <input type="range" min={50} max={95} step={1} value={cam.fov} onChange={e => camera({ fov: Number(e.target.value) })} /></label>
            <label>3인칭 카메라 거리
              <input type="range" min={3} max={14} value={zoom} onChange={e => camera({ zoom: Number(e.target.value) })} /></label>
            <label className="choice"><input type="checkbox" checked={cam.invertY} onChange={e => camera({ invertY: e.target.checked })} />Y축 반전</label>
            <p>V: 1인칭/3인칭 전환 (열차 좌석에서는 좌석 시점 전환) · B: 손인사 · 휠: 3인칭 거리 · 카메라 흔들림 효과는 없어요.</p>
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
                takePhoto(true)
              }}
            >
              촬영 모드
            </button>
            <button onClick={() => travel(0)}>시작 광장으로 복귀</button>
            <button onClick={prepareLogout}>로그아웃</button>
            <p>PC에서는 M으로 지도, V로 인사, E로 상호작용합니다. 마우스 고정은 Esc로 풀 수 있어요.</p>
            <p>터치 화면 왼쪽을 밀어 이동하고 끝까지 밀어 달리세요. 오른쪽을 드래그하면 시점이 바뀝니다.</p>
          </>
        )}
      </dialog>
    </>
  )
}
