'use client'
import { EspTag } from './Esp'
import { ParkScene } from './ParkScene'
import { Loader } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { EconomyGeometry } from './Instanced'
import { memo, Suspense, useEffect, useRef, useState } from 'react'
import type { Group } from 'three'
import { input, resetInput } from './input'
import { Avatars, Player } from './Player'
import type { Records } from './world'
import { Scene } from './Scene'
import { hasTouchInput, modeForPointer, type InputMode } from './input-device'

function Touch({ photo, driving, active }: { photo: boolean; driving: boolean; active: boolean }) {
  const [knob, setKnob] = useState<[number, number]>([0, 0])
  const [base, setBase] = useState<[number, number] | null>(null)
  const [mode, setMode] = useState<'walk' | 'skate' | 'drive' | 'seated'>('walk')
  const joy = useRef<number | null>(null)
  const look = useRef<{ id: number; x: number; y: number } | null>(null)
  const origin = useRef<[number, number]>([0, 0])
  const radius = useRef(56)
  useEffect(()=>{
    if(!active){
      joy.current=null;look.current=null
      input.joyX=input.joyY=0
      input.boost=false
      setKnob([0,0]);setBase(null)
    }
  },[active])


  // Context buttons follow what the avatar is doing (read a few times a second, not every frame).
  useEffect(() => {
    const id = setInterval(() => {
      const st = input.poses.get(input.self)?.state
      setMode(st === 'drive' ? 'drive' : st === 'ride' || st === 'aisle' || st === 'sit' ? 'seated' : st === 'skate' ? 'skate' : 'walk')
    }, 250)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const size = () => { radius.current = Math.max(48, Math.min(80, Math.round(Math.min(innerWidth, innerHeight) * 0.13))) }
    // Every way a touch can silently disappear (cancel, rotation, tab switch, gesture) releases the stick: no stuck movement.
    const reset = () => {
      joy.current = null
      look.current = null
      input.joyX = input.joyY = 0
      input.boost = false
      setKnob([0, 0])
      setBase(null)
    }
    const down = (e: PointerEvent) => {
      if (input.paused || e.pointerType === 'mouse' || !(e.target as HTMLElement).closest('canvas,.stick')) return
      if (e.clientX < innerWidth * 0.45 && e.clientY > innerHeight * 0.2 && joy.current === null) {
        joy.current = e.pointerId
        origin.current = [e.clientX, e.clientY]
        setBase([e.clientX, e.clientY]) // floating stick: appears where the thumb lands
      } else if (!look.current && e.clientX >= innerWidth * 0.3) look.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId === joy.current) {
        const R = radius.current, dead = 0.12
        const rx = e.clientX - origin.current[0], ry = e.clientY - origin.current[1], len = Math.hypot(rx, ry)
        const m = Math.min(1, len / R), mag = m < dead ? 0 : (m - dead) / (1 - dead) // analog magnitude with a small dead zone
        const ux = len ? rx / len : 0, uy = len ? ry / len : 0
        input.joyX = ux * mag
        input.joyY = -uy * mag
        setKnob([ux * m * 45, uy * m * 45])
      } else if (look.current && e.pointerId === look.current.id) {
        input.lookX += e.clientX - look.current.x
        input.lookY += e.clientY - look.current.y
        look.current.x = e.clientX
        look.current.y = e.clientY
      }
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId === joy.current) {
        joy.current = null
        input.joyX = input.joyY = 0
        setKnob([0, 0])
        setBase(null)
      }
      if (look.current?.id === e.pointerId) look.current = null
    }
    const hidden = () => { if (document.hidden) reset() }
    const noMenu = (e: Event) => {
      if ((e.target as HTMLElement)?.closest?.('canvas,.stick,.jump,.boost,.view-toggle')) e.preventDefault()
    }
    size()
    addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    addEventListener('blur', reset)
    addEventListener('resize', size)
    addEventListener('resize', reset)
    addEventListener('orientationchange', reset)
    addEventListener('contextmenu', noMenu)
    addEventListener('gesturestart', noMenu)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      removeEventListener('blur', reset)
      removeEventListener('resize', size)
      removeEventListener('resize', reset)
      removeEventListener('orientationchange', reset)
      removeEventListener('contextmenu', noMenu)
      removeEventListener('gesturestart', noMenu)
      document.removeEventListener('visibilitychange', hidden)
      reset()
    }
  }, [photo])

  const hold = (on: boolean) => () => { input.boost = on }
  const seated = mode === 'seated'
  if(!active)return null
  return (
    <>
      <div className="stick" data-active={base ? '' : undefined} style={base ? { left: base[0] - 65, top: base[1] - 65, bottom: 'auto' } : undefined}>
        <div className="knob" style={{ transform: `translate(${knob[0]}px,${knob[1]}px)` }} />
      </div>
      {!photo && <button className="view-toggle" aria-label="시점 전환" onPointerDown={() => { const p = input.poses.get(input.self); if (p?.state === 'ride' || p?.state === 'aisle') input.seatThird = !input.seatThird; else input.first = !input.first }}>시점</button>}
      {!photo && !seated && mode !== 'drive' && <button className="boost" aria-label={mode === 'skate' ? '가속' : '달리기'}
        onPointerDown={hold(true)} onPointerUp={hold(false)} onPointerCancel={hold(false)} onPointerLeave={hold(false)}>{mode === 'skate' ? '가속' : '달리기'}</button>}
      {!photo && !seated && <button className="jump" onPointerDown={() => (input.jump = true)}>
        {driving || mode === 'drive' ? '브레이크' : mode === 'skate' ? '점프' : '점프'}
      </button>}
    </>
  )
}

// Automatically reduce expensive effects only after sustained low FPS.
function QualityGovernor({ low, useLow }: { low: boolean; useLow: () => void }) {
  const tracker = useRef({ start: 0, frames: 0, elapsed: 0, lowered: false })
  useFrame((_, dt) => {
    const t = tracker.current
    if (low || t.lowered || document.hidden) return
    t.start += Math.min(dt, 1)
    if (t.start < 4) return
    t.frames++
    t.elapsed += Math.min(dt, 1)
    if (t.elapsed >= 2.5) {
      if (t.frames / t.elapsed < 38) {
        t.lowered = true
        useLow()
      }
      t.elapsed = 0
      t.frames = 0
    }
  })
  return null
}

export default memo(function Game({
  id,
  online,
  records,
  low,
  photo,
  paused,
  found,
  open,
  fail,
  useLow,
  captureRef,
  staff = false,
}: {
  id: number
  online: number[]
  records: Records
  low: boolean
  photo: boolean
  paused: boolean
  found: number[]
  open: (id: number) => void
  fail: () => void
  useLow: () => void
  captureRef: React.RefObject<(() => void) | null>
  staff?: boolean
}) {
  const player = useRef<Group>(null)
  const primaryCoarse = () => matchMedia('(pointer: coarse)').matches
  const supportsTouch = () => hasTouchInput(primaryCoarse(), matchMedia('(any-pointer: coarse)').matches, navigator.maxTouchPoints || 0)
  const [touchCapable,setTouchCapable]=useState(supportsTouch)
  const [mode,setMode]=useState<InputMode>(()=>primaryCoarse()?'touch':'keyboard')
  const activeMode=useRef(mode)
  const changeMode=(next:InputMode)=>{
    activeMode.current=next
    setMode(next)
  }
  const touch=mode==='touch'
  // ChromeOS convertible mode changes and actual pointer events are both respected.
  useEffect(()=>{
    const primary=matchMedia('(pointer: coarse)'),any=matchMedia('(any-pointer: coarse)')
    const update=()=>{
      setTouchCapable(supportsTouch())
      if(primary.matches)changeMode('touch')
      else changeMode('keyboard')
    }
    primary.addEventListener('change',update);any.addEventListener('change',update)
    return()=>{primary.removeEventListener('change',update);any.removeEventListener('change',update)}
  },[])


  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (
        input.paused ||
        (e.target as HTMLElement).closest('input,textarea,select') ||
        (e.code === 'Space' && (e.target as HTMLElement).closest('button'))
      )
        return
      input.keys.add(e.code)
      if (e.code === 'Space') {
        input.jump = true
        e.preventDefault()
      }
    }
    const ku = (e: KeyboardEvent) => input.keys.delete(e.code)
    const mm = (e: MouseEvent) => {
      if (
        !input.paused &&
        activeMode.current === 'keyboard' &&
        (document.pointerLockElement || e.buttons & 1)
      ) {
        input.lookX += e.movementX
        input.lookY += e.movementY
      }
    }
    const blur = resetInput
    addEventListener('keydown', kd)
    addEventListener('keyup', ku)
    addEventListener('mousemove', mm)
    addEventListener('blur', blur)
    return () => {
      removeEventListener('keydown', kd)
      removeEventListener('keyup', ku)
      removeEventListener('mousemove', mm)
      removeEventListener('blur', blur)
    }
  }, [])

  return (
    <div
      id="game"
      data-input={mode}
      onPointerDownCapture={e=>{
        const next=modeForPointer(e.pointerType,activeMode.current)
        if(next==='touch'){
          setTouchCapable(true)
          if(document.pointerLockElement)document.exitPointerLock?.()
        }
        if(next!==activeMode.current)changeMode(next)
      }}
      onWheel={(e) => {
        input.zoom = Math.max(3, Math.min(14, input.zoom + e.deltaY * 0.01))
      }}
      onClick={(e) => {
        if (activeMode.current === 'keyboard' && !input.paused && e.target instanceof HTMLCanvasElement)
          e.currentTarget.requestPointerLock?.()?.catch(() => {})
      }}
    >
      <Canvas
        frameloop={paused ? 'never' : 'always'}
        onCreated={({ gl, scene, camera }) => {
          const context = gl.getContext()
          const debug = context.getExtension('WEBGL_debug_renderer_info')
          const renderer = debug ? String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : ''
          if (/swiftshader|llvmpipe|software/i.test(renderer)) useLow()
          gl.domElement.addEventListener('webglcontextlost', fail, { once: true })
          captureRef.current = () => {
            gl.render(scene, camera)
            const link = document.createElement('a')
            link.download = 'christmas-2026.png'
            link.href = gl.domElement.toDataURL('image/png')
            link.click()
          }
        }}
        shadows={!low}
        dpr={low ? 0.55 : [1, 1.25]}
        camera={{ fov: touch ? 72 : 60, near: 0.06, far: 610 }}
        gl={{ antialias: !low, powerPreference: 'high-performance' }}
      >
        <QualityGovernor low={low} useLow={useLow} />
        <EconomyGeometry.Provider value={low}>
        <Suspense fallback={null}>
          {staff && online.filter(n => n !== id).map(n => <EspTag key={n} id={n} name={records.people.find(p => p.id === n)?.name || '#' + n} />)}
          <ParkScene />
          <Scene player={player} records={records} found={found} open={open} low={low} />
          <Avatars>
            <Player playerPosition={player} self id={id} name="" />
            {online
              .filter((n) => n !== id)
              .map((n) => (
                <Player
                  playerPosition={player}
                  key={n}
                  id={n}
                  name={records.people.find((p) => p.id === n)?.name || ''}
                />
              ))}
          </Avatars>
        </Suspense>
        </EconomyGeometry.Provider>
      </Canvas>
      <Loader />
      {touchCapable && <Touch active={touch} photo={photo} driving={input.poses.get(id)?.state === 'drive'} />}
      {!touch && !photo && <div className="hint">{input.watching ? 'WASD 이동 · Space 상승 · Ctrl 하강 · Shift 고속 · F1 자유 · F2/F3 추적' :
          'WASD 이동 · Shift 달리기 · Space 점프 · 드래그 시점 · 휠 확대 · V 1인칭 · B 손인사 · Esc 메뉴'}</div>}
    </div>
  )
})
