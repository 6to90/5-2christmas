import type { Pose } from './world'
import type { Vehicle } from './vehicles'
import type { FestivalEffect, FestivalView } from './festival'

export const input = {
  keys: new Set<string>(),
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
  vehicles: [] as Vehicle[],
  chase: true,
  self: 0,
  festival: undefined as FestivalView | undefined,
  festivalAt: 0,
  effects: [] as (FestivalEffect & { at: number })[],
}
export function resetInput() {
  input.keys.clear()
  input.joyX = input.joyY = input.lookX = input.lookY = 0
  input.jump = false
}
export function movement(driving = false) {
  const k = input.keys
  const fw = Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown')) + input.joyY
  const rt = Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft')) + input.joyX
  const scale = input.paused ? 0 : 1 / Math.max(1, Math.hypot(fw, rt))
  const s = Math.sin(input.yaw),
    c = Math.cos(input.yaw)
  const jump = input.jump || k.has('Space')
  input.jump = false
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
    run: k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(input.joyX, input.joyY) >= 0.98,
    jump: !input.paused && jump,
  }
}
