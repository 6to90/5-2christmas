import { input } from './input'

export type CameraSettings = { first: boolean; sens: number; fov: number; zoom: number; invertY: boolean }
export const defaults: CameraSettings = { first: false, sens: 1, fov: 60, zoom: 10, invertY: false }
const touch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
const KEY = 'camera-settings'
const num = (v: unknown, lo: number, hi: number, d: number) => typeof v === 'number' && v >= lo && v <= hi ? v : d
export function loadCamera(): CameraSettings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { first: s.first === true, sens: num(s.sens, .4, 2.5, 1), fov: num(s.fov, 50, 95, touch() ? 72 : 60), zoom: num(s.zoom, 3, 14, 10), invertY: s.invertY === true }
  } catch { return { ...defaults, fov: touch() ? 72 : 60 } }
}
export function applyCamera(s: CameraSettings) {
  input.first = s.first; input.sens = s.sens; input.fov = s.fov; input.zoom = s.zoom; input.ySign = s.invertY ? -1 : 1
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode: settings last for this session */ }
}
