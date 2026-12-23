import type { Pose } from './world'
import type { Vehicle } from './vehicles'
import type { FestivalEffect, FestivalView } from './festival'

export type ViewMode = 'free' | 'first' | 'third' | 'vehicle' | 'train' | 'cabin' | 'event'
export const input = {
  watching: false,
  photo: false,
  camera: { mode: 'free' as ViewMode, target: 0, car: 1, event: '' },
  keys: new Set<string>(),
  boost: false,
  esp: false,
  fly: false,
  assist: false,
  joyX: 0,
  joyY: 0,
  lookX: 0,
  lookY: 0,
  jump: false,
  zoom: 10,
  yaw: 0,
  paused: false,
  train: 0,
  trainTime: 0,
  poses: new Map<number, Pose>(),
  httpMode: false,
  poseAt: 0,
  vehicles: [] as Vehicle[],
  chase: true,
  practiceGate: -1,
  first: false,
  spectating: '' as '' | 'mayhem' | 'frost' | 'heist',
  seatThird: false,
  sens: 1,
  ySign: 1,
  fov: 60,
  pitch: 0,
  self: 0,
  festival: undefined as FestivalView | undefined,
  festivalAt: 0,
  effects: [] as (FestivalEffect & { at: number })[],
}
export function resetInput() {
  input.keys.clear()
  input.joyX = input.joyY = input.lookX = input.lookY = 0
  input.jump = false
  input.boost = false
}
export function movement(driving = false, consumeJump = true) {
  const k = input.keys
  const fw = Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown')) + input.joyY
  const rt = Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft')) + input.joyX
  const scale = input.paused || input.spectating ? 0 : 1 / Math.max(1, Math.hypot(fw, rt))
  const s = Math.sin(input.yaw),
    c = Math.cos(input.yaw)
  const jump = input.jump || k.has('Space')
  if (consumeJump) input.jump = false
  if (driving) return {
    type: 'drive',
    x: -rt * scale,
    z: fw * scale,
    brake: input.paused || jump,
    run: false,
    jump: false,
  }
  return {
    type: 'input',
    x: (-s * fw + c * rt) * scale,
    z: (-c * fw - s * rt) * scale,
    run: k.has('ShiftLeft') || k.has('ShiftRight') || input.boost || Math.hypot(input.joyX, input.joyY) >= 0.98,
    jump: !input.paused && !input.spectating && jump,
    vy: input.fly ? Number(k.has('Space')) - Number(k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyC')) : 0,
  }
}
if (typeof window !== 'undefined') Object.assign(window, { __input: input }) // diagnostics for QA
