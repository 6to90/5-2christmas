'use client'
import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'

const Village = dynamic(() => import('../src/Village'), {
  ssr: false,
  loading: () => <p className="loading">마을로 가는 중…</p>,
})
export default function Page() {
  const [me, setMe] = useState<{ id: number; name: string } | null>(null)
  const [staff, setStaff] = useState(false)
  const [classGate, setClassGate] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  function enter(form?: FormData) {
    fetch(
      '/session',
      form
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.fromEntries(form)),
          }
        : { cache: 'no-store' },
    )
      .then(async (res) => {
        const value = await res.json()
        if (res.ok) {
          if (!form) setClassGate(!!value?.requiresClassCode)
          if (value && Number.isSafeInteger(value.id) && typeof value.name === 'string') setMe(value)
          else setMe(null)
        } else setError(typeof value === 'string' ? value : '입장 요청을 확인해 주세요.')
      })
      .catch(() => setError('서버에 연결할 수 없습니다. 연결을 확인하고 새로고침해 주세요.'))
      .finally(() => setBusy(false))
  }
  useEffect(() => {
    enter()
  }, [])
  if (me) return <Village me={me} />
  return (
    <main className="gate">
      <form
        className="invitation"
        onSubmit={(e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          enter(new FormData(e.currentTarget))
        }}
      >
        <div className="year">✦ NEW YORK · 2026 ✦</div>
        <h1>
          Christmas<span>Multiverse</span>
        </h1>
        <h2>은하수반 연말 이벤트 입장</h2>
        <label>
          닉네임
          <input
            name="name"
            maxLength={20}
            autoComplete="nickname"
            placeholder="친구들에게 보여줄 이름 (최대 20자)"
            required
          />
        </label>
        {classGate && !staff && <label>은하수반 입장 코드
          <input name="classCode" type="text" autoComplete="off" spellCheck={false} maxLength={128} required placeholder="선생님 또는 운영자가 안내한 코드" />
        </label>}
        <details onToggle={e => setStaff(e.currentTarget.open)}>
          <summary>운영자 로그인</summary>
          {staff && <label>운영 코드
            <input name="staff" type="hidden" value="1" />
            <input type="password" name="code" autoComplete="current-password" required maxLength={128} />
          </label>}
        </details>
        {error && <p role="alert">{error}</p>}
        <button className="gold" disabled={busy}>
          {busy ? '입장 확인 중…' : '마을 입장하기　→'}
        </button>
        <small>
          다시 올 때는 같은 브라우저로 접속해 주세요.
        </small>
      </form>
    </main>
  )
}
