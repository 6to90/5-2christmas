'use client'
import { useEffect, useState } from 'react'

export type SkateRun = { ms: number; next: number; total: number; at: number } | null
// Skate Dash timer: the server sends elapsed time at start and at every checkpoint; the client only interpolates between them.
export function SkateHud({ run, cancel }: { run: SkateRun; cancel: () => void }) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!run) return
    const id = setInterval(() => tick(n => n + 1), 100)
    return () => clearInterval(id)
  }, [run])
  if (!run) return null
  const ms = run.ms + (performance.now() - run.at)
  return <div className="skate-run" role="status">🏁 {(ms / 1000).toFixed(1)}초 · 체크포인트 {run.next}/{run.total}
    <button onClick={cancel}>취소</button></div>
}
