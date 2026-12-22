import { input } from './input'
import { voiceRange } from './voice-range'

type State = { on: boolean; peers: number[]; allowed: number[]; mode: 'free' | 'one'; speaker: number; iceServers: RTCIceServer[] }
type Peer = { pc: RTCPeerConnection; audio: HTMLAudioElement; gen: number; since: number; pending: RTCIceCandidateInit[]; level: number; restart?: ReturnType<typeof setTimeout> }
export type Quality = { rtt: number | null; jitter: number | null; loss: number | null; route: string }
type Send = (data: object) => void

// Peer-to-peer WebRTC mesh limited by the server-authorised peer list. One Opus audio element per remote user.
class VoiceClient {
  wanted = false
  server: State = { on: false, peers: [], allowed: [], mode: 'free', speaker: 0, iceServers: [] }
  speaking = new Set<number>()
  muted = new Set<number>()
  volume = new Map<number, number>()
  error = ''
  quality = new Map<number, Quality>()
  peers = new Map<number, Peer>()
  private send: Send = () => {}
  private self = 0
  private stream: MediaStream | null = null
  private ctx: AudioContext | null = null
  private analysers = new Map<number, AnalyserNode>()
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setInterval> | undefined
  private statsTimer: ReturnType<typeof setInterval> | undefined
  private version = 0
  private counter = 0
  private retryAt = new Map<number, number>()

  attach(send: Send, self: number) {
    this.send = send
    this.self = self
    if (this.wanted) send({ type: 'voice', action: 'on' })
  }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l) } }
  snapshot = () => this.version
  private emit() { this.version++; this.listeners.forEach(l => l()) }

  async enable() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      })
    } catch {
      this.error = '마이크 권한이 필요해요.'
      this.emit()
      return
    }
    this.error = ''
    this.wanted = true
    this.ctx ??= new AudioContext()
    this.send({ type: 'voice', action: 'on' })
    this.timer ??= setInterval(() => this.frame(), 250)
    this.statsTimer ??= setInterval(() => void this.measure(), 3000)
    this.applyMic()
    this.emit()
  }
  disable() {
    this.wanted = false
    this.send({ type: 'voice', action: 'off' })
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = null
    for (const id of [...this.peers.keys()]) this.close(id)
    clearInterval(this.timer)
    clearInterval(this.statsTimer)
    this.timer = this.statsTimer = undefined
    this.emit()
  }
  floor(request: boolean) { this.send({ type: 'voice', action: 'floor', value: request ? 'request' : 'release' }) }
  mute(id: number) { this.muted.has(id) ? this.muted.delete(id) : this.muted.add(id); this.emit() }
  setVolume(id: number, v: number) { this.volume.set(id, v); this.emit() }

  private applyMic() {
    const talk = this.server.mode === 'free' || this.server.speaker === this.self
    this.stream?.getAudioTracks().forEach(t => { t.enabled = talk })
  }
  handle(m: { signal?: { from: number; data: Record<string, unknown> } } & Partial<State>) {
    if (m.signal) return void this.signal(m.signal.from, m.signal.data)
    this.server = m as State
    if (this.wanted && !m.on) this.send({ type: 'voice', action: 'on' })
    this.applyMic()
    if (this.wanted && m.peers) this.reconcile()
    this.emit()
  }
  private reconcile() {
    // A mute, ban, distance or team change revokes the link immediately, even if the call is established.
    for (const id of this.peers.keys()) if (!this.server.allowed.includes(id)) this.close(id)
    for (const id of this.server.peers) {
      if (this.peers.has(id) || this.self > id || (this.retryAt.get(id) ?? 0) > performance.now()) continue
      this.open(id, ++this.counter).then(peer => peer && this.offer(id, peer, false))
    }
  }
  private isOpen(id: number) { return this.peers.get(id)?.pc.connectionState === 'connected' }
  private async open(id: number, gen: number) {
    if (!this.stream) return null
    const pc = new RTCPeerConnection({ iceServers: this.server.iceServers })
    const audio = new Audio()
    audio.autoplay = true
    const peer: Peer = { pc, audio, gen, since: performance.now(), pending: [], level: 0 }
    this.peers.set(id, peer)
    this.stream.getAudioTracks().forEach(t => pc.addTrack(t, this.stream!))
    pc.onicecandidate = e => e.candidate && this.send({ type: 'voice', action: 'signal', to: id, data: { ...e.candidate.toJSON(), gen: peer.gen } })
    pc.ontrack = e => {
      audio.srcObject = e.streams[0]
      if (this.ctx) {
        const analyser = this.ctx.createAnalyser()
        analyser.fftSize = 256
        this.ctx.createMediaStreamSource(e.streams[0]).connect(analyser)
        this.analysers.set(id, analyser)
      }
      void audio.play().catch(() => { this.error = '소리를 켜려면 화면을 한 번 눌러 주세요.'; this.emit() })
    }
    pc.onconnectionstatechange = () => {
      clearTimeout(peer.restart)
      // Transient loss: the initiator restarts ICE after 4 s instead of tearing the call down.
      if (pc.connectionState === 'disconnected' && this.self < id)
        peer.restart = setTimeout(() => { if (pc.connectionState === 'disconnected') void this.offer(id, peer, true) }, 4000)
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        if (this.peers.get(id) === peer) {
          this.close(id)
          this.retryAt.set(id, performance.now() + 2000 + Math.random() * 1000)
        }
        this.emit()
      }
    }
    return peer
  }
  private async offer(id: number, peer: Peer, restart: boolean) {
    const offer = await peer.pc.createOffer({ iceRestart: restart })
    await peer.pc.setLocalDescription(offer)
    this.send({ type: 'voice', action: 'signal', to: id, data: { type: 'offer', sdp: offer.sdp, gen: peer.gen } })
  }
  private async signal(from: number, d: Record<string, unknown>) {
    if (!this.wanted) return
    let peer = this.peers.get(from)
    const gen = Number(d.gen) || 0
    if (d.type === 'offer') {
      if (peer && peer.gen !== gen) { this.close(from); peer = undefined }
      peer ??= (await this.open(from, gen)) ?? undefined
      if (!peer) return
      await peer.pc.setRemoteDescription({ type: 'offer', sdp: String(d.sdp) })
      for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c)
      const answer = await peer.pc.createAnswer()
      await peer.pc.setLocalDescription(answer)
      this.send({ type: 'voice', action: 'signal', to: from, data: { type: 'answer', sdp: answer.sdp, gen } })
    } else if (d.type === 'answer' && peer && peer.gen === gen) {
      await peer.pc.setRemoteDescription({ type: 'answer', sdp: String(d.sdp) })
      for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c)
    } else if (typeof d.candidate === 'string' && peer && peer.gen === gen) {
      const c = { candidate: d.candidate, sdpMid: d.sdpMid as string | null, sdpMLineIndex: d.sdpMLineIndex as number | null }
      if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(c)
      else peer.pending.push(c)
    }
  }
  private close(id: number) {
    const peer = this.peers.get(id)
    if (!peer) return
    clearTimeout(peer.restart)
    this.quality.delete(id)
    peer.pc.onconnectionstatechange = null
    peer.pc.close()
    peer.audio.srcObject = null
    this.peers.delete(id)
    this.analysers.delete(id)
    this.speaking.delete(id)
  }
  // Distance attenuation, per-user volume/mute, one-speaker gating and speaking indicators.
  private frame() {
    const me = input.poses.get(this.self)
    const buffer = new Uint8Array(128)
    let changed = false
    for (const [id, peer] of this.peers) {
      const pose = input.poses.get(id)
      const near = me && pose ? Math.max(0, 1 - Math.hypot(me.x - pose.x, me.z - pose.z) / voiceRange) : 1
      const gated = this.server.mode === 'one' && this.server.speaker !== id
      peer.audio.volume = this.muted.has(id) || gated ? 0 : Math.min(1, Math.max(near, 0.15) * (this.volume.get(id) ?? 1))
      const analyser = this.analysers.get(id)
      let speaking = false
      if (analyser && !gated && !this.muted.has(id)) {
        analyser.getByteTimeDomainData(buffer)
        speaking = buffer.some(v => Math.abs(v - 128) > 6)
      }
      if (speaking !== this.speaking.has(id)) { speaking ? this.speaking.add(id) : this.speaking.delete(id); changed = true }
    }
    if (changed) this.emit()
  }
  // Connection diagnostics from WebRTC stats: round-trip time, jitter and packet loss, plus relay/direct route.
  private async measure() {
    for (const [id, peer] of this.peers) {
      let rtt: number | null = null, jitter: number | null = null, loss: number | null = null, route = '확인 중'
      const stats = await peer.pc.getStats()
      const types = new Map<string, RTCStats & Record<string, unknown>>()
      stats.forEach(r => types.set(r.id, r as RTCStats & Record<string, unknown>))
      stats.forEach((r: RTCStats & Record<string, unknown>) => {
        if (r.type === 'inbound-rtp' && r.kind === 'audio') {
          jitter = Math.round(Number(r.jitter) * 1000)
          const lost = Number(r.packetsLost), got = Number(r.packetsReceived)
          loss = got + lost > 0 ? Math.round(lost / (got + lost) * 100) : 0
        }
        if (r.type === 'candidate-pair' && r.state === 'succeeded' && r.nominated) {
          rtt = Math.round(Number(r.currentRoundTripTime) * 1000)
          const local = types.get(String(r.localCandidateId))
          route = local?.candidateType === 'relay' ? '중계(TURN)' : '직접 연결'
        }
      })
      this.quality.set(id, { rtt, jitter, loss, route })
    }
    this.emit()
  }
  // Test/diagnostic hook: connection state per peer.
  states() { return Object.fromEntries([...this.peers].map(([id, p]) => [id, p.pc.connectionState])) }
}
export const voiceClient = new VoiceClient()
if (typeof window !== 'undefined') Object.assign(window, { __voice: voiceClient }) // diagnostics for QA
