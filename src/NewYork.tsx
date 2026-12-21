'use client'
import { useTexture } from '@react-three/drei'
import { memo, useMemo, useEffect } from 'react'
import * as THREE from 'three'
import { Inst, label, type P, type V3 } from './Landmarks'
import { particleSeed } from './Snow'
import {
  blocks,
  cabs,
  height,
  canopy,
  streets,
  festoon,
  stallSigns,
  offering,
  kiosks,
  marketPines,
  villageTree,
  district,
  gateZ,
  W,
} from './world'

// A single lit window texture per skyline, with setback silhouettes built in 3D.
function windows() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const fade = ctx.createLinearGradient(0, 0, 0, 1024)
  fade.addColorStop(0, '#192344')
  fade.addColorStop(1, '#41557e')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 256, 1024)
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = '#09152875'
    ctx.fillRect(i * 16, 0, 3, 1024)
    for (let j = 0; j < 43; j++) {
      const v = particleSeed(i * 43 + j)
      ctx.fillStyle = v < 0.52 ? '#101e37' : v < 0.67 ? '#9db8ea' : v < 0.8 ? '#ffe09b' : '#ffba6f'
      ctx.globalAlpha = v < 0.52 ? 0.7 : 0.35 + 0.65 * particleSeed(j + 3 * i)
      ctx.fillRect(i * 16 + 5, j * 24 + 4, 9, 14)
      ctx.fillStyle = '#141e38'
      ctx.fillRect(i * 16 + 5, j * 24 + 8, 9, 2)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

const towers: P[] = [],
  spires: P[] = []
for (let i = 0; i < 125; i++) {
  const a = i * 2.399963,
    r = 241 + (i % 3) * 38
  const x = Math.sin(a) * r,
    z = Math.cos(a) * r + (Math.cos(a) > 0.81 ? 110 : 0)
  const h = 32 + particleSeed(i) * 58,
    w = 14 + particleSeed(i + 17) * 19
  if (x > 50 && x < 125 && z < 0) continue
  const c = ['#9dbeff', '#e5dbff', '#fff1d9', '#96aacb'][i % 4]
  towers.push({ p: [x, h / 2 - 15, z], s: [w, h + 30, w * 0.82], c })
  if (i % 3 === 0) {
    towers.push({ p: [x, h + 4, z], s: [w * 0.74, 8, w * 0.61], c })
    spires.push({ p: [x, h + 8, z], s: [w * 0.75, 0.8, w * 0.62], c: i % 2 ? '#ffd088' : '#96e3ff' })
  }
}
// Midtown tower on the east side of the view from the plaza.
for (const [bottom, top, width] of [
  [-30, 59, 39],
  [59, 77, 30],
  [77, 99, 23],
  [99, 107, 17],
]) {
  towers.push({ p: [87, (bottom + top) / 2, -232], s: [width, top - bottom, width], c: '#ffead4' })
  spires.push({ p: [87, top, -232], s: [width + 0.6, 1, width + 0.6], c: '#ffe7b7' })
}
for (const [i, color] of ['#ff3447', '#fffae2', '#3affbd'].entries()) {
  spires.push({ p: [87, 110 + i * 5, -232], s: [14 - i * 4, 5, 14 - i * 4], c: color })
}
spires.push(
  { p: [87, 130, -232], s: [1.2, 16, 1.2], c: '#ffefd3' },
  { p: [87, 138, -232], s: [1.6, 2, 1.6], c: '#ff3344' },
)

const shelves: P[][] = [[], [], [], []]
const displays: P[] = [],
  brick: P[] = [],
  trim: P[] = [],
  lit: P[] = [],
  tires: P[] = [],
  tanks: P[] = [],
  roofs: P[] = [],
  buns: P[] = [],
  cups: P[] = []
const lamps: V3[] = [],
  wires: number[] = [],
  pools: P[] = []
const signs = new Map<string, (P & { s: V3 })[]>()
function sign(text: string, p: V3, ry: number, w: number, h: number) {
  const items = signs.get(text) ?? []
  items.push({ p, ry, s: [w, h, 1] })
  signs.set(text, items)
}
function place({ x, y, z, yaw }: { x: number; y: number; z: number; yaw: number }) {
  const co = Math.cos(yaw),
    si = Math.sin(yaw)
  const at = (u: number, v: number, f: number): V3 => [x + co * u + si * f, y + v, z - si * u + co * f]
  function box(u: number, v: number, f: number, w: number, h: number, d: number, c: string, glow = false, rz = 0) {
    ;(glow ? lit : trim).push({ p: at(u, v, f), s: [w, h, d], ry: yaw, rz, c })
  }
  return { at, box }
}
const brass = '#f3ba64',
  iron = '#1c2734',
  snow = '#f4f8ff'
const shops = ['HUDSON BOOKS', 'FIFTH AVE GIFTS', 'NORTH STAR CAFÉ', 'BROOKLYN BAKERY', 'PINE & POST']
for (const [i, b] of blocks.entries()) {
  const { at, box } = place(b)
  const { yaw, h } = b
  brick.push({ p: at(0, (4 + h) / 2, 0), s: [12, h - 4, 9], ry: yaw, c: ['#fff0df', '#c7dcff', '#ffd6bf'][i % 3] })
  const paint = ['#762239', '#12483a', '#243454'][i % 3]
  box(0, 1, 0, 12, 6, 9, paint)
  for (const y of [4, h - 0.35, h]) box(0, y, 0, 12.45, 0.33, 9.5, y === h ? snow : iron)
  for (const side of [-1, 1]) {
    const showcase = i % 5 === 2 ? shelves[3] : i % 5 === 3 ? shelves[1] : displays
    showcase.push({ p: at(3.35 * side, 1.62, 4.56), ry: yaw, s: [4.25, 2.42, 1] })
    for (let j = -1; j <= 1; j++) box(side * 3.35 + j * 1.04, 1.65, 4.61, 0.08, 2.5, 0.09, iron)
    box(side * 3.35, 2.24, 4.63, 4.3, 0.07, 0.06, iron)
    box(side * 3.35, 2.94, 4.93, 4.7, 0.28, 1.17, paint)
    box(side * 3.35, 3.11, 4.93, 4.8, 0.13, 1.2, snow)
    box(side * 5.83, 1.9, 4.5, 0.28, 4, 0.28, iron)
  }
  box(0, 1.27, 4.51, 1.7, 2.66, 0.16, iron)
  shelves[i % 4].push({ p: at(0, 1.8, 4.62), ry: yaw, s: [1.32, 1.35, 1] })
  const hotel = b.x === 23 && b.z === 44
  const fifth = b.x === 24 && b.z === 57
  const name = hotel ? 'THE EVERGREEN HOTEL' : b.x === 40 && b.z === -23 ? 'PINE & POST MART' : shops[i % shops.length]
  sign(name, at(0, 3.55, 4.64), yaw, 6.4, 0.81)
  if (hotel || fifth) {
    for (let tile = -3; tile <= 3; tile++)
      box(tile * 1.72, -.04, 5.39, 1.7, .1, 1.75, '#aaaaba')
    box(0, -.026, 6.32, 12, .08, .11, snow)
    for (const side of [-1, 1]) {
      box(side * 4.65, (h + 4) / 2, 4.62, .82, h - 4, .18, '#a11a37')
      for (const edge of [-1, 1])
        box(side * 4.65 + edge * .34, (h + 4) / 2, 4.73, .047, h - 4, .035, brass, true)
    }
  }
  if (hotel) {
    box(0, 2.99, 5.59, 3.21, .29, 2.13, '#1a473b')
    box(0, 3.17, 5.59, 3.3, .08, 2.19, snow)
    box(0, 2.84, 6.63, 3.21, .07, .085, brass, true)
    for (let k = -4; k <= 4; k++) lamps.push(at(k * .36, 2.75, 6.63))
  }
  if (fifth) {
    box(.5, 5.14, 6.65, .19, 1.24, 4.35, iron)
    for (const y of [4.56, 5.72]) box(.5, y, 6.65, .22, .055, 4.35, brass, true)
    for (const side of [-1, 1])
      sign('FIFTH AVENUE', at(.5 + side * .105, 5.14, 6.65), side > 0 ? 0 : Math.PI, 4.22, 1.02)
  }
  for (let j = 0; j < 23; j++) lamps.push(at((j - 11) * 0.49, 2.93, 5.53))
  // Iron fire escapes and rooftop water tanks, visible from both street and hill.
  if (i % 2 === 0 && !fifth)
    for (let floor = 0; floor < 3; floor++) {
      const v = 4.3 + (floor * (h - 4)) / 4
      box(0, v, 5, 5.8, 0.16, 1.2, iron)
      box(0, v + 1, 5.56, 5.8, 0.075, 0.08, iron)
      for (let j = -7; j <= 7; j++) box(0.4 * j, v + 0.5, 5.56, 0.046, 1, 0.046, iron)
      if (floor < 2)
        box(0, v + (h - 4) / 8, 5, 5.5, 0.16, 0.62, iron, false, (floor ? 1 : -1) * Math.asin((h - 4) / 22))
    }
  if (i % 3 === 0) {
    for (const u of [-1, 1]) box(u + 2, h + 1, 0, 0.2, 2, 0.2, iron)
    tanks.push({ p: at(2, h + 3, 0), s: [1.56, 3, 1.56] })
    roofs.push({ p: at(2, h + 5.1, 0), s: [1.8, 1.3, 1.8] })
  }
}
for (const cab of cabs) {
  const { at, box } = place(cab)
  const taxi = '#ffad0a'
  box(0, 0.76, 0, 2, 0.82, 4.86, taxi)
  box(0, 1.46, -0.18, 1.82, 0.77, 2.65, '#2b455d')
  box(0, 1.88, -0.18, 1.95, 0.13, 2.72, taxi)
  box(0, 2.07, -0.15, 0.82, 0.33, 0.35, '#ffcd50', true)
  sign('TAXI', at(0, 2.08, 0.04), cab.yaw, 0.79, 0.29)
  for (const side of [-1, 1]) {
    box(side * 0.72, 0.85, 2.44, 0.44, 0.26, 0.06, '#fff2ba', true)
    box(side * 0.74, 0.87, -2.44, 0.4, 0.25, 0.06, '#ff3428', true)
    box(side * 0.922, 1.45, -0.18, 0.09, 0.8, 0.15, taxi)
    for (let k = -4; k < 5; k++) box(side * 1.01, 0.96, k * 0.22 - 0.16, 0.035, 0.135, 0.22, k % 2 ? iron : snow)
    for (const end of [-1, 1]) tires.push({ p: at(side * 0.99, 0.43, 1.55 * end), ry: cab.yaw, rz: Math.PI / 2 })
  }
  box(0, 0.71, 2.44, 0.78, 0.35, 0.07, iron)
  box(0, 0.46, 2.44, 2.06, 0.15, 0.16, '#b6bacc')
}

function strand(a: V3, b: V3, dip: number, n: number) {
  let last = a
  for (let i = 1; i <= n; i++) {
    const t = i / n
    const p: V3 = [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - 4 * t * (1 - t) * dip,
      a[2] + (b[2] - a[2]) * t,
    ]
    wires.push(...last, ...p)
    lamps.push(p)
    last = p
  }
}
for (const [i, s] of stallSigns.slice(0, kiosks).entries()) {
  const y = height(s.x, s.z),
    { box, at } = place({ ...s, y })
  const k = s.s
  sign(offering(i)[0], at(0, 2.24 * k, 0.835 * k), s.yaw, k * 1.53, 0.56)
  displays.push({ p: at(0, 1.39 * k, -0.54 * k), ry: s.yaw, s: [1.77 * k, 0.97 * k, 1] })
  box(0, 1.38 * k, -0.35 * k, 1.73 * k, 0.11, 0.44, '#8c4129')
  for (const side of [-1, 1]) {
    strand(at(0, 2.73 * k, 0.84 * k), at(1.14 * k * side, 1.99 * k, 0.84 * k), 0.07, 9)
    box(side * k * 0.857, 1.4 * k, 0.64 * k, 0.09, 0.74 * k, 0.09, brass, true)
  }
  for (let j = -3; j <= 3; j++) {
    box(j * 0.38, 1.38 * k + 0.22, -0.36 * k, 0.27, 0.36, 0.24, [iron, '#bd2825', brass, '#197147'][(j + 3 + i) % 4])
    if (Math.abs(j) < 2) continue
    const p = at(j * 0.43, 0.95 * k + 0.15, 0.54 * k)
    if (i % 3 === 0) cups.push({ p, c: j < 0 ? '#b62a2d' : snow })
    else buns.push({ p, c: i % 3 === 1 ? '#d7893c' : '#ffce84', s: [0.22, 0.15, 0.23] })
  }
  pools.push({ p: at(0, 0.125, 2.3), s: [7, 6, 1], rx: -Math.PI / 2 })
}

const glassPanels: P[] = []
for (const [i, s] of stallSigns.slice(kiosks).entries()) {
  const { at, box } = place({ ...s, y: 0 })
  const paint = ['#173e3b', '#862131', '#234569', '#6c3028'][i % 4]
  box(0, 0.54, 0, 6.2, 1.08, 4, paint)
  box(0, 2.4, -1.92, 6.2, 3, 0.18, paint)
  box(0, 1.09, 1.62, 6.47, 0.14, 1.24, '#b3835e')
  box(0, 3.87, 0, 6.55, 0.21, 4.23, paint)
  box(0, 3.58, 2, 6.4, 0.64, 0.24, paint)
  sign(offering(kiosks + i)[0], at(0, 3.6, 2.15), s.yaw, 4.1, 0.59)
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) box(3.05 * side, 2, end * 1.94, 0.16, 3.9, 0.17, iron)
    for (const u of [0.98, 2.92]) box(side * u, 2.15, 1.96, 0.07, 2.22, 0.07, brass)
    box(side * 1.64, 4.59, 0, 3.62, 0.14, 4.65, snow, false, -side * 0.365)
    box(side * 1.64, 4.44, 0, 3.61, 0.16, 4.64, paint, false, -side * 0.365)
    strand(at(side * 3.34, 3.86, 2.34), at(0, 5.15, 2.34), 0.09, 15)
    glassPanels.push({ p: at(side * 3.03, 2.17, 0), ry: s.yaw + (side * Math.PI) / 2, s: [3.82, 2.14, 1] })
    shelves[i % 4].push({ p: at(side * 1.5, 2.27, -0.92), ry: s.yaw, s: [3, 2.44, 1] })
    shelves[(i + 2) % 4].push({ p: at(side * 2.96, 2.23, 0), ry: s.yaw + (side * Math.PI) / 2, s: [3.82, 2.34, 1] })
    for (let j = 0; j < 5; j++) {
      const x = side * (1.34 + j * 0.32)
      const y = 1.28 + particleSeed(i + j) * 0.1
      if (i % 4 === 3) cups.push({ p: at(x, y, 1.78), c: j % 2 ? snow : '#a81225' })
      else
        buns.push({
          p: at(x, y, 1.76),
          s: [0.17, 0.16, 0.17],
          c: i % 4 === 1 ? '#ed9859' : j % 2 ? brass : '#c92238',
        })
    }
  }
  for (let j = -11; j <= 11; j++) lamps.push(at(j * 0.27, 3.22, 2.07))
  pools.push({ p: at(0, 0.087, 3.6), s: [11, 9, 1], rx: -Math.PI / 2 })
}
pools.push({ p: [district.x, 0.105, villageTree.z], s: [37, 34, 1], rx: -Math.PI / 2 })
const mid = district.x
for (const side of [-1, 1]) {
  const x = mid + side * 10
  pools.push({ p: [x, 0.105, gateZ], s: [13, 11, 1], rx: -Math.PI / 2 })
  trim.push({ p: [x, 4, gateZ], s: [0.85, 8, 1.1], c: iron })
  for (const y of [0.45, 6.7, 7.4, 8.35]) lit.push({ p: [x, y, gateZ], s: [1.27, 0.16, 1.4], c: brass })
  for (let j = 0; j < 30; j++) lamps.push([x, 0.52 + j * 0.27, gateZ - 0.58])
  for (const z of [218, 252]) {
    const x = mid + side * 19.15
    trim.push({ p: [x, 0.57, z], s: [0.2, 1.14, 14], c: '#16463d' })
    lit.push({ p: [x, 1.15, z], s: [0.24, 0.07, 14], c: '#ffc886' })
    for (let j = -6; j <= 6; j += 3) trim.push({ p: [x, 0.62, z + j], s: [0.28, 1.25, 0.21], c: brass })
  }
  for (let j = 0; j < 4; j++) {
    const a = marketPines[(side < 0 ? 0 : 5) + j],
      b = marketPines[(side < 0 ? 0 : 5) + j + 1]
    strand([a.x, 6, a.z], [b.x, 6, b.z], 1.6, 48)
  }
}
trim.push({ p: [mid, 7.6, gateZ], s: [20.7, 1.85, 1.1], c: iron })
for (const z of [gateZ - 0.58, gateZ + 0.58]) {
  sign('BRYANT PARK   ✦   WINTER VILLAGE', [mid, 7.6, z], z < gateZ ? Math.PI : 0, 18.55, 1.83)
  for (const y of [6.57, 8.62]) strand([mid - 10.4, y, z], [mid + 10.4, y, z], 0, 86)
}
for (const z of [191, 200, 211, 231, 251, 261]) {
  const w = z <= 200 ? 14 : 35
  strand([mid - w, 5.12, z], [mid, 11.7, z], 2.43, w * 3)
  strand([mid, 11.7, z], [mid + w, 5.12, z], 2.43, w * 3)
}
strand([mid, 8.7, gateZ], [mid, 11.7, 191], 0.48, 13)
for (const [a, b] of [
  [191, 200],
  [200, 211],
  [211, 231],
  [231, 251],
  [251, 261],
  [261, 278],
])
  strand([mid, 11.7, a], [mid, 11.7, b], 0.75, Math.ceil((b - a) * 3))
for (const [i, p] of festoon.entries()) {
  if (i % 11 === 0 || i % 11 === 10) trim.push({ p: [p.x, p.y! - 3, p.z], s: [0.1, 6, 0.1], c: iron })
  if (i % 11 === 0) continue
  const prev = festoon[i - 1]
  strand([prev.x, prev.y!, prev.z], [p.x, p.y!, p.z], 0, 2)
}
for (const s of stallSigns.slice(kiosks - 8, kiosks)) {
  const a = Math.atan2(s.x, s.z)
  strand([s.x, 2.72 * s.s, s.z], [Math.sin(a) * 4.2, 12, Math.cos(a) * 4.2], 1.9, 36)
}
for (const [x, z, yaw, text] of streets) {
  const { box, at } = place({ x, z, y: height(x, z), yaw })
  box(0, 1.96, 0, 0.12, 4, 0.12, iron)
  sign(text, at(0, 3.64, 0.1), yaw, 3.2, 0.66)
  sign('ONE WAY  →', at(0, 2.94, 0.1), yaw, 2.65, 0.5)
}
for (const s of W.streetlamp) pools.push({ p: [s.x, s.y! + 0.1, s.z], s: [6, 6, 1], rx: -Math.PI / 2 })

// Alpha-cut fir sprays follow the original GLB silhouette without extra shadow passes.
function fir() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 384
  const ctx = canvas.getContext('2d')!
  ctx.lineCap = 'round'
  let seed = 0
  const random = () => particleSeed(++seed)
  for (let i = 0; i < 46; i++) {
    const side = random() * 2 - 1
    const x = 192 + side * 169,
      y = 351 - 142 * Math.abs(side) - random() * 90
    const u = 192 + side * 44,
      v = random() * 106
    const frost = random() > 0.76
    for (let j = 0; j < 138; j++) {
      const t = j / 138,
        px = u + (x - u) * t,
        py = v + (y - v) * t
      const dx = (random() - 0.5) * 57 * (1.4 - t),
        dy = 9 + random() * 23
      ctx.strokeStyle =
        frost && j > 47
          ? ['#bad4df', '#799faa', '#658a8c'][j % 3]
          : ['#0b2022', '#093331', '#164c41', '#286051', '#3a705b'][Math.floor(random() * 5)]
      ctx.lineWidth = 1 + random() * 3
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(px + dx + side * dy, py + dy)
      ctx.stroke()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}
const branches: P[] = []
for (let row = 0; row < 20; row++) {
  const y = 2.8 + row * 0.79
  const r = canopy(y),
    n = Math.ceil(r * 5 + 6)
  for (let j = 0; j < n; j++) {
    const a = (j * Math.PI * 2) / n + row * 2.4
    const v = particleSeed(branches.length),
      d = r + v * 0.28
    const size = 1.44 + r * 0.22 + v * 0.5
    branches.push({
      p: [Math.sin(a) * d, y + v * 0.32, Math.cos(a) * d],
      rx: -0.46,
      ry: a,
      rz: (v - 0.5) * 0.55,
      s: [size, size * 0.86, 1],
      c: ['#b9cde1', '#ffffff', '#c0cdbe'][j % 3],
    })
  }
}
for (let i = 0; i < 1280; i++) {
  const t = 1 - Math.sqrt(1 - i / 1280),
    a = i * 2.399963
  const y = 2.4 + t * 15.65,
    r = canopy(y) + 0.32 + particleSeed(i) * 0.32
  lamps.push([Math.sin(a) * r, y, Math.cos(a) * r])
}

// Reuse the fir sprays and the existing star tree at the far end of the rink.
for (const item of branches.slice()) {
  const [x, y, z] = item.p
  branches.push({ ...item, p: [x + villageTree.x, y, z + villageTree.z] })
}
for (const p of marketPines) {
  trim.push({ p: [p.x, 0.48, p.z], s: [3.2, 0.96, 3.2], c: '#1c3e35' })
  trim.push({ p: [p.x, 1, p.z], s: [3.3, 0.15, 3.3], c: snow })
  for (let i = 0; i < 86; i++) {
    const a = i * 2.399963,
      y = i / 86,
      r = 1.7 * (1 - y) + 0.18
    const x = p.x + Math.sin(a) * r,
      z = p.z + Math.cos(a) * r
    branches.push({ p: [x, 1.75 + y * 5.95, z], s: 2 - y, ry: a, rx: -0.37, c: '#cbd9cb' })
    lamps.push([x + Math.sin(a) * 0.18, 1.8 + y * 5.95, z + Math.cos(a) * 0.18])
  }
}
for (let i = 0; i < 1100; i++) {
  const a = i * 2.399963,
    y = 2.52 + 15.5 * (1 - Math.sqrt(1 - i / 1100)),
    r = canopy(y) + 0.5
  lamps.push([villageTree.x + Math.sin(a) * r, y, villageTree.z + Math.cos(a) * r])
}
export const NewYork = memo(function NewYork() {
  const [stone, display, atlas] = useTexture(['/brownstone.webp', '/display.webp', '/bazaar.webp'])
  const goods = useMemo(
    () =>
      shelves.map((_, i) => {
        const tile = atlas.clone()
        tile.repeat.set(0.493, 0.493)
        tile.offset.set(0.003 + (i % 2) * 0.5, 0.003 + (i < 2 ? 0.5 : 0))
        return tile
      }),
    [atlas],
  )
  useEffect(() => () => goods.forEach((t) => t.dispose()), [goods])
  const glass = useMemo(windows, [])
  const needles = useMemo(fir, [])
  const cable = useMemo(() => new Float32Array(wires), [])
  const bulbs = useMemo(() => new Float32Array(lamps.flat()), [])
  return (
    <>
      <Inst items={branches} distance={176}>
        <planeGeometry />
        <meshBasicMaterial map={needles} alphaTest={0.38} side={THREE.DoubleSide} toneMapped={false} />
      </Inst>
      <Inst items={towers}>
        <boxGeometry />
        <meshBasicMaterial map={glass} toneMapped={false} fog={false} />
      </Inst>
      <Inst items={spires}>
        <boxGeometry />
        <meshBasicMaterial toneMapped={false} fog={false} />
      </Inst>
      <Inst items={glassPanels} distance={124}>
        <planeGeometry />
        <meshStandardMaterial
          color="#acddff"
          roughness={0.12}
          metalness={0.38}
          transparent
          opacity={0.14}
          depthWrite={false}
        />
      </Inst>
      {shelves.map((items, i) => (
        <Inst key={i} items={items} distance={124}>
          <planeGeometry />
          <meshBasicMaterial map={goods[i]} toneMapped={false} />
        </Inst>
      ))}
      <Inst items={displays} distance={176}>
        <planeGeometry />
        <meshBasicMaterial map={display} toneMapped={false} />
      </Inst>
      <Inst items={brick}>
        <boxGeometry />
        <meshBasicMaterial map={stone} toneMapped={false} />
      </Inst>
      <Inst items={trim} distance={176}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.73} />
      </Inst>
      <Inst items={lit} distance={176}>
        <boxGeometry />
        <meshBasicMaterial toneMapped={false} />
      </Inst>
      <Inst items={tires} distance={124}>
        <cylinderGeometry args={[0.45, 0.45, 0.25, 16]} />
        <meshStandardMaterial color="#151624" />
      </Inst>
      <Inst items={tanks}>
        <cylinderGeometry args={[1, 1, 1, 16]} />
        <meshStandardMaterial color="#754436" />
      </Inst>
      <Inst items={roofs}>
        <coneGeometry args={[1, 1, 16]} />
        <meshStandardMaterial color="#ddeaff" />
      </Inst>
      <Inst items={buns} distance={124}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial />
      </Inst>
      <Inst items={cups} distance={124}>
        <cylinderGeometry args={[0.135, 0.095, 0.32, 10]} />
        <meshStandardMaterial />
      </Inst>
      {[...signs].map(([text, items]) => (
        <Inst key={text} items={items} distance={124}>
          <planeGeometry />
          <meshBasicMaterial
            map={label({ text, w: items[0].s[0], h: items[0].s[1], color: '#106448' })}
            toneMapped={false}
          />
        </Inst>
      ))}
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[cable, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#241817" />
      </lineSegments>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[bulbs, 3]} />
        </bufferGeometry>
        <shaderMaterial
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={`void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(300./-p.z,2.,72.)*(1.-smoothstep(128.,175.,-p.z));}`}
          fragmentShader={`void main(){float r=length(gl_PointCoord-.5)*2.;float core=1.-smoothstep(.12,.28,r);
          gl_FragColor=vec4(1.,.59+.36*core,.18+.53*core,core+.64*pow(max(0.,1.-r),3.));}`}
        />
      </points>
      <Inst items={pools} distance={124}>
        <planeGeometry />
        <shaderMaterial
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec2 v;void main(){gl_FragColor=vec4(1.,.49,.13,.46*pow(max(0.,1.-2.*length(v-.5)),1.5));}`}
        />
      </Inst>
    </>
  )
})
