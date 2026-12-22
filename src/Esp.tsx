'use client'
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import { input } from './input'

const colors: Record<string, string> = { drive: '#ffb02e', ride: '#7fb0ff', aisle: '#7fb0ff', sit: '#9be7a8', skate: '#7fe0ff', jump: '#ffffff' }
// Staff-only overlay: name, distance and state above every other player, visible through walls.
// It only visualises what every client already receives (public pose data).
export function EspTag({ id, name }: { id: number; name: string }) {
  const group = useRef<Group>(null)
  const label = useRef<HTMLDivElement>(null)
  const { camera } = useThree()
  useFrame(() => {
    const g = group.current, el = label.current
    if (!g || !el) return
    const p = input.poses.get(id)
    const show = input.esp && !!p && id !== input.self
    el.style.display = show ? 'block' : 'none'
    if (!show || !p) return
    g.position.set(p.x, p.y + 2.3, p.z)
    const d = Math.hypot(camera.position.x - p.x, camera.position.y - p.y, camera.position.z - p.z)
    const text = `${name} · ${Math.round(d)}m · ${p.state}`
    if (el.dataset.t !== text) { el.dataset.t = text; el.textContent = text }
    el.style.color = colors[p.state] ?? '#d8ffd8'
  })
  return <group ref={group}><Html center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
    <div ref={label} style={{ display: 'none', whiteSpace: 'nowrap', fontSize: 12, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: '#000a', border: '1px solid #ffffff55', textShadow: '0 1px 2px #000' }} />
  </Html></group>
}
