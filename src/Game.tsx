'use client'
import { Loader } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Suspense, useEffect, useRef, useState } from 'react'
import type { Group } from 'three'
import { input } from './input'
import { Player } from './Player'
import { Scene } from './Scene'

function Touch() {
  const [knob, setKnob] = useState<[number, number]>([0, 0])
  const joy = useRef<number | null>(null)
  const look = useRef<{ id: number; x: number; y: number } | null>(null)
  const origin = useRef<[number, number]>([0, 0])

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.jump')) return
      if (e.clientX < innerWidth / 2 && joy.current === null) {
        joy.current = e.pointerId
        origin.current = [e.clientX, e.clientY]
      } else if (!look.current) look.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId === joy.current) {
        const dx = Math.max(-50, Math.min(50, e.clientX - origin.current[0]))
        const dy = Math.max(-50, Math.min(50, e.clientY - origin.current[1]))
        input.joyX = dx / 50; input.joyY = -dy / 50
        setKnob([dx * 0.7, dy * 0.7])
      } else if (look.current && e.pointerId === look.current.id) {
        input.lookX += e.clientX - look.current.x; input.lookY += e.clientY - look.current.y
        look.current.x = e.clientX; look.current.y = e.clientY
      }
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId === joy.current) { joy.current = null; input.joyX = input.joyY = 0; setKnob([0, 0]) }
      if (look.current?.id === e.pointerId) look.current = null
    }
    addEventListener('pointerdown', down); addEventListener('pointermove', move)
    addEventListener('pointerup', up); addEventListener('pointercancel', up)
    return () => {
      removeEventListener('pointerdown', down); removeEventListener('pointermove', move)
      removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
    }
  }, [])

  return (
    <>
      <div className="stick"><div className="knob" style={{ transform: `translate(${knob[0]}px,${knob[1]}px)` }} /></div>
      <button className="jump" onPointerDown={() => (input.jump = true)} onPointerUp={() => (input.jump = false)} onPointerLeave={() => (input.jump = false)} onPointerCancel={() => (input.jump = false)}>점프</button>
    </>
  )
}

export default function Game() {
  const player = useRef<Group>(null)
  const [touch, setTouch] = useState(false)

  useEffect(() => {
    setTouch(matchMedia('(pointer: coarse)').matches)
    const kd = (e: KeyboardEvent) => { input.keys.add(e.code); if (e.code === 'Space') e.preventDefault() }
    const ku = (e: KeyboardEvent) => input.keys.delete(e.code)
    const mm = (e: MouseEvent) => {
      if (document.pointerLockElement || e.buttons & 1) { input.lookX += e.movementX; input.lookY += e.movementY }
    }
    const blur = () => input.keys.clear()
    addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('mousemove', mm); addEventListener('blur', blur)
    return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('mousemove', mm); removeEventListener('blur', blur) }
  }, [])

  return (
    <div id="game" onClick={(e) => { if (!touch) (e.currentTarget as HTMLElement).requestPointerLock?.() }}>
      <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 60, near: 0.3, far: 400 }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
        <Suspense fallback={null}>
          <Scene player={player} />
          <Player playerRef={player} />
        </Suspense>
      </Canvas>
      <Loader />
      {touch ? <Touch /> : <div className="hint">클릭: 마우스 시점 · WASD 이동 · Shift 달리기 · Space 점프 · Esc 해제</div>}
    </div>
  )
}
