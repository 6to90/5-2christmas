'use client'

import { B, Sign } from './Landmarks'
import { height } from './world'
import { developerBoard } from './developer-letter'

const b = developerBoard
const sign = {
  x: b.x, z: b.z, yaw: b.yaw, text: '개발자의 편지',
  sub: '은하수반 · MERRY CHRISTMAS · E', color: '#b43640',
  w: b.width, h: b.height,
}

/** Festive freestanding board, oriented toward the Midtown plaza arrival. */
export function DeveloperBoard() {
  return <>
    <Sign s={sign} post both />
    <group position={[b.x, height(b.x, b.z), b.z]} rotation-y={b.yaw}>
      <B p={[0, 1.1+b.height+.08, 0]} s={[b.width+.28,.18,b.depth]} c="#cbae68" m={.15} />
      <B p={[0, 1.1-.06, 0]} s={[b.width+.28,.15,b.depth]} c="#cbae68" m={.15} />
      {[-1,1].map(k => <group key={k} position-x={k*(b.width/2-.28)}>
        <B p={[0,.12,0]} s={[.48,.24,.44]} c="#403126" />
        <B p={[0,1.1+b.height+.21,0]} s={[.27,.25,.27]} c="#b12e3b" />
        <B p={[0,1.1+b.height+.39,0]} s={[.12,.14,.12]} c="#ffe6a2" e="#ffca65" ei={.8} />
      </group>)}
    </group>
  </>
}
