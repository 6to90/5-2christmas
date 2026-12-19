'use client'
import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'

const Village = dynamic(() => import('../src/Village'), {
  ssr: false,
  loading: () => <p className="loading">마을로 가는 중…</p>,
})
export default function Page() {
  const [me, setMe] = useState<{ id: number; name: string } | null>(null)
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
        if (res.ok) setMe(value)
        else setError(value)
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
        <label>
          초대 코드
          <input
            name="code"
            type="password"
            maxLength={100}
            autoComplete="off"
            placeholder="개인 초대 코드 입력"
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="gold" disabled={busy}>
          {busy ? '입장 확인 중…' : '마을 입장하기　→'}
        </button>
        <small>
          초대 코드는 한 번만 사용할 수 있어요.
          <br />
          다시 올 때는 같은 브라우저로 접속해 주세요.
        </small>
      </form>
    </main>
  )
}
