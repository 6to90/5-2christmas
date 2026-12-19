import { actions, type Pose } from './world.ts'

// Full snapshots. Train distance in cm, then id, state and four signed hundredths per player.
export function encodeFrame(train: number, poses: Pose[]) {
  const bytes = new Uint8Array(2 + poses.length * 10)
  const view = new DataView(bytes.buffer)
  view.setUint16(0, Math.round(train * 100))
  let k = 2
  for (const p of poses) {
    bytes[k++] = p.id
    bytes[k++] = actions.indexOf(p.state)
    view.setInt16(k, Math.round(p.x * 100))
    view.setInt16(k + 2, Math.round(p.y * 100))
    view.setInt16(k + 4, Math.round(p.z * 100))
    view.setInt16(k + 6, Math.round(p.yaw * 100))
    k += 8
  }
  return bytes
}

export function decodeFrame(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const poses: Pose[] = []
  for (let k = 2; k < bytes.length; k += 10)
    poses.push({
      id: bytes[k],
      state: actions[bytes[k + 1]],
      x: view.getInt16(k + 2) / 100,
      y: view.getInt16(k + 4) / 100,
      z: view.getInt16(k + 6) / 100,
      yaw: view.getInt16(k + 8) / 100,
    })
  return { train: view.getUint16(0) / 100, poses }
}
