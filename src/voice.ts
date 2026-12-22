import type { Pose } from './world.ts'

import { voiceRange } from './voice-range.ts'
export { voiceRange }
export const voiceCap = 8
export const speakerLimit = 30000
export type VoiceMode = 'free' | 'one'
type Context = { pose: (id: number) => Pose | undefined; team: (id: number) => number; muted: (id: number) => boolean }

// Server-side voice authority: who may be linked, who holds the floor. Media itself is peer-to-peer.
export class Voice {
  on = new Set<number>()
  mode: VoiceMode = 'free'
  speaker = 0
  since = 0
  private ctx: Context
  constructor(ctx: Context) { this.ctx = ctx }

  enable(id: number, on: boolean, now: number) {
    if (on) this.on.add(id)
    else this.leave(id, now)
  }
  leave(id: number, now = 0) {
    this.on.delete(id)
    if (this.speaker === id) this.release(now)
  }
  canLink(a: number, b: number) {
    if (a === b || !this.on.has(a) || !this.on.has(b) || this.ctx.muted(a) || this.ctx.muted(b)) return false
    const pa = this.ctx.pose(a), pb = this.ctx.pose(b)
    if (!pa || !pb) return false
    const team = this.ctx.team(a)
    return (team > 0 && team === this.ctx.team(b)) || Math.hypot(pa.x - pb.x, pa.z - pb.z) <= voiceRange
  }
  peers(id: number) {
    const me = this.ctx.pose(id)
    if (!me) return []
    return [...this.on].filter(o => this.canLink(id, o)).map(o => ({ o, team: this.ctx.team(o) === this.ctx.team(id) && this.ctx.team(o) > 0,
      d: Math.hypot(this.ctx.pose(o)!.x - me.x, this.ctx.pose(o)!.z - me.z) }))
      .sort((x, y) => Number(y.team) - Number(x.team) || x.d - y.d).slice(0, voiceCap).map(r => r.o)
  }
  /** Every user this one may currently be linked with (uncapped): a connection to anyone else must be torn down. */
  linkable(id: number) { return [...this.on].filter(o => this.canLink(id, o)) }
  setMode(mode: VoiceMode, now: number) {
    this.mode = mode
    this.release(now)
  }
  request(id: number, now: number) {
    if (!this.on.has(id) || this.ctx.muted(id)) return '음성이 꺼져 있거나 제한되었어요.'
    if (this.mode !== 'one') return '자유 대화 중에는 발언권이 필요 없어요.'
    if (this.speaker && this.speaker !== id) return '지금은 다른 친구가 말하고 있어요.'
    this.speaker = id
    this.since = now
    return true
  }
  release(_now: number, id = 0) {
    if (!id || this.speaker === id) this.speaker = 0
    return true
  }
  tick(now: number) {
    if (this.speaker && (now - this.since > speakerLimit || this.ctx.muted(this.speaker))) this.speaker = 0
  }
}

const sdp = (d: Record<string, unknown>) => (d.type === 'offer' || d.type === 'answer') && typeof d.sdp === 'string' && d.sdp.length <= 3500
const candidate = (d: Record<string, unknown>) => typeof d.candidate === 'string' && d.candidate.length <= 400 &&
  (d.sdpMid === null || d.sdpMid === undefined || typeof d.sdpMid === 'string' && d.sdpMid.length <= 16) &&
  (d.sdpMLineIndex === null || d.sdpMLineIndex === undefined || Number.isSafeInteger(d.sdpMLineIndex))
// Relay only whitelisted fields so peers cannot smuggle extra payload through the signalling channel.
export function cleanSignal(data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const d = data as Record<string, unknown>
  const gen = Number.isSafeInteger(d.gen) ? d.gen : 0
  if (sdp(d)) return { type: d.type, sdp: d.sdp, gen }
  if (candidate(d)) return { candidate: d.candidate, sdpMid: d.sdpMid ?? null, sdpMLineIndex: d.sdpMLineIndex ?? null, gen }
  return null
}
