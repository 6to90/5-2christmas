'use client'
import { Loader } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { memo, Suspense, useEffect, useRef, useState } from 'react'
import type { Group } from 'three'
import { input, resetInput } from './input'
import { Avatars, Player } from './Player'
import type { Records } from './world'
import { Scene } from './Scene'

function Touch({ photo, driving }: { photo: boolean; driving: boolean }) {
  const [knob, setKnob] = useState<[number, number]>([0, 0])
  const joy = useRef<number | null>(null)
  const look = useRef<{ id: number; x: number; y: number } | null>(null)
  const origin = useRef<[number, number]>([0, 0])

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (input.paused || e.pointerType === 'mouse' || !(e.target as HTMLElement).closest('canvas,.stick')) return
      if (!photo && e.clientX < innerWidth / 2 && joy.current === null) {
        joy.current = e.pointerId
        origin.current = [e.clientX, e.clientY]
      } else if (!look.current) look.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId === joy.current) {
        const dx = Math.max(-50, Math.min(50, e.clientX - origin.current[0]))
        const dy = Math.max(-50, Math.min(50, e.clientY - origin.current[1]))
        input.joyX = dx / 50
        input.joyY = -dy / 50
        setKnob([dx * 0.7, dy * 0.7])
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
      }
      if (look.current?.id === e.pointerId) look.current = null
    }
    addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    return () => {
      removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      input.joyX = input.joyY = 0
      joy.current = look.current = null
    }
  }, [photo])

  if (photo) return null

  return (
    <>
      <div className="stick">
        <div className="knob" style={{ transform: `translate(${knob[0]}px,${knob[1]}px)` }} />
      </div>
      <button className="jump" onPointerDown={() => (input.jump = true)}>
        {driving ? '브레이크' : '점프'}
      </button>
    </>
  )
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
}) {
  const player = useRef<Group>(null)
  const touch = matchMedia('(pointer: coarse)').matches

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
        !matchMedia('(pointer: coarse)').matches &&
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
      onWheel={(e) => {
        input.zoom = Math.max(3, Math.min(14, input.zoom + e.deltaY * 0.01))
      }}
      onClick={(e) => {
        if (!touch && !input.paused && e.target instanceof HTMLCanvasElement)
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
        dpr={low ? 0.72 : [1, 1.75]}
        camera={{ fov: touch ? 72 : 60, near: 0.06, far: 610 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <Suspense fallback={null}>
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
      </Canvas>
      <Loader />
      {touch ? <Touch photo={photo} driving={input.poses.get(id)?.state === 'drive'} /> : !photo &&
        <div className="hint">WASD 이동 · Shift 달리기 · Space 점프 · 드래그 시점 · 휠 확대 · Esc 메뉴</div>}
    </div>
  )
})
