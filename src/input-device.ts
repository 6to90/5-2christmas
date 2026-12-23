export type InputMode = 'keyboard' | 'touch'

/** A touch-capable Chromebook may still have a fine primary pointer. */
export function hasTouchInput(primaryCoarse: boolean, anyCoarse: boolean, touchPoints: number) {
  return primaryCoarse || anyCoarse || touchPoints > 0
}
export function modeForPointer(pointer: string, fallback: InputMode): InputMode {
  if (pointer === 'touch' || pointer === 'pen') return 'touch'
  if (pointer === 'mouse') return 'keyboard'
  return fallback
}
export function preferLowQuality(width: number, cores: number, memory?: number) {
  return width < 800 || (cores > 0 && cores <= 4) || (typeof memory === 'number' && memory > 0 && memory <= 4)
}

/** The H shortcut is a UI affordance, never an authorization credential. */
export function operationsShortcut(code: string, repeat: boolean, typing: boolean, photo: boolean, role: string | undefined, admin: boolean) {
  return code === 'KeyH' && !repeat && !typing && !photo && admin &&
    (role === 'SUPER_ADMIN' || role === 'OPERATOR')
}

/** Distance culling is only safe for explicitly world-space instance batches. */
export function staticDrawRange(distance: number | undefined, economy: boolean) {
  return distance === undefined ? Infinity : economy ? Math.min(distance, 88) : distance
}
