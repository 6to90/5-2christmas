import { developerBoard } from './developer-letter.ts'
// World layout V2: deterministic, shared by rendering and collision.
export type Item = { x: number; y?: number; z: number; yaw?: number; s?: number; color?: string }
export type Collider = { x: number; z: number; h: number; r?: number; hx?: number; hz?: number; yaw?: number }

export const CAPACITY = 40
export const WORLD_R = 205
export const district = { x: 10, z: 235, halfWidth: 84, start: 164, end: 296 }
export const rink = { x: district.x, z: district.z, w: 38, d: 48 }
export const onIce = (x:number,z:number) => Math.abs(x-rink.x)<rink.w/2 && Math.abs(z-rink.z)<rink.d/2

// The new block overlaps the circular village edge at the end of the old market road.
export function boundary(x:number,z:number):[number,number] {
  const radius = Math.hypot(x,z)
  if (radius <= WORLD_R) return [x,z]
  const bx = district.x + Math.min(district.halfWidth,Math.max(-district.halfWidth,x-district.x))
  const bz = Math.min(district.end,Math.max(district.start,z))
  if (Math.hypot(bx-x,bz-z) < radius-WORLD_R) return [bx,bz]
  return [x*WORLD_R/radius,z*WORLD_R/radius]
}
export const PLAZA = 38
// Reserve the enlarged central square; these two edge buildings sit outside it.
const plazaEdgeBuildings = [[31,-36,0],[-32,35,2]] as const
export const TREE_S = 8.5
export const LAKE = { x: 122, z: -62, r: 20 }
/** Lake outline is slightly irregular so it doesn't read as a disc. */
export const lakeR = (a: number) => LAKE.r * (1 + 0.09 * Math.sin(3 * a + 1) + 0.05 * Math.sin(5 * a + 2))

/** V4 anchors. Awards hall (yaw faces the plaza) and the Christmas Express loop: a stadium of two straights + two half-circles. */
export const HALL = { x: 52, z: 52, yaw: Math.atan2(-52, -52), hw: 12, hd: 15 }
export const RAIL = { cx: -62, cz: -72, half: 20, r: 20 }
export const RAIL_LEN = 4 * RAIL.half + 2 * Math.PI * RAIL.r
export const STATION = { x: -62, z: -43, trackZ: RAIL.cz + RAIL.r }
export const festival = { x: 110, z: 83 }
export const viewingArea = { x: festival.x + 8, z: festival.z - 1.5 }
export const archivePavilion = { x: viewingArea.x, z: viewingArea.z, halfWidth: 5.8, depth: 9, wallHeight: 5.4 }
export const garage = { x: 85, z: 65 }
export const school = { x: 140, z: 48 }
export const rockefeller = { x: 93, z: 115 }
export const timesSquare = { x: 42, z: 124 }
export const raceCourse: [number, number][] = [
  [82, 72], [87, 57], [107, 50], [129, 54], [139, 72], [140, 94],
  [132, 111], [113, 119], [95, 110], [82, 91], [82, 72],
]

const sstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export const rooms = [
  { name: '산타 작업실', x: 45, z: -40, color: '#a22f33', sub: 'Santa Workshop' },
  { name: '추억 아카이브', x: -44, z: 40, color: '#38508c', sub: 'Memory Archive' },
  { name: '편지의 집', x: -44, z: 65, color: '#23694f', sub: 'Letter House' },
]

// Flat plaza + lake, gentle undulation in the village, rolling hills in the forest.
export function height(x: number, z: number) {
  const r = Math.hypot(x, z)
  const village = sstep(PLAZA + 6, 70, r) * (0.9 * Math.sin(x * 0.045) * Math.cos(z * 0.04) + 0.5 * Math.sin(x * 0.11 + z * 0.09))
  const hills = sstep(105, 165, r) * (7 + 5 * Math.sin(x * 0.07) * Math.cos(z * 0.06) + 3 * Math.sin(x * 0.15 + z * 0.11))
  const lakeFlat = sstep(LAKE.r + 2, LAKE.r + 26, Math.hypot(x - LAKE.x, z - LAKE.z))
  // building pads: hall and station sit on level ground
  const pads = sstep(30, 46, Math.hypot(x - HALL.x, z - HALL.z)) * sstep(48, 72, Math.hypot(x - RAIL.cx, (z - RAIL.cz) * 1.3))
  let y = (village + hills) * lakeFlat * pads
  for (const room of rooms) y *= sstep(7, 13, Math.hypot(x - room.x, z - room.z))
  y *= sstep(35, 53, Math.hypot(x - festival.x, z - festival.z) * 0.85)
  if(z>125) y *= 1 - sstep(125,163,z)*(1-sstep(86,110,Math.abs(x-district.x)))
  const hill = sstep(5, 32, Math.hypot(x - 40, z + 138))
  return y * hill + 16 * (1 - hill)
}

let seed = 52
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
// Muted timber / plaster tints (multiplied onto the model's own colours).
const WALLS = ['#f0e4d0', '#e6d2b4', '#d9c0a0', '#eadfd0', '#dcc7ae']

// ---- roads: Catmull-Rom splines, sampled to polylines ----
export type Road = { w: number; pts: [number, number][]; cum: number[] }
export const ROAD_SUBDIVISIONS = 14
const mkRoad = (w: number, ctrl: [number, number][]): Road => {
  const c = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]]
  const pts: [number, number][] = []
  for (let i = 1; i < c.length - 2; i++)
    for (let k = 0; k < ROAD_SUBDIVISIONS; k++) {
      const t = k / ROAD_SUBDIVISIONS, t2 = t * t, t3 = t2 * t
      const f = (j: 0 | 1) =>
        0.5 * (2 * c[i][j] + (-c[i - 1][j] + c[i + 1][j]) * t + (2 * c[i - 1][j] - 5 * c[i][j] + 4 * c[i + 1][j] - c[i + 2][j]) * t2 + (-c[i - 1][j] + 3 * c[i][j] - 3 * c[i + 1][j] + c[i + 2][j]) * t3)
      pts.push([f(0), f(1)])
    }
  pts.push(ctrl[ctrl.length - 1])
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return { w, pts, cum }
}
export const ROADS = {
  market: mkRoad(10, [[0, 24], [7, 60], [-7, 96], [-4, 136], [10, 176]]),
  west: mkRoad(9, [[-24, 0], [-60, -9], [-96, 7], [-132, 0], [-176, -16]]),
  east: mkRoad(9, [[24, 0], [62, 6], [92, -6], [108, -26]]),
  south: mkRoad(6, [[0, -24], [-8, -62], [14, -100], [40, -138]]),
  hall: mkRoad(9, [[19, 19], [28, 28], [41, 41]]),
  station: mkRoad(7, [[-19, -19], [-30, -30], [-45, -34], [-62, -35.5]]),
  lake: mkRoad(4, [[96, -9], [88, -24], [88, -40], [90.5, -50.5]]),
  festival: mkRoad(7, [[4, 70], [36, 70], [70, 72], [82, 72], [108, 72]]),
  school: mkRoad(7, [[-5, 119], [39, 119], [64, 118], [74, 105], [82, 91]]),
  circuit: mkRoad(8, raceCourse),
  outer: mkRoad(7, [[-176, -16], [-175, -58], [-139, -109], [-92, -153], [-22, -178], [44, -174], [95, -144],
    [137, -111], [153, -63], [157, -23], [166, 25], [161, 75], [128, 118], [100, 151],
    [55, 169], [10, 176], [-45, 167], [-100, 147], [-147, 108], [-170, 65], [-176, -16]]),
}
const roadList = Object.values(ROADS)

/** Point + unit tangent at distance d along a road. */
const at = (r: Road, d: number) => {
  let i = 1
  while (i < r.cum.length - 1 && r.cum[i] < d) i++
  const [x0, z0] = r.pts[i - 1], [x1, z1] = r.pts[i], l = r.cum[i] - r.cum[i - 1] || 1
  const u = Math.min(1, Math.max(0, (d - r.cum[i - 1]) / l))
  return { x: x0 + (x1 - x0) * u, z: z0 + (z1 - z0) * u, tx: (x1 - x0) / l, tz: (z1 - z0) / l }
}
/** Point beside the road at distance d, `off` metres to one side (sign = side). Returns yaw that faces the road. */
const beside = (r: Road, d: number, off: number) => {
  const p = at(r, d), nx = p.tz, nz = -p.tx, s = Math.sign(off)
  return { x: p.x + nx * off, z: p.z + nz * off, yaw: Math.atan2(-nx * s, -nz * s), road: Math.atan2(p.tx, p.tz) }
}
const roadGap = (x: number, z: number) => {
  let best = 1e9
  for (const r of roadList)
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i]
      const dx = bx - ax, dz = bz - az
      const u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u) - r.w / 2)
    }
  return best
}
export const onRoad = (x: number, z: number, m = 0) => Math.hypot(x, z) < PLAZA + m || roadGap(x, z) < m
const nearLake = (x: number, z: number, m = 0) => {
  const dx = x - LAKE.x, dz = z - LAKE.z
  return Math.hypot(dx, dz) < lakeR(Math.atan2(dx, dz)) + m
}

/** Distance from a point to the rail centre line. */
export const railDist = (x: number, z: number) => Math.abs(Math.hypot(Math.max(Math.abs(x - RAIL.cx) - RAIL.half, 0), z - RAIL.cz) - RAIL.r)
/** Point + heading (yaw: forward = sin,cos) at distance s along the loop. Writes into `o` so it can run every frame without allocating. */
export function railAt(s: number, o: { x: number; z: number; yaw: number }) {
  const { cx, cz, half: h, r } = RAIL, S = 2 * h, A = Math.PI * r
  s = ((s % RAIL_LEN) + RAIL_LEN) % RAIL_LEN
  if (s < S) { o.x = cx - h + s; o.z = cz + r; o.yaw = Math.PI / 2 }
  else if (s < S + A) { const f = (s - S) / r; o.x = cx + h + r * Math.sin(f); o.z = cz + r * Math.cos(f); o.yaw = Math.PI / 2 + f }
  else if (s < 2 * S + A) { o.x = cx + h - (s - S - A); o.z = cz - r; o.yaw = -Math.PI / 2 }
  else { const f = (s - 2 * S - A) / r; o.x = cx - h - r * Math.sin(f); o.z = cz - r * Math.cos(f); o.yaw = f - Math.PI / 2 }
  return o
}

export const colliders: Collider[] = []
const circ = (x: number, z: number, r: number, h: number) => colliders.push({ x, z, r, h: h + height(x, z) })
const box = (x: number, z: number, hx: number, hz: number, yaw: number, h: number) =>
  colliders.push({ x, z, hx, hz, yaw, h: h + height(x, z) })
const faceCenter = (x: number, z: number) => Math.atan2(-x, -z)
const polar = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180
  return { x: Math.sin(a) * r, z: Math.cos(a) * r }
}

export const W: Record<string, Item[]> = {}
const add = (k: string, it: Item) => (W[k] ??= []).push({ y: height(it.x, it.z), ...it })

// ---- A. central plaza ----
add('tree-star', { x: 0, z: 0, s: TREE_S })
circ(0, 0, TREE_S * 0.6, 22)
// The notice board uses the same geometry dimensions for client and server collision.
box(developerBoard.x, developerBoard.z, developerBoard.width / 2 + .15,
  developerBoard.depth / 2 + .08, developerBoard.yaw, 1.1 + developerBoard.height + .48)


const giftKinds = ['gift-square', 'gift-tall', 'gift-round']
for (let i = 0; i < 14; i++) {
  const p = polar(8 + rnd() * 4, (i / 14) * 360 + rnd() * 12)
  // Consume the original seed values so the rest of the city stays unchanged.
  const kind = pick(giftKinds), yaw = rnd() * 6.28, scale = 1.3 + rnd() * 0.9
  if (i % 2 === 0) add(kind, { ...p, yaw, s: scale * .86, color: '#ffffff' })
}
for (let i = 0; i < 6; i++) add('lantern', { ...polar(15, i * 60 + 30), s: 1.6 })
for (let i = 0; i < 6; i++) {
  const p = polar(28, i * 60)
  if (i % 3 === 0) continue // keep the road entrances open
  add('bench', { ...p, yaw: faceCenter(p.x, p.z), s: 1.6 })
  box(p.x, p.z, 0.615 * 1.6, 0.245 * 1.6, faceCenter(p.x, p.z), 1.5)
}
for (let i = 0; i < 8; i++) {
  const p = polar(PLAZA - 3, 22.5 + i * 45)
  add('streetlamp', { ...p, s: 1.7 })
  circ(p.x, p.z, 0.35, 4)
}
add('sleigh', { x: 22, z: -24, yaw: 2.2, s: 1.8 })
box(22, -24, 0.485 * 1.8, 0.9 * 1.8, 2.2, 2)
add('reindeer', { x: 17, z: -28, yaw: 2.6, s: 1.5 })
add('reindeer', { x: 20, z: -30, yaw: 2.4, s: 1.5 })
add('postbox', { x: -23, z: -22, yaw: faceCenter(-23, -22), s: 1.8 })
circ(-23, -22, 0.5, 2)
add('snowman', { x: -21, z: 25, yaw: faceCenter(-21, 25), s: 1.7 })
circ(-21, 25, 1.1, 3)
// Keep the plaza perimeter open with just eight evenly spaced accents.
for (const deg of [30,60,120,150,210,240,300,330]) {
  const p = polar(PLAZA - 0.8, deg)
  add('candy-cane', { ...p, yaw: faceCenter(p.x, p.z), s: 1.8 })
  circ(p.x, p.z, 0.3, 2.2)
}
// The decorative toy train was removed; the actual Christmas Express is unchanged.
// signposts where each road leaves the plaza
for (const [r, side] of [[ROADS.market, 1], [ROADS.west, -1], [ROADS.east, 1], [ROADS.south, -1]] as const) {
  const p = beside(r, 9, side * (r.w / 2 + 1.6))
  add('signpost', { x: p.x, z: p.z, yaw: p.road + 0.3, s: 1.6 })
  circ(p.x, p.z, 0.4, 3)
}

// ---- road furniture: lamps ----
const lamps = (r: Road, from: number, to: number, gap: number) => {
  for (let d = from, k = 0; d <= to; d += gap, k++) {
    const p = beside(r, d, (k % 2 ? 1 : -1) * (r.w / 2 + 1.3))
    add('streetlamp', { x: p.x, z: p.z, s: 1.7 })
    circ(p.x, p.z, 0.35, 4)
  }
}
lamps(ROADS.west, 16, ROADS.west.cum.at(-1)! - 10, 22)
lamps(ROADS.east, 16, ROADS.east.cum.at(-1)! - 6, 24)
lamps(ROADS.south, 20, 60, 28)
lamps(ROADS.hall, 10, 30, 20)
lamps(ROADS.station, 12, 52, 20)
lamps(ROADS.lake, 12, 48, 18)

// ---- C. christmas market street ----
export const stallSigns: { x: number; z: number; yaw: number; s: number; color: string }[] = []
export const tables: { x: number; z: number }[] = []
const SIGN_COLORS = ['#b23a3a', '#2f6b4a', '#c98a2b', '#3d5a8a', '#7a4a7a']
const M = ROADS.market
for (let d = 18, k = 0; d < 125; d += 16, k++)
  for (const side of [-1, 1]) {
    const p = beside(M, d + (side > 0 ? 6 : 0), side * (M.w / 2 + 2.9))
    const ss = 1.7 + ((k * 3 + (side > 0 ? 1 : 0)) % 4) * 0.08 // each stall a slightly different size
    add('stall', { x: p.x, z: p.z, yaw: p.yaw, s: ss, color: pick(['#ffffff', '#f2e6d4', '#e9d9c3']) })
    box(p.x, p.z, 1.16 * ss, 0.825 * ss, p.yaw, 4.5)
    stallSigns.push({ x: p.x, z: p.z, yaw: p.yaw, s: ss, color: SIGN_COLORS[(k * 2 + (side > 0 ? 1 : 0)) % 5] })
    // goods beside each stall: a sack on one side, a giant cookie on the other
    const q = beside(M, d + (side > 0 ? 6 : 0) + 3.4, side * (M.w / 2 + 2.9)), q2 = beside(M, d + (side > 0 ? 6 : 0) - 3.4, side * (M.w / 2 + 2.9))
    add('sack', { x: q.x, z: q.z, yaw: k * 1.7, s: 1.6 }); circ(q.x, q.z, 0.6, 2)
    add('cookie', { x: q2.x, z: q2.z, yaw: p.yaw, s: 1.8 }); circ(q2.x, q2.z, 0.7, 1.5)
  }
for (let d = 26; d <= 126; d += 20) {
  const p = beside(M, d === 66 ? 60 : d, (M.w / 2 + 1.3) * ((d / 20) % 2 < 1 ? 1 : -1))
  add('streetlamp', { x: p.x, z: p.z, s: 1.7 })
  circ(p.x, p.z, 0.35, 4)
}
for (const d of [14, 62, 118]) {
  const g = at(M, d), yaw = Math.atan2(g.tx, g.tz)
  add('garland-arch', { x: g.x, z: g.z, yaw, s: 4 })
  for (const side of [-1, 1]) {
    const p = beside(M, d, side * 4.6)
    circ(p.x, p.z, 0.45, 6)
  }
}
const houses: { x: number; z: number; yaw: number; s: number }[] = []
const house = (x: number, z: number, yaw: number, s: number) => {
  add('cottage', { x, z, yaw, s, color: pick(WALLS) })
  box(x, z, 1.235 * s, 1.02 * s, yaw, 6.5)
  houses.push({ x, z, yaw, s })
}
// cafés & gift shops set back behind the stalls
for (const [d, side] of [[44, 1], [76, -1], [108, 1], [136, -1]] as const) {
  const p = beside(M, d, side * (M.w / 2 + 14))
  house(p.x, p.z, p.yaw, 2.7)
  // café terrace in front of the house
  for (const r of [-5, 0, 4]) {
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), tx = p.x + fx * 6.2 + fz * r, tz = p.z + fz * 6.2 - fx * r
    tables.push({ x: tx, z: tz }); circ(tx, tz, 0.85, 1.3)
  }
}

// ---- B. residential area (west road, both sides, irregular spacing) ----
const Wr = ROADS.west
for (let d = 26, k = 0; d < Wr.cum.at(-1)! - 6; d += 14 + rnd() * 6, k++) {
  const side = k % 2 ? 1 : -1
  const p = beside(Wr, d, side * (Wr.w / 2 + 9 + rnd() * 3))
  if (onRoad(p.x, p.z, 5) || nearLake(p.x, p.z, 9)) continue
  house(p.x, p.z, p.yaw + (rnd() - 0.5) * 0.25, 2.2 + rnd() * 0.5)
  if (k % 4 === 1) {
    const t = beside(Wr, d + 7, side * (Wr.w / 2 + 11))
    add('tree-gifts', { x: t.x, z: t.z, s: 1.3 })
    circ(t.x, t.z, 1.4, 4)
  }
}
// a few homes along the south trail
for (const [d, side] of [[34, 1], [60, -1]] as const) {
  const p = beside(ROADS.south, d, side * 12)
  house(p.x, p.z, p.yaw, 2.3)
}

// ---- E. frozen lake: shore props ----
const lakeProp = (k: string, deg: number, extra: number, s: number, yawOff = 0) => {
  const a = (deg * Math.PI) / 180, rr = lakeR(a) + extra
  const x = LAKE.x + Math.sin(a) * rr, z = LAKE.z + Math.cos(a) * rr
  add(k, { x, z, yaw: Math.atan2(-Math.sin(a), -Math.cos(a)) + yawOff, s })
  return { x, z }
}
{
  const b = lakeProp('bench', 250, 3, 1.6)
  box(b.x, b.z, 0.615 * 1.6, 0.245 * 1.6, Math.atan2(-Math.sin((250 * Math.PI) / 180), -Math.cos((250 * Math.PI) / 180)), 1.5)
  const b2 = lakeProp('bench', 335, 3, 1.6)
  box(b2.x, b2.z, 0.615 * 1.6, 0.245 * 1.6, Math.atan2(-Math.sin((335 * Math.PI) / 180), -Math.cos((335 * Math.PI) / 180)), 1.5)
  const s = lakeProp('snowman', 215, 4, 1.7, 3.14)
  circ(s.x, s.z, 1.1, 3)
  for (const deg of [20, 45]) { const r = lakeProp('reindeer', deg, 4, 1.5, 1.2); circ(r.x, r.z, 0.6, 2.5) }
  const l = lakeProp('streetlamp', 270, 2, 1.7)
  circ(l.x, l.z, 0.35, 4)
}

// ---- F. cozy rest area: cabin + fire pit between the east road and the lake ----
export const FIRE = { x: 98, z: -50 }
{
  const cab = { x: 84, z: -62 }
  const yaw = Math.atan2(FIRE.x - cab.x, FIRE.z - cab.z)
  add('cottage', { ...cab, yaw, s: 3.6, color: '#e2cba8' })
  box(cab.x, cab.z, 1.235 * 3.6, 1.02 * 3.6, yaw, 9)
  houses.push({ ...cab, yaw, s: 3.6 })
  for (let i = 0; i < 4; i++) {
    const a = 20 + i * 80, p = { x: FIRE.x + Math.sin((a * Math.PI) / 180) * 4, z: FIRE.z + Math.cos((a * Math.PI) / 180) * 4 }
    const y = faceCenterFrom(p.x, p.z, FIRE.x, FIRE.z)
    add('bench', { ...p, yaw: y, s: 1.6 })
    box(p.x, p.z, 0.615 * 1.6, 0.245 * 1.6, y, 1.5)
  }
  circ(FIRE.x, FIRE.z, 1.0, 1)
  // fence ring around the fire pit, with two gaps for walking in
  for (let i = 0; i < 12; i++) {
    if (i === 3 || i === 4 || i === 8) continue // 3-4 would sit on the lake
    const ang = ((i + 0.5) / 12) * Math.PI * 2, fx = FIRE.x + Math.sin(ang) * 7, fz = FIRE.z + Math.cos(ang) * 7
    add('fence', { x: fx, z: fz, yaw: ang, s: 1.9 })
    box(fx, fz, 1 * 1.9, 0.15 * 1.9, ang, 1.5)
  }
}
function faceCenterFrom(x: number, z: number, cx: number, cz: number) {
  return Math.atan2(cx - x, cz - z)
}

// ---- G. village dressing: more arches, door lanterns, gifts, snowmen, tree ring, string lights ----
for (const [r, ds] of [[ROADS.west, [40, 92]], [ROADS.east, [40, 80]]] as const)
  for (const d of ds) {
    const g = at(r, d)
    add('garland-arch', { x: g.x, z: g.z, yaw: Math.atan2(g.tx, g.tz), s: 4 })
    for (const side of [-1, 1]) { const p = beside(r, d, side * 4.6); circ(p.x, p.z, 0.45, 6) }
  }
houses.forEach((h, i) => {
  const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), rx = fz, rz = -fx // front / right of the cottage
  const o = (f: number, r: number) => ({ x: h.x + (fx * f + rx * r) * h.s, z: h.z + (fz * f + rz * r) * h.s })
  add('lantern', { ...o(1.7, 0.9), s: 1.5 })
  const g1 = o(1.7, -1.0), g2 = o(1.9, -1.5)
  add('gift-square', { ...g1, yaw: i, s: 1.3, color: '#ffffff' })
  add('gift-tall', { ...g2, yaw: i * 2, s: 1.1, color: '#ffffff' })
  if (i % 3 === 0) { const p = o(2.8, 2.4); add('snowman', { ...p, yaw: h.yaw + 3.14, s: 1.5 }); circ(p.x, p.z, 1, 3) }
  if (i % 3 === 1) { const p = o(2.6, -3); add('tree-gifts', { ...p, s: 1.1 }); circ(p.x, p.z, 1.2, 4) }
})
for (let i = 0; i < 8; i++) {
  const p = polar(PLAZA + 5, 22.5 + i * 45)
  if (colliders.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < (c.hx ? 9 : 3))) continue
  add('tree-gifts', { ...p, yaw: i, s: 1.5 })
  circ(p.x, p.z, 1.8, 5)
}
/** Light strings sagging across a road between lamp-height posts. */
export const festoon: Item[] = []
const colors = ['#ffb347', '#ffe08a', '#ff7655', '#ffeaba', '#ffd9a0']
const strings = (r: Road, from: number, to: number, step: number) => {
  for (let d = from, n = 0; d <= to; d += step, n++) {
    if ([14, 62, 118, 40, 92, 80].some((a) => Math.abs(a - d) < 3)) continue
    const a = beside(r, d, -(r.w / 2 + 1.3)), b = beside(r, d, r.w / 2 + 1.3)
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
      festoon.push({ x, z, y: height(x, z) + 5.9 - 1.22 * 4 * t * (1 - t), color: colors[(n + k) % 5] })
    }
  }
}
strings(ROADS.market, 24, 124, 10)
strings(ROADS.west, 30, 150, 14)
strings(ROADS.east, 30, 90, 14)

// ---- V4: social landmarks ----
/** Local frame helper: (u right, v forward) -> world, for a building at (cx,cz) with the given yaw. */
const frame = (cx: number, cz: number, yaw: number) => {
  const c = Math.cos(yaw), sn = Math.sin(yaw)
  return (u: number, v: number) => ({ x: cx + c * u + sn * v, z: cz - sn * u + c * v })
}
export const hallAt = frame(HALL.x, HALL.z, HALL.yaw)
const hbox = (u0: number, u1: number, v0: number, v1: number, h: number) => {
  const p = hallAt((u0 + u1) / 2, (v0 + v1) / 2)
  box(p.x, p.z, (u1 - u0) / 2, (v1 - v0) / 2, HALL.yaw, h)
}
/** Hall walls as [u0,u1,v0,v1]: 9 m front entrance (v=+hd) and 5 m rear exit (v=-hd, right corner). Shared by rendering and collision. */
const WT = 0.3
export const HALL_WALLS: [number, number, number, number][] = [
  [-HALL.hw - WT, -4.5, HALL.hd - WT, HALL.hd + WT], [4.5, HALL.hw + WT, HALL.hd - WT, HALL.hd + WT],
  [-HALL.hw - WT, -HALL.hw + WT, -HALL.hd - WT, HALL.hd + WT], [HALL.hw - WT, HALL.hw + WT, -HALL.hd - WT, HALL.hd + WT],
  [-HALL.hw - WT, 6.5, -HALL.hd - WT, -HALL.hd + WT],
]
for (const [a, b, c, d] of HALL_WALLS) hbox(a, b, c, d, 9)
/** Stage + 6 category booths (3 per side wall). */
export const HALL_STAGE = { u0: -9, u1: 3, v0: -14.2, v1: -9.6 }
hbox(HALL_STAGE.u0, HALL_STAGE.u1, HALL_STAGE.v0, HALL_STAGE.v1, 1)
export const HALL_BOOTHS = Array.from({ length: 6 }, (_, i) => {
  const side = i < 3 ? -1 : 1, v = [9, 4, -1][i % 3], u = side * 11
  hbox(u - 0.6, u + 0.6, v - 0.9, v + 0.9, 1.4)
  return { id: `award-category-${String(i + 1).padStart(2, '0')}`, u, v, side }
})
export const HALL_INFO = { u: 0, v: 2 }
{ const p = hallAt(HALL_INFO.u, HALL_INFO.v); circ(p.x, p.z, 1.4, 1.3) }
// chimney stack on the right wall
{ const p = hallAt(12.95, 0); box(p.x, p.z, 0.6, 0.6, HALL.yaw, 9) }
// forecourt: lamps and lanterns flank the door, trees and benches frame the approach
for (const s of [-1, 1]) {
  const l = hallAt(s * 6.2, 17.5); add('streetlamp', { ...l, s: 1.7 }); circ(l.x, l.z, 0.35, 4)
  const t = hallAt(s * 11, 19); add('tree-gifts', { ...t, s: 1.4 }); circ(t.x, t.z, 1.3, 4)
  const b = hallAt(s * 8, 21), by = HALL.yaw
  add('bench', { ...b, yaw: by, s: 1.6 }); box(b.x, b.z, 0.615 * 1.6, 0.245 * 1.6, by, 1.5)
  const g = hallAt(s * 5.2, 16.4); add('lantern', { ...g, s: 1.5 })
}

// ---- station + wishing tree ----
export const TRAIN = { speed: 6, units: [{ d: 0, len: 7.4 }, { d: -7.3, len: 6.2 }, { d: -14.1, len: 6.2 }, { d: -20.9, len: 6.2 }] }
export const TRAIN_STOP = 27.3
export const TRAIN_DWELL = 3
export const TRAIN_PERIOD = RAIL_LEN / TRAIN.speed + TRAIN_DWELL
export function trainDistance(seconds: number) {
  const phase = seconds % TRAIN_PERIOD
  return (TRAIN_STOP + Math.max(0, phase - TRAIN_DWELL) * TRAIN.speed) % RAIL_LEN
}
box(STATION.x - 8.75, STATION.z, 5.25, 3.5, 0, 6) // two wings, a 7 m passage between them
box(STATION.x + 8.75, STATION.z, 5.25, 3.5, 0, 6)
for (const x of [-72, -52]) { add('bench', { x, z: -48.3, yaw: Math.PI, s: 1.6 }); box(x, -48.3, 0.615 * 1.6, 0.245 * 1.6, Math.PI, 1.5) }
for (const x of [-79, -45]) { add('streetlamp', { x, z: -48.4, s: 1.7 }); circ(x, -48.4, 0.35, 4) }
for (const x of [-70, -54]) { add('tree-gifts', { x, z: -33, s: 1.4 }); circ(x, -33, 1.3, 4) }
for (const x of [-77, -47]) add('gift-tall', { x, z: -47.3, s: 1.3, color: '#ffffff' })

export function canopy(y:number) {
  return y < 11.7 ? 7.42 - (y - 2.55) * .35 : .18 + 4.04 * (18.4 - y) / 6.7
}
export const ORNAMENTS = Array.from({ length: CAPACITY }, (_, i) => {
  const t = 0.12 + (0.72 * i) / (CAPACITY-1), a = i * 2.399963, y = 2.65 + t * 15.4, r = canopy(y) + .48
  return { id: `tree-slot-${String(i + 1).padStart(2, '0')}`, x: Math.sin(a) * r, y, z: Math.cos(a) * r }
})
export const LETTER_DESKS = Array.from({ length: 8 }, (_, i) => {
  const deg = 22.5 + i * 45, d = polar(14.6, deg)
  circ(d.x, d.z, 0.55, 2)
  return { id: `letter-desk-${i + 1}`, x: d.x, z: d.z, yaw: faceCenter(d.x, d.z), stand: polar(12.8, deg) }
})

/** Stable hooks for future systems (letters / votes / train UI). `x,z` is where the player stands; `r` the trigger radius. */
export type Interaction = { id: string; x: number; z: number; r: number; yaw: number }
const at2 = (id: string, p: { x: number; z: number }, r: number, yaw: number): Interaction => ({ id, x: p.x, z: p.z, r, yaw })
export const INTERACTIONS = {
  ChristmasTreeInteraction: [at2('tree-main', polar(9, 0), 9, Math.PI)] as Interaction[],
  LetterWritingInteraction: LETTER_DESKS.map((d) => at2(d.id, d.stand, 2.2, d.yaw)),
  AwardsHallInteraction: [
    at2('awards-info', hallAt(0, 5.2), 3.2, HALL.yaw + Math.PI),
    at2('awards-stage', hallAt(-3, -7.4), 3.5, HALL.yaw + Math.PI),
    ...HALL_BOOTHS.map((b) => at2(b.id, hallAt(b.u - b.side * 1.6, b.v), 2, HALL.yaw + (b.side < 0 ? Math.PI / 2 : -Math.PI / 2))),
  ],
  TrainStationInteraction: [at2('station-platform', { x: STATION.x, z: -48.3 }, 4, Math.PI)],
}

// ---- signs (text rendered by Landmarks) ----
export type SignDef = { id: string; text: string; sub?: string; x: number; z: number; yaw: number; w: number; h: number; color: string }
export const SIGNS: SignDef[] = []
{
  const sign = (id: string, text: string, sub: string, p: { x: number; z: number }, yaw: number, color: string, w = 3.6) => {
    SIGNS.push({ id, text, sub, x: p.x, z: p.z, yaw, w, h: 1.3, color })
    box(p.x, p.z, w / 2, 0.2, yaw, 3.2)
  }
  const junction = (id: string, r: Road, text: string, sub: string, color: string, side: 1 | -1) => {
    const p = beside(r, 14, side * (r.w / 2 + 2.8))
    sign(id, text, sub, p, faceCenter(p.x, p.z), color)
  }
  junction('sign-market', ROADS.market, '크리스마스 마켓', 'Bryant Park', '#c0392b', -1)
  junction('sign-west', ROADS.west, '브루클린 눈꽃 마을', 'Brooklyn Heights', '#9a7448', 1)
  junction('sign-east', ROADS.east, '얼음 호수 · 모닥불', 'Frozen Lake', '#2f7a8a', -1)
  junction('sign-south', ROADS.south, '남쪽 숲길', 'Forest Trail', '#3a6b4a', 1)
  junction('sign-hall', ROADS.hall, '은하수반 어워즈 홀', 'Galaxy Awards', '#4b5bd6', 1)
  junction('sign-station', ROADS.station, '크리스마스 익스프레스 역', 'Christmas Express', '#8b1e1e', -1)
  { const p = polar(11.5, 135); sign('sign-tree', '소원의 크리스마스 트리', '편지를 써서 트리에 걸어보세요', p, Math.atan2(p.x, p.z), '#2f9e5b', 4.2) }
  { const p = beside(ROADS.lake, 6, 4.2); sign('sign-rest', '추억의 쉼터', '모닥불 · 산장 · 호수', p, p.yaw, '#d9822b') }
}

/** Where forest trees must not grow. */
const v4Clear = (x: number, z: number) =>
  plazaEdgeBuildings.some(([bx,bz]) => Math.hypot(x-bx,z-bz) < 11) ||
  Math.hypot(x - HALL.x, z - HALL.z) < 26 || railDist(x, z) < 9 || (Math.abs(x - STATION.x) < 30 && z > -52 && z < -30)

// ---- D. winter forest (dense outside the village, sparse groves inside) ----
const trees: { x: number; z: number; s: number }[] = []
for (let n = 0; n < 9000 && trees.length < 760; n++) {
  const a = rnd() * Math.PI * 2
  const r = Math.sqrt(40 * 40 + rnd() * (WORLD_R * WORLD_R - 40 * 40))
  const x = Math.sin(a) * r, z = Math.cos(a) * r
  if (rnd() > 0.06 + 0.94 * sstep(85, 150, r)) continue
  if (onRoad(x, z, 4.5) || nearLake(x, z, 6) || v4Clear(x, z) ||
      rooms.some(room => Math.hypot(room.x - x, room.z - z) < 9) ||
      Math.hypot(x - festival.x, z - festival.z) < 50 ||
      Math.hypot(x - timesSquare.x, z - timesSquare.z) < 25 ||
      Math.hypot(x - school.x, z - school.z) < 24) continue
  if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < (c.hx ? 11 : 3))) continue
  if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue
  trees.push({ x, z, s: 2.4 + rnd() * 1.8 })
}
for (const t of trees) {
  if(t.z>163 && Math.abs(t.x-district.x)<87) { rnd(); continue }
  // 'tree-star' is a shadow caster (32 meshes): keep it to the one plaza tree.
  add('tree-plain', { x: t.x, z: t.z, y: height(t.x, t.z) - 0.1, yaw: rnd() * 6.28, s: t.s })
  circ(t.x, t.z, 0.3 * t.s, 12)
}

// Christmas tree string lights (spiral around the giant tree)
export const treeBulbs: Item[] = Array.from({ length: 260 }, (_, i) => {
  const t = i / 260, y = 2.7 + t * 15.2
  const a = t * Math.PI * 2 * 9
  const r = canopy(y) + .3
  return { x: Math.sin(a) * r, y, z: Math.cos(a) * r, color: ['#ffb347', '#ffe08a', '#ff5a4a', '#7be08f', '#ffd9a0'][i % 5] }
})

// Chimney smoke sources (chimney top measured on cottage.glb: local x .62, y 2.72, z -.32)
export const smoke: [number, number, number][] = houses.filter((_, i) => i % 3 !== 2).map((h) => {
  const lx = 0.62 * h.s, lz = -0.32 * h.s, c = Math.cos(h.yaw), s = Math.sin(h.yaw)
  return [h.x + lx * c + lz * s, height(h.x, h.z) + 2.8 * h.s, h.z - lx * s + lz * c]
})

{ const c = hallAt(12.95, 0); smoke.push([c.x, 9.2, c.z]); smoke.push([STATION.x + 9, 7.2, STATION.z]) }

// Warm glow sprites (lamp heads, lanterns, fire)
export const halos: [number, number, number][] = [
  ...(W['streetlamp'] ?? []).map((l): [number, number, number] => [l.x, l.y! + 3.2, l.z]),
  ...(W['lantern'] ?? []).map((l): [number, number, number] => [l.x, l.y! + 0.6, l.z]),
]
// hall windows + chandeliers, station windows
for (const v of [-10, -5, 0, 5, 10]) for (const s of [-1, 1]) { const p = hallAt(s * 12.6, v); halos.push([p.x, 2.6, p.z]) }
for (const u of [-8.2, 8.2]) { const p = hallAt(u, 15.6); halos.push([p.x, 2.6, p.z]) }
for (const v of [10, 0, -9]) { const p = hallAt(0, v); halos.push([p.x, 6.2, p.z]) }
for (const x of [-8, -4, 4, 8]) for (const z of [-46.9, -39.1]) halos.push([STATION.x + x * 1.1, 2.4, z])
for (const t of tables) halos.push([t.x, 1.5, t.z])

// ---- moving train: 2 circles per unit, rewritten each frame by updateTrain (parked far away until then) ----
export const trainPose = TRAIN.units.map(() => ({ x: 0, z: 0, yaw: 0 }))
export const moving: Collider[] = TRAIN.units.flatMap(() => [0, 1].map(() => ({ x: 1e5, z: 1e5, r: 1.6, h: 3 })))
export function updateTrain(s: number) {
  for (let i = 0; i < TRAIN.units.length; i++) {
    const u = TRAIN.units[i], p = railAt(s + u.d, trainPose[i]), fx = Math.sin(p.yaw) * u.len * 0.2, fz = Math.cos(p.yaw) * u.len * 0.2
    moving[2 * i].x = p.x + fx; moving[2 * i].z = p.z + fz
    moving[2 * i + 1].x = p.x - fx; moving[2 * i + 1].z = p.z - fz
  }
}

// ---- collision ----
const PR = 0.45
/** Push a circle (x,z,PR) out of all colliders at height y. Returns corrected [x,z]. */
const CELL = 16
let grid: Map<number, Collider[]> | null = null
const key = (i: number, j: number) => i * 4096 + j
/** Bucket colliders by cell, each padded by its extent so a point only needs its own cell. */
function cellOf(x: number, z: number) {
  if (!grid) {
    grid = new Map()
    for (const c of colliders) {
      const e = (c.r ?? Math.hypot(c.hx!, c.hz!)) + PR + 1
      for (let i = Math.floor((c.x - e) / CELL); i <= Math.floor((c.x + e) / CELL); i++)
        for (let j = Math.floor((c.z - e) / CELL); j <= Math.floor((c.z + e) / CELL); j++) {
          const k = key(i, j)
          const bucket = grid.get(k)
          if (bucket) bucket.push(c)
          else grid.set(k, [c])
        }
    }
  }
  return grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []
}
export function resolve(x: number, z: number, y: number): [number, number] {
  const cs = cellOf(x, z), n = cs.length
  for (let i = 0; i < n + moving.length; i++) {
    const c = i < n ? cs[i] : moving[i - n]
    if (y > c.h) continue
    if (c.r !== undefined) {
      const dx = x - c.x, dz = z - c.z, rr = c.r + PR
      const d2 = dx * dx + dz * dz
      if (d2 < rr * rr) {
        if (!d2) { x += rr; continue }
        const d = Math.sqrt(d2)
        x = c.x + (dx / d) * rr
        z = c.z + (dz / d) * rr
      }
    } else {
      const cs = Math.cos(c.yaw!), sn = Math.sin(c.yaw!)
      const dx = x - c.x, dz = z - c.z
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
      const hx = c.hx! + PR, hz = c.hz! + PR
      if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
        let nx = lx, nz = lz
        if (hx - Math.abs(lx) < hz - Math.abs(lz)) nx = Math.sign(lx || 1) * hx
        else nz = Math.sign(lz || 1) * hz
        x = c.x + nx * cs + nz * sn
        z = c.z - nx * sn + nz * cs
      }
    }
  }
  return [x, z]
}
/** True if the 3D point is inside any collider volume (used by the camera). */
export function blocked(x: number, z: number, y: number) {
  for (const [bx, bz, hx, hz, , h] of parkBoxes) if (h > 3 && y < h && Math.abs(x - bx) < hx && Math.abs(z - bz) < hz) return true
  if (y > 3.3 && Math.abs(x - cafe.x) < cafe.hw + .3 && Math.abs(z - cafe.z) < cafe.hd + .3) return true
  if (y > 3.78 && rooms.some(r=>Math.abs(x-r.x)<5.1 && Math.abs(z-r.z)<4.1)) return true
  if (y > 3 && Math.abs(x-STATION.x)<3.5 && Math.abs(z-STATION.z)<3.6) return true
  const [rx, rz] = resolve(x, z, y)
  return Math.abs(rx - x) + Math.abs(rz - z) > 0.08
}

let spawns: { x: number; z: number; yaw: number }[] | null = null
/** Plaza spawn slots (lazy, deterministic): clear of colliders and decor, >= 2 m apart, not on a letter desk. Slot 0 is the original start (0, 22). */
export function getSpawns() {
  if (spawns) return spawns
  const out: { x: number; z: number; yaw: number }[] = []
  const decor = ['lantern', 'gift-square', 'gift-tall', 'gift-round', 'reindeer'].flatMap((k) => W[k] ?? [])
  const stands = INTERACTIONS.LetterWritingInteraction
  const clear = (x:number,z:number) => {
    if(decor.some(d=>Math.hypot(d.x-x,d.z-z)<=1.8) || stands.some(d=>Math.hypot(d.x-x,d.z-z)<=2.6))return false
    for(let k=0;k<8;k++){
      const px=x+Math.sin(k*Math.PI/4)*.9,pz=z+Math.cos(k*Math.PI/4)*.9
      const [rx,rz]=resolve(px,pz,height(px,pz))
      if(Math.hypot(rx-px,rz-pz)>1e-6)return false
    }
    return true
  }
  // The first participant keeps the familiar arrival point. The remaining
  // positions are selected by maximum minimum distance across the usable square.
  // This spreads even a simultaneous 26-person join over the full plaza.
  if(clear(0,22))out.push({x:0,z:22,yaw:Math.PI})
  const candidates:{x:number;z:number}[]=[]
  for(let x=-33;x<=33;x+=2.5)for(let z=-33;z<=33;z+=2.5){
    const r=Math.hypot(x,z)
    if(r>=16&&r<=PLAZA-4&&clear(x,z))candidates.push({x,z})
  }
  while(out.length<CAPACITY&&candidates.length){
    let best=0,score=-1
    for(let i=0;i<candidates.length;i++){
      const p=candidates[i]
      const distance=out.length ? Math.min(...out.map(o=>Math.hypot(o.x-p.x,o.z-p.z))) : 100-Math.abs(Math.hypot(p.x,p.z)-22)
      if(distance>score){best=i;score=distance}
    }
    const [p]=candidates.splice(best,1)
    if(score<2.8)break
    out.push({...p,yaw:faceCenter(p.x,p.z)})
  }
  return (spawns = out)
}

import { parkBoxes, parkCircles, park, cafe, bryant, onBryantIce } from './park.ts'
for (const [x, z, hx, hz, yaw, h] of parkBoxes) box(x, z, hx, hz, yaw, h)
for (const [x, z, r, h] of parkCircles) circ(x, z, r, h)
/** Skating surface: the Winter Village rink and the Bryant Park rink. */
export const onSkate = (x: number, z: number) => onIce(x, z) || onBryantIce(x, z)
export const places = [
  { name: '미드타운 광장', x: 0, z: 22, action: '소원 트리' },
  { name: '브루클린 눈꽃 마을', x: -60, z: -9, action: '종 울리기' },
  { name: '사탕 숲', x: 14, z: -100, action: '사탕 찾기' },
  { name: '얼음 호수', x: LAKE.x, z: LAKE.z, action: '기념 촬영' },
  { name: '오로라 언덕', x: 40, z: -138, action: '기념 촬영' },
  { name: '익스프레스 역', x: STATION.x, z: -48, action: '열차 탑승' },
  { name: '브라이언트 크리스마스 마켓', x: 7, z: 60, action: '쿠키 나누기' },
  { name: '어워즈 홀', ...hallAt(0, 6), action: '어워즈 투표' },
  ...rooms.map((r, i) => ({ ...r, z: r.z + 2, action: ['선물 포장', '타임캡슐', '편지 읽기'][i] })),
  { name:'윈터 빌리지 대로', x: district.x, z: 175, action:'기념 촬영' },
  { name:'뉴욕 아이스링크', x: rink.x, z: rink.z, action:'기념 촬영' },
  { name: '갤럭시 페스티벌', ...festival, action: '축제 활동' },
  { name: '차량 대여소', x: garage.x + 2, z: garage.z, action: '차량 선택' },
  { name: '은하수반 학교', ...school, action: '교실 모임' },
  { name: '록펠러 플라자', ...rockefeller, action: '시상식' },
  { name: '타임스 스퀘어', ...timesSquare, action: '기념 촬영' },
  { name: '은하수반 게임 아카이브', ...viewingArea, action: '게임 아카이브 열기' },
  { name: '5번가 · Fifth Avenue', x: 15, z: 52, action: '기념 촬영' },
  { name: '센트럴 파크', x: park.x + 6, z: park.z - 12, action: '숨은 선물 찾기' },
  { name: '크리스마스 카페', x: cafe.x + cafe.hw + 4, z: cafe.z, action: '기념 촬영' },
  { name: '갤럭시 레이싱 서킷', x: raceCourse[0][0], z: raceCourse[0][1], action: '레이싱 안내' },
]
// Reserve nearby walkable landing points, keeping the first arrival on the landmark.
export function arrival(index: number, occupied: Pose[]) {
  const target = places[index]
  // Returning to the plaza uses the same widely spaced spawn grid instead of
  // stacking the whole class on the map marker.
  if(index===0) {
    const slot=getSpawns().find(s=>occupied.every(p=>Math.hypot(s.x-p.x,s.z-p.z)>=2.8))
    if(slot)return {x:slot.x,z:slot.z}
  }
  const room = rooms[index - 8]
  for (let ring = 0; ring <= 8; ring++) {
    const count = Math.max(1, ring * 6)
    for (let i = 0; i < count; i++) {
      const angle = (i + ring * .5) * Math.PI * 2 / count
      const radius = ring * (index===11 ? 2.15 : index===12 ? 2.6 : .955)
      const x = target.x + Math.sin(angle) * radius, z = target.z + Math.cos(angle) * radius
      if (room && (Math.abs(x-room.x)>4.3 || Math.abs(z-room.z)>3.3)) continue
      if (occupied.some(p=>Math.hypot(p.x-x,p.z-z)<.94)) continue
      const [rx,rz] = resolve(x,z,height(x,z))
      if (rx===x && rz===z) return {x,z}
    }
  }
  return target
}
export function nearest(x: number, z: number) {
  let distance = Infinity, index = 0
  places.forEach((p, i) => {
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < distance) { index = i; distance = d }
  })
  if (z>=district.start && Math.abs(x-district.x)<=district.halfWidth)
    return {index: onIce(x,z)?12:11,distance:0}
  return { index, distance }
}
for (const r of rooms) {
  for (const side of [-1, 1]) {
    box(r.x + side * 5, r.z, .16, 4, 0, 6)
    box(r.x + side * 3.4, r.z + 4, 1.76, .16, 0, 6)
    add('lantern', { x: r.x + side * 2, z: r.z + 4.6, s: 1.5 })
  }
  box(r.x, r.z - 4, 5, .16, 0, 6)
  box(r.x, r.z - 2, 3, .7, 0, 1.4)
}
export const sweets = [[14,-102],[10,-97],[17,-96],[18,-104],[10,-104]]
for (let i = 0; i < 14; i++) {
  const a = i * Math.PI / 7, x = 14 + Math.sin(a)*8, z = -100 + Math.cos(a)*8
  add('candy-cane', { x,z,s:3,yaw:a+Math.PI })
  circ(x,z,.3,4)
  if (i%2) { add('tree-gifts',{x:x+Math.sin(a)*2,z:z+Math.cos(a)*2,s:1.5}) }
}
// Fill gaps between the original roads and buildings without changing the seeded forest.
export const blocks = [
  [12,-44,0], [29,-52,0], [-21,-43,0], [...plazaEdgeBuildings[0]], [40,-23,0], [53,-27,0],
  [-65,-22,0], [-78,-24,0], [-44,12,2], [-57,21,2], [...plazaEdgeBuildings[1]],
  [-19,41,1], [-19,54,1], [-19,67,1], [-26,80,1], [23,44,3], [24,57,3],
  [18,93,3], [18,106,3], [46,19,2], [59,19,2],
].map(([x,z,q],i)=>{
  const yaw = q*Math.PI/2, h = 15 + (i*7%5)*1.3
  box(x,z,6,4.5,yaw,h+.5)
  return {x,z,y:height(x,z),yaw,h}
})

export const cabs = [[-67,-13,1.8], [32,-17,Math.PI/2], [-10,50,-.16], [14,88,Math.PI]].map(([x,z,yaw])=>{
  box(x,z,1.08,2.45,yaw,2.3)
  return {x,z,y:height(x,z),yaw}
})

// Midtown is a pedestrian gathering space. Food stalls remain in the dedicated markets.

export const streets = [[-33,-10,Math.PI/2,'BROOKLYN HTS'],[9,33,Math.PI,'W 42 ST'],[-8,52,Math.PI/2,'6 AV'],[18,55,-Math.PI/2,'5 AV'],[-41,-11,Math.PI/2,'HENRY ST']] as const
for (const [x,z] of streets) circ(x,z,.09,4)
for (let i=0;i<festoon.length;i+=11) {
  for (const p of [festoon[i],festoon[i+10]]) circ(p.x,p.z,.08,6)
}

// Broad central walk, two parallel shopping streets and four open rink entrances.
export const kiosks = stallSigns.length
export const gateZ = 187
export const marketPines: {x:number;z:number}[]=[]
for (const side of [-1,1]) {
  const yaw = -side*Math.PI/2
  const east = (offset:number)=> district.x+offset*side
  for (const [offset, rows] of [
    [14,[182,191,200]],
    [35,[211,221,231,241,251,261]],
    [60,[185,198,211,224,237,250,263,276]],
  ] as const) for (const z of rows){
    const x=east(offset)
    stallSigns.push({x,z,yaw,s:2,color:SIGN_COLORS[stallSigns.length%5]})
    box(x,z,3.18,2.03,yaw,5)
  }
  for (let i=0;i<9;i++) {
    const x=east(76),z=182+i*12.6,h=16+(i*7%5)*2
    blocks.push({x,y:0,z,yaw,h})
    box(x,z,6,4.5,yaw,h+.5)
  }
  for (let i=0;i<5;i++){
    const x=east(13+i*12.6)
    for(const [z,ry] of [[290,Math.PI],[172,0]]){
      if(z===172 && i<2) continue
      blocks.push({x,z,y:0,yaw:ry,h:16+3*(i%3)})
      box(x,z,6,4.5,ry,17+3*(i%3))
    }
  }
  box(east(10),gateZ,.48,.6,0,10)
  for(const z of [218,252])box(east(19.15),z,.14,7,0,1.25)
  for(const z of [185,210,235,260,280]){
    const x=east(40)
    marketPines.push({x,z})
    circ(x,z,1.75,8)
    add('bench',{x:east(42.6),z,yaw:-yaw,s:2})
    box(east(42.6),z,1.26,.52,yaw,1.4)
  }
  for(const z of [210,221,232,243,254,265]){
    const x=east(31)
    add('streetlamp',{x,z,s:2.25})
    circ(x,z,.35,5)
    halos.push([x,4.2,z])
  }
  for(const z of [194,242]) {
    const x=east(66)
    cabs.push({x,z,y:0,yaw:side>0?0:Math.PI})
    box(x,z,1.08,2.45,0,2.3)
  }
}
export const villageTree = {x:district.x,z:278}
add('tree-star',{...villageTree,s:TREE_S})
circ(villageTree.x,villageTree.z,6.8,22)

export const stage = { x: 94, z: 123, width: 20, depth: 6 }
export const cityBuildings = [
  { x: 140, z: 35, w: 18, d: 12, h: 5, c: '#706372', label: 'GALAXY CLASS SCHOOL' },
  { x: 26, z: 133, w: 13, d: 11, h: 26, c: '#65687a', label: 'THE WINTER TIMES' },
  { x: 42, z: 140, w: 12, d: 12, h: 37, c: '#50566f', label: 'TIMES SQUARE' },
  { x: 58, z: 137, w: 10, d: 13, h: 30, c: '#756974', label: 'NEW YORK · 2026' },
  { x: 28, z: 107, w: 13, d: 9, h: 19, c: '#675c5f', label: '' },
  { x: 53, z: 105, w: 10, d: 11, h: 24, c: '#626c7a', label: '' },
]
for (const b of cityBuildings) {
  if (b.x !== school.x) box(b.x, b.z, b.w / 2, b.d / 2, 0, b.h + 1)
  else {
    box(b.x, b.z - 6, 9, 0.18, 0, 6)
    for (const s of [-1, 1]) {
      box(b.x + s * 9, b.z, 0.18, 6, 0, 6)
      box(b.x + s * 5.5, b.z + 6, 3.5, 0.18, 0, 6)
    }
  }
}
box(stage.x, stage.z + 3, 10, 0.3, 0, 8)
for (const side of [-1, 1]) {
  box(archivePavilion.x + side * archivePavilion.halfWidth, archivePavilion.z + archivePavilion.depth / 2, .24, archivePavilion.depth / 2, 0, archivePavilion.wallHeight)
  box(archivePavilion.x + side * 4.65, archivePavilion.z + .15, 1.1, .25, 0, archivePavilion.wallHeight)
}
box(archivePavilion.x, archivePavilion.z + archivePavilion.depth - .2, archivePavilion.halfWidth, .24, 0, archivePavilion.wallHeight)
add('tree-star', { x: 87, z: 134, s: TREE_S })
circ(87, 134, 5.4, 23)

export const treats = [
  ['HOT COCOA','핫초코'], ['NY PRETZELS','프레첼'], ['GINGERBREAD','진저브레드'],
  ['APPLE CIDER','애플 사이다'], ['CANDY CANES','사탕 지팡이'], ['MAPLE COOKIES','메이플 쿠키'],
]
const goods = [['WINTER KNITS','손뜨개 장갑'],['FRESH PRETZELS','프레첼'],['GLASS & GOLD','유리 장식'],['HOT CHOCOLATE','핫초코']]
export const offering=(i:number)=>i<kiosks?treats[i%treats.length]:goods[(i-kiosks)%goods.length]
export function counterAt(x:number,z:number) {
  return stallSigns.findIndex(s=>Math.hypot(x-s.x-Math.sin(s.yaw)*s.s,z-s.z-Math.cos(s.yaw)*s.s)<3.2)
}

// The first three IDs are used by existing SQLite ballots.
export const awards = ['분위기 메이커', '리액션왕', '숨은 능력자']
export const ornaments = ['🔔','⭐','🎁','❤️','❄️','🧦','🍬']
export const ornamentColors = ['#c0392b', '#d4a017', '#2e6fd1', '#e8ecf5', '#2f9e5b']
export type Letter = { id:number; icon:number; color:number; message:string; recipient:number }
export const actions=['idle','walk','run','jump','fall','wave','celebrate','ride','wait','drive','dance','danceSpin','aisle','sit','skate'] as const
export type Pose = { id:number; x:number; y:number; z:number; yaw:number; state:typeof actions[number] }
export type Records = {
  people: {id:number; name:string}[]
  memories: {id:number; title:string; story:string}[]
  unlocked: boolean
  letters: (Omit<Letter, 'message'> & { message?:string })[]
  direct: Letter[]
  drafts: Letter[]
  ranks: {category:number; candidate:number}[]
  voted:number[]
}
