import type { SoloId } from './solo.ts'
// New districts: Central Park, Christmas Café, Winter Arcade. Pure data shared by collision (world.ts), rendering and the server.
export const park = { x: 56, z: -68, r: 18 }
export const cafe = { x: -76, z: 68, hw: 8, hd: 6, door: 1.3 } // door in the +x wall, facing the plaza
export const arcade = { x: -68, z: 38, hw: 13, hd: 9, door: 2 } // door in the +z wall
export const pond = { x: park.x - 5, z: park.z + 3, r: 5.5 }

export type Seat = { id: number; x: number; z: number; yaw: number; kind: 'bench' | 'cafe'; spot: string }
export const SEATS: Seat[] = []
export const parkBoxes: [number, number, number, number, number, number][] = [] // x,z,hx,hz,yaw,h
export const parkCircles: [number, number, number, number][] = [] // x,z,r,h
const seat = (kind: Seat['kind'], x: number, z: number, yaw: number, spot: string) => SEATS.push({ id: SEATS.length, x, z, yaw, kind, spot })

// Benches face the path ring around the pond.
for (let i = 0; i < 6; i++) {
  const a = i / 6 * Math.PI * 2 + .3, rr = 12
  const x = pond.x + Math.sin(a) * rr, z = pond.z + Math.cos(a) * rr
  const yaw = Math.atan2(-Math.sin(a), -Math.cos(a)) // facing the pond
  parkBoxes.push([x, z, 1.1, .35, yaw, .9])
  // The sitter stands 0.15 behind the bench centre so the avatar does not clip the slats.
  seat('bench', x, z, yaw, '센트럴 파크 벤치')
}
parkCircles.push([pond.x, pond.z, pond.r, 3])
const rand = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
export const parkTrees: { x: number; z: number; s: number }[] = []
for (let i = 0; i < 34; i++) {
  const a = rand(i) * Math.PI * 2, rr = 14.5 + rand(i + 50) * (park.r - 14)
  const x = park.x + Math.sin(a) * rr, z = park.z + Math.cos(a) * rr
  parkTrees.push({ x, z, s: .8 + rand(i + 99) * .7 })
  parkCircles.push([x, z, .7, 7])
}
export const parkLamps = Array.from({ length: 6 }, (_, i) => {
  const a = i / 6 * Math.PI * 2 + .6
  return { x: park.x + Math.sin(a) * 15, z: park.z + Math.cos(a) * 15 }
})
for (const l of parkLamps) parkCircles.push([l.x, l.z, .25, 4])
// Hidden discoveries (client-side exploration notes).
export const secrets = [
  { x: park.x + 12, z: park.z - 10, text: '숨은 눈사람 가족을 찾았어요!' },
  { x: park.x - 13, z: park.z - 6, text: '얼어붙은 연못 옆에서 반짝이는 선물을 찾았어요!' },
  { x: park.x + 2, z: park.z + 16, text: '나무 틈의 작은 산타 인형을 찾았어요!' },
]
export const bridge = { x: pond.x + 1, z: pond.z - 11, len: 6, yaw: 0 }

// ---- Christmas Café: walls with an east door, counter, 4 tables and 12 chairs ----
const wt = .25, wh = 3.4
parkBoxes.push([cafe.x, cafe.z - cafe.hd, cafe.hw, wt, 0, wh], [cafe.x, cafe.z + cafe.hd, cafe.hw, wt, 0, wh], [cafe.x - cafe.hw, cafe.z, wt, cafe.hd, 0, wh])
const gapHalf = cafe.door
const eastLen = cafe.hd - gapHalf
parkBoxes.push([cafe.x + cafe.hw, cafe.z - gapHalf - eastLen / 2, wt, eastLen / 2, 0, wh], [cafe.x + cafe.hw, cafe.z + gapHalf + eastLen / 2, wt, eastLen / 2, 0, wh])
parkBoxes.push([cafe.x - cafe.hw + 1.1, cafe.z, .6, 3.2, 0, 1.1]) // counter
export const cafeTables = [[-2, -2.5], [-2, 2.5], [3, -2.5], [3, 2.5]].map(([dx, dz]) => ({ x: cafe.x + dx, z: cafe.z + dz }))
for (const t of cafeTables) {
  parkCircles.push([t.x, t.z, .6, 1])
  for (const [sx, sz] of [[-1.15, 0], [1.15, 0], [0, 1.15]]) {
    const x = t.x + sx, z = t.z + sz
    seat('cafe', x, z, Math.atan2(t.x - x, t.z - z), '크리스마스 카페')
    parkBoxes.push([x, z, .3, .3, 0, .5])
  }
}

// ---- Winter Arcade: walls with a south door and 8 portals along the back (north) wall ----
const ax = arcade.x, az = arcade.z
parkBoxes.push([ax, az - arcade.hd, arcade.hw, wt, 0, wh], [ax - arcade.hw, az, wt, arcade.hd, 0, wh], [ax + arcade.hw, az, wt, arcade.hd, 0, wh])
const southLen = arcade.hw - arcade.door
parkBoxes.push([ax - arcade.door - southLen / 2, az + arcade.hd, southLen / 2, wt, 0, wh], [ax + arcade.door + southLen / 2, az + arcade.hd, southLen / 2, wt, 0, wh])
export type Portal = { id: string; label: string; x: number; z: number; arena?: 'mayhem' | 'frost' | 'heist'; solo?: SoloId }
const portalSpec: [string, string, Portal['arena']?, SoloId?][] = [
  ['snow', '눈싸움'], ['race', '크리스마스 레이싱'], ['treasure', '보물찾기'], ['quiz', '퀴즈 쇼'], ['dance', '댄스 파티'],
  ['mayhem', 'SNOWBALL MAYHEM', 'mayhem'], ['frost', 'FROST RUSH', 'frost'], ['heist', 'GIFT HEIST', 'heist'],
  ['roll', 'SNOWMAN ROLL', undefined, 'roll'], ['rhythm', 'SNOWFLAKE RHYTHM', undefined, 'rhythm'], ['chimney', 'CHIMNEY CATCH', undefined, 'chimney'],
  ['runner', 'RUDOLPH RUNNER', undefined, 'runner'], ['circuit', 'LIGHT CIRCUIT', undefined, 'circuit'], ['match', 'STOCKING MATCH', undefined, 'match'],
  ['cookie', 'COOKIE MEMORY', undefined, 'cookie'], ['toss', 'PRESENT TOSS', undefined, 'toss'], ['wrap', 'SANTA WRAP RUSH', undefined, 'wrap'],
  ['carol', 'CAROL & TREE QUIZ', undefined, 'carol'],
]
// Two rows of nine portals along the back wall: row 0 against the wall, row 1 one step in front.
const perRow = 9
export const portals: Portal[] = portalSpec.map(([id, label, arena, soloId], i) => ({
  id, label, arena, solo: soloId,
  x: ax - arcade.hw + 1.8 + (i % perRow) * ((arcade.hw * 2 - 3.6) / (perRow - 1)), z: az - arcade.hd + 1.6 + Math.floor(i / perRow) * 3.6,
}))
export const arcadeScreen = { x: ax, z: az + 1 } // lobby/leaderboard screen is read from the 아케이드 tab
export const SEAT_REACH = 2.2
export const nearSeat = (x: number, z: number) => {
  let best: Seat | undefined, d = SEAT_REACH
  for (const s of SEATS) { const k = Math.hypot(s.x - x, s.z - z); if (k < d) { d = k; best = s } }
  return best
}
export const nearPortal = (x: number, z: number) => portals.find(p => Math.hypot(p.x - x, p.z - z) < 1.8)

// Chairs/benches are free when no other avatar is sitting on them; the server enforces the same rule.
export const seatTaken = (s: Seat, poses: Iterable<{ id: number; x: number; z: number; state: string }>, self: number) => {
  for (const p of poses) if (p.id !== self && p.state === 'sit' && Math.hypot(p.x - s.x, p.z - s.z) < .5) return true
  return false
}
// Where a standing avatar lands: behind the seat first, then either side; the caller verifies with resolve().
export const standSpots = (s: Seat) => [Math.PI, Math.PI / 2, -Math.PI / 2, 0].map(a => ({ x: s.x + Math.sin(s.yaw + a) * 1.1, z: s.z + Math.cos(s.yaw + a) * 1.1 }))

// Wall boxes (x,z,hx,hz) of each building, derived from the same list the collision uses.
export const wallsOf = (b: 'cafe' | 'arcade') => {
  const c = b === 'cafe' ? cafe : arcade
  return parkBoxes.filter(([x, z, hx, hz]) => hx === wt || hz === wt ? Math.abs(x - c.x) <= c.hw + .5 && Math.abs(z - c.z) <= c.hd + .5 && hz * hx < 40 && !(hx === .3) : false)
}

// ---- Bryant Park Winter Village: skating rink (24 x 18), fence with two gates, benches, market stalls, race course ----
export const bryant = { x: 52, z: 88, w: 24, d: 18, gate: 2.2 }
export const onBryantIce = (x: number, z: number) => Math.abs(x - bryant.x) < bryant.w / 2 && Math.abs(z - bryant.z) < bryant.d / 2
export const bryantFence: [number, number, number, number][] = [] // x,z,hx,hz of each fence section (rendering)
export const bryantGates = [{ x: bryant.x - bryant.w / 2, z: bryant.z, side: 'west' }, { x: bryant.x, z: bryant.z - bryant.d / 2, side: 'north' }]
{
  const hw = bryant.w / 2, hd = bryant.d / 2, ft = .18, fh = 2.4 // fence is taller than a jump: it cannot be hopped over
  const westSeg = hd - bryant.gate, northSeg = hw - bryant.gate
  const fence: [number, number, number, number][] = [
    [bryant.x, bryant.z + hd, hw, ft], [bryant.x + hw, bryant.z, ft, hd], // south and east walls are solid
    [bryant.x - hw, bryant.z - bryant.gate - westSeg / 2, ft, westSeg / 2], [bryant.x - hw, bryant.z + bryant.gate + westSeg / 2, ft, westSeg / 2],
    [bryant.x - bryant.gate - northSeg / 2, bryant.z - hd, northSeg / 2, ft], [bryant.x + bryant.gate + northSeg / 2, bryant.z - hd, northSeg / 2, ft],
  ]
  for (const f of fence) { bryantFence.push(f); parkBoxes.push([f[0], f[1], f[2], f[3], 0, fh]) }
  // benches outside the north fence, facing the ice
  for (const dx of [-9, -5.5, 5.5, 9]) { // leave the north gate corridor clear
    const x = bryant.x + dx, z = bryant.z - hd - 1.8
    parkBoxes.push([x, z, 1.1, .35, 0, .9])
    seat('bench', x, z, 0, '브라이언트 파크 벤치') // faces +z, toward the ice
  }
  // market stalls along the east side outside the fence
  for (let i = 0; i < 4; i++) parkBoxes.push([bryant.x + hw + 2.6, bryant.z - 6 + i * 4, 1.1, 1.4, 0, 2.6])
  parkBoxes.push([bryant.x - hw - 3, bryant.z - 6, 1.6, 2, 0, 2.8]) // café booth
}
export const bryantStalls = Array.from({ length: 4 }, (_, i) => ({ x: bryant.x + bryant.w / 2 + 2.6, z: bryant.z - 6 + i * 4 }))
export const bryantCafe = { x: bryant.x - bryant.w / 2 - 3, z: bryant.z - 6 }
export const bryantTrees = Array.from({ length: 16 }, (_, i) => ({ x: bryant.x + (rand(i + 300) - .5) * 29, z: bryant.z + (rand(i + 400) < .5 ? -1 : 1) * (hdTree(i)) }))
  .filter(t => Math.abs(t.x - bryant.x) > 5) // keep the north gate approach clear
function hdTree(i: number) { return bryant.d / 2 + 3 + rand(i + 500) * 1.8 }
for (const t of bryantTrees) parkCircles.push([t.x, t.z, .6, 6])
// Skate Dash: two laps around the rink, in order, then the finish line (= start line).
const lapIn = 3
export const skateStart = { x: bryant.x - bryant.w / 2 + lapIn, z: bryant.z }
export const skateCheckpoints = [
  { x: bryant.x - bryant.w / 2 + lapIn, z: bryant.z - bryant.d / 2 + lapIn }, { x: bryant.x + bryant.w / 2 - lapIn, z: bryant.z - bryant.d / 2 + lapIn },
  { x: bryant.x + bryant.w / 2 - lapIn, z: bryant.z + bryant.d / 2 - lapIn }, { x: bryant.x - bryant.w / 2 + lapIn, z: bryant.z + bryant.d / 2 - lapIn },
]
export const SKATE_LAPS = 2
export const skateCourse = [...Array.from({ length: SKATE_LAPS }, () => skateCheckpoints).flat(), skateStart]
export const SKATE_RADIUS = 3
export const nearSkateStart = (x: number, z: number) => Math.hypot(x - skateStart.x, z - skateStart.z) < 4.5 // skaters glide: be forgiving
