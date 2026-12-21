// Procedural sound effects (WebAudio, no assets or licensing). Silent when audio is unavailable or locked.
let ctx: AudioContext | null = null
const audio = () => {
  try { ctx ??= new AudioContext() } catch { return null }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return ctx
}
function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = .12, slide = 0, at = 0) {
  const c = audio()
  if (!c) return
  const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur)
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(.0001, t + dur)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + dur + .02)
}
function noise(dur: number, gain = .1, cutoff = 1800, at = 0) {
  const c = audio()
  if (!c) return
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = gain
  s.connect(f).connect(g).connect(c.destination)
  s.start(c.currentTime + at)
}
export const note = (hz: number) => tone(hz, .32, 'triangle', .12)
export const sfx = {
  skate: (v: number) => skateSound(v),
  fire: () => { noise(.12, .12, 2600); tone(520, .12, 'triangle', .06, -300) },
  reload: () => { tone(300, .05, 'square', .05); tone(420, .05, 'square', .05, 0, .12) },
  hit: () => { noise(.1, .14, 900); tone(180, .15, 'sawtooth', .1, -90) },
  hurt: () => { tone(220, .25, 'sawtooth', .12, -120); noise(.2, .1, 700) },
  kill: () => { tone(660, .1, 'triangle', .12); tone(990, .18, 'triangle', .12, 0, .1) },
  score: () => { tone(784, .1, 'sine', .12); tone(1175, .2, 'sine', .12, 0, .09) },
  pickup: () => { tone(500, .08, 'square', .06); tone(750, .1, 'square', .06, 0, .07) },
  beep: () => tone(880, .12, 'square', .08),
  go: () => tone(1320, .35, 'square', .1),
  jump: () => tone(300, .15, 'sine', .08, 250),
  land: () => noise(.06, .08, 500),
  fall: () => tone(500, .5, 'sine', .1, -420),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .25, 'triangle', .12, 0, i * .13)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, .28, 'sine', .1, 0, i * .16)),
  step: () => noise(.04, .035, 700),
}

// Looping ambience: soft wind outdoors, warm hum in the café, electronic hum in the arcade.
let amb: { filter: BiquadFilterNode; gain: GainNode; hum: OscillatorNode; humGain: GainNode } | null = null
export function ambience(kind: 'outdoor' | 'park' | 'cafe' | 'arcade') {
  const c = audio()
  if (!c) return
  if (!amb) {
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0)
    let last = 0
    for (let i = 0; i < d.length; i++) { last = last * .98 + (Math.random() * 2 - 1) * .02; d[i] = last * 8 }
    const src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain(), hum = c.createOscillator(), humGain = c.createGain()
    src.buffer = buf; src.loop = true; filter.type = 'lowpass'; gain.gain.value = 0; hum.type = 'sine'; humGain.gain.value = 0
    src.connect(filter).connect(gain).connect(c.destination); hum.connect(humGain).connect(c.destination)
    src.start(); hum.start()
    amb = { filter, gain, hum, humGain }
  }
  const t = c.currentTime + .6
  const cfg = { outdoor: [.05, 500, 0, 110], park: [.07, 700, 0, 110], cafe: [.012, 300, .012, 196], arcade: [.02, 400, .018, 330] }[kind]
  amb.gain.gain.linearRampToValueAtTime(cfg[0], t); amb.filter.frequency.linearRampToValueAtTime(cfg[1], t)
  amb.humGain.gain.linearRampToValueAtTime(cfg[2], t); amb.hum.frequency.linearRampToValueAtTime(cfg[3], t)
}

// Skating: filtered noise whose loudness and brightness follow the skater's speed (silent below walking pace).
let skateNode: { gain: GainNode; filter: BiquadFilterNode } | null = null
export function skateSound(speed: number) {
  if (!skateNode) {
    if (speed < .5) return
    const c = audio()
    if (!c) return
    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain()
    src.buffer = buf; src.loop = true; filter.type = 'bandpass'; filter.Q.value = .8; gain.gain.value = 0
    src.connect(filter).connect(gain).connect(c.destination); src.start()
    skateNode = { gain, filter }
  }
  const c = audio()
  if (!c || !skateNode) return
  const t = c.currentTime + .08
  skateNode.gain.gain.linearRampToValueAtTime(speed < .5 ? 0 : Math.min(.07, speed * .006), t)
  skateNode.filter.frequency.linearRampToValueAtTime(1200 + Math.min(speed, 14) * 140, t)
}
