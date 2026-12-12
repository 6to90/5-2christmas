// World layout V2: deterministic, shared by rendering and collision.
export type Item = { x: number; y?: number; z: number; yaw?: number; s?: number; color?: string }
export type Collider = { x: number; z: number; h: number; r?: number; hx?: number; hz?: number; yaw?: number }

export const WORLD_R = 205
export const PLAZA = 30
export const TREE_S = 8.5
export const LAKE = { x: 122, z: -62, r: 20 }
/** Lake outline is slightly irregular so it doesn't read as a disc. */
export const lakeR = (a: number) => LAKE.r * (1 + 0.09 * Math.sin(3 * a + 1) + 0.05 * Math.sin(5 * a + 2))

/** V4 anchors. Awards hall (yaw faces the plaza) and the Christmas Express loop: a stadium of two straights + two half-circles. */
export const HALL = { x: 52, z: 52, yaw: Math.atan2(-52, -52), hw: 12, hd: 15 }
export const RAIL = { cx: -62, cz: -72, half: 20, r: 20 }
export const RAIL_LEN = 4 * RAIL.half + 2 * Math.PI * RAIL.r
export const STATION = { x: -62, z: -43, trackZ: RAIL.cz + RAIL.r }

const sstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Flat plaza + lake, gentle undulation in the village, rolling hills in the forest.
export function height(x: number, z: number) {
  const r = Math.hypot(x, z)
  const village = sstep(36, 70, r) * (0.9 * Math.sin(x * 0.045) * Math.cos(z * 0.04) + 0.5 * Math.sin(x * 0.11 + z * 0.09))
  const hills = sstep(105, 165, r) * (7 + 5 * Math.sin(x * 0.07) * Math.cos(z * 0.06) + 3 * Math.sin(x * 0.15 + z * 0.11))
  const lakeFlat = sstep(LAKE.r + 2, LAKE.r + 26, Math.hypot(x - LAKE.x, z - LAKE.z))
  // building pads: hall and station sit on level ground
  const pads = sstep(30, 46, Math.hypot(x - HALL.x, z - HALL.z)) * sstep(48, 72, Math.hypot(x - RAIL.cx, (z - RAIL.cz) * 1.3))
  return (village + hills) * lakeFlat * pads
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
const mkRoad = (w: number, ctrl: [number, number][]): Road => {
  const c = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]]
  const pts: [number, number][] = []
  for (let i = 1; i < c.length - 2; i++)
    for (let k = 0; k < 14; k++) {
      const t = k / 14, t2 = t * t, t3 = t2 * t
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

const giftKinds = ['gift-square', 'gift-tall', 'gift-round']
for (let i = 0; i < 14; i++) {
  const p = polar(8 + rnd() * 4, (i / 14) * 360 + rnd() * 12)
  add(pick(giftKinds), { ...p, yaw: rnd() * 6.28, s: 1.3 + rnd() * 0.9, color: '#ffffff' })
}
for (let i = 0; i < 6; i++) add('lantern', { ...polar(15, i * 60 + 30), s: 1.6 })
for (let i = 0; i < 6; i++) {
  const p = polar(19, i * 60)
  if (i % 3 === 0) continue // keep the road entrances open
  add('bench', { ...p, yaw: faceCenter(p.x, p.z), s: 1.6 })
  box(p.x, p.z, 0.615 * 1.6, 0.245 * 1.6, faceCenter(p.x, p.z), 1.5)
}
for (let i = 0; i < 8; i++) {
  const p = polar(PLAZA - 3, 22.5 + i * 45)
  add('streetlamp', { ...p, s: 1.7 })
  circ(p.x, p.z, 0.35, 4)
}
add('sleigh', { x: 17, z: -15, yaw: 2.2, s: 1.8 })
box(17, -15, 0.485 * 1.8, 0.9 * 1.8, 2.2, 2)
add('reindeer', { x: 12, z: -19, yaw: 2.6, s: 1.5 })
add('reindeer', { x: 14.5, z: -22, yaw: 2.4, s: 1.5 })
add('postbox', { x: -17, z: -14, yaw: faceCenter(-17, -14), s: 1.8 })
circ(-17, -14, 0.5, 2)
add('snowman', { x: -15, z: 15, yaw: faceCenter(-15, 15), s: 1.7 })
circ(-15, 15, 1.1, 3)
// candy canes along the plaza rim, skipping the four road mouths
for (let deg = 0; deg < 360; deg += 7.5) {
  const m = deg % 90
  if (m < 14 || m > 76 || Math.abs(deg - 45) < 14 || Math.abs(deg - 225) < 14) continue
  const p = polar(PLAZA - 0.8, deg)
  add('candy-cane', { ...p, yaw: faceCenter(p.x, p.z), s: 2.2 })
  circ(p.x, p.z, 0.3, 2.6)
}
// toy train parked in the plaza
add('train', { x: -7, z: -23, yaw: 0.4, s: 3.2 })
box(-7, -23, 0.26 * 3.2, 0.33 * 3.2, 0.4, 2)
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
  const p = beside(M, d, (M.w / 2 + 1.3) * ((d / 20) % 2 < 1 ? 1 : -1))
  add('streetlamp', { x: p.x, z: p.z, s: 1.7 })
  circ(p.x, p.z, 0.35, 4)
}
for (const d of [14, 66, 118]) {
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
const colors = ['#ffb347', '#ffe08a', '#ff5a4a', '#7be08f', '#ffd9a0']
const strings = (r: Road, from: number, to: number, step: number) => {
  for (let d = from, n = 0; d <= to; d += step, n++) {
    if ([14, 66, 118, 40, 92, 80].some((a) => Math.abs(a - d) < 3)) continue
    const a = beside(r, d, -(r.w / 2 + 1.3)), b = beside(r, d, r.w / 2 + 1.3)
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
      festoon.push({ x, z, y: height(x, z) + 3.6 - 0.9 * 4 * t * (1 - t), color: colors[(n + k) % 5] })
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
box(STATION.x - 8.75, STATION.z, 5.25, 3.5, 0, 6) // two wings, a 7 m passage between them
box(STATION.x + 8.75, STATION.z, 5.25, 3.5, 0, 6)
for (const x of [-72, -52]) { add('bench', { x, z: -48.3, yaw: Math.PI, s: 1.6 }); box(x, -48.3, 0.615 * 1.6, 0.245 * 1.6, Math.PI, 1.5) }
for (const x of [-79, -45]) { add('streetlamp', { x, z: -48.4, s: 1.7 }); circ(x, -48.4, 0.35, 4) }
for (const x of [-70, -54]) { add('tree-gifts', { x, z: -33, s: 1.4 }); circ(x, -33, 1.3, 4) }
for (const x of [-77, -47]) add('gift-tall', { x, z: -47.3, s: 1.3, color: '#ffffff' })

export const ORNAMENTS = Array.from({ length: 26 }, (_, i) => {
  const t = 0.12 + (0.72 * i) / 25, a = i * 2.399963, k = TREE_S / 7, r = ((1 - t) * 5.4 + 0.5) * k + 0.3
  return { id: `tree-slot-${String(i + 1).padStart(2, '0')}`, x: Math.sin(a) * r, y: (1.2 + t * 13.5) * k, z: Math.cos(a) * r }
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
  junction('sign-market', ROADS.market, '크리스마스 마켓', 'Christmas Market', '#c0392b', -1)
  junction('sign-west', ROADS.west, '주택가', 'Cottages', '#9a7448', 1)
  junction('sign-east', ROADS.east, '얼음 호수 · 모닥불', 'Frozen Lake', '#2f7a8a', -1)
  junction('sign-south', ROADS.south, '남쪽 숲길', 'Forest Trail', '#3a6b4a', 1)
  junction('sign-hall', ROADS.hall, '은하수반 어워즈 홀', 'Galaxy Awards', '#4b5bd6', 1)
  junction('sign-station', ROADS.station, '크리스마스 익스프레스 역', 'Christmas Express', '#8b1e1e', -1)
  { const p = polar(11.5, 135); sign('sign-tree', '소원의 크리스마스 트리', '편지를 써서 트리에 걸어보세요', p, Math.atan2(p.x, p.z), '#2f9e5b', 4.2) }
  { const p = beside(ROADS.lake, 6, 4.2); sign('sign-rest', '추억의 쉼터', '모닥불 · 산장 · 호수', p, p.yaw, '#d9822b') }
}

/** Where forest trees must not grow. */
const v4Clear = (x: number, z: number) =>
  Math.hypot(x - HALL.x, z - HALL.z) < 26 || railDist(x, z) < 9 || (Math.abs(x - STATION.x) < 30 && z > -52 && z < -30)

// ---- D. winter forest (dense outside the village, sparse groves inside) ----
const trees: { x: number; z: number; s: number }[] = []
for (let n = 0; n < 9000 && trees.length < 760; n++) {
  const a = rnd() * Math.PI * 2
  const r = Math.sqrt(40 * 40 + rnd() * (WORLD_R * WORLD_R - 40 * 40))
  const x = Math.sin(a) * r, z = Math.cos(a) * r
  if (rnd() > 0.06 + 0.94 * sstep(85, 150, r)) continue
  if (onRoad(x, z, 4.5) || nearLake(x, z, 6) || v4Clear(x, z)) continue
  if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < (c.hx ? 11 : 3))) continue
  if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue
  trees.push({ x, z, s: 2.4 + rnd() * 1.8 })
}
for (const t of trees) {
  // 'tree-star' is a shadow caster (32 meshes): keep it to the one plaza tree.
  add('tree-plain', { x: t.x, z: t.z, y: height(t.x, t.z) - 0.1, yaw: rnd() * 6.28, s: t.s })
  circ(t.x, t.z, 0.3 * t.s, 12)
}

// Christmas tree string lights (spiral around the giant tree)
export const treeBulbs: Item[] = Array.from({ length: 260 }, (_, i) => {
  const t = i / 260, k = TREE_S / 7
  const a = t * Math.PI * 2 * 9
  const r = ((1 - t) * 5.4 + 0.5) * k
  return { x: Math.sin(a) * r, y: (1.2 + t * 13.5) * k, z: Math.cos(a) * r, color: ['#ffb347', '#ffe08a', '#ff5a4a', '#7be08f', '#ffd9a0'][i % 5] }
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
          grid.get(k)?.push(c) ?? grid.set(k, [c])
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
        const d = Math.sqrt(d2) || 0.001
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
  const [rx, rz] = resolve(x, z, y)
  return Math.abs(rx - x) + Math.abs(rz - z) > 0.4
}

let spawns: { x: number; z: number; yaw: number }[] | null = null
/** 26 plaza spawn slots (lazy, deterministic): clear of colliders and decor, >= 2.8 m apart, not on a letter desk. Slot 0 is the original start (0, 22). */
export function getSpawns() {
  if (spawns) return spawns
  const out: { x: number; z: number; yaw: number }[] = []
  const decor = ['lantern', 'gift-square', 'gift-tall', 'gift-round', 'reindeer'].flatMap((k) => W[k] ?? [])
  const stands = INTERACTIONS.LetterWritingInteraction
  for (let i = -1; i < 6000 && out.length < 26; i++) {
    const a = i * 2.399963, r = i < 0 ? 22 : 16 + ((i * 0.6180339) % 1) * 10
    const x = i < 0 ? 0 : Math.sin(a) * r, z = i < 0 ? 22 : Math.cos(a) * r
    let ok = decor.every((d) => Math.hypot(d.x - x, d.z - z) > 1.8) && stands.every((d) => Math.hypot(d.x - x, d.z - z) > 2.6) && out.every((o) => Math.hypot(o.x - x, o.z - z) >= 2.8)
    for (let k = 0; ok && k < 8; k++) {
      const [rx, rz] = resolve(x + Math.sin(k * 0.785) * 0.9, z + Math.cos(k * 0.785) * 0.9, 0)
      ok = Math.hypot(rx - x - Math.sin(k * 0.785) * 0.9, rz - z - Math.cos(k * 0.785) * 0.9) < 1e-6
    }
    if (ok) out.push({ x, z, yaw: faceCenter(x, z) })
  }
  return (spawns = out)
}
