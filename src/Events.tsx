import { useState } from 'react'
import { awards, ornamentColors, ornaments, type Records } from './world'
import type { FestivalView } from './festival'

export const steps = ['타임캡슐', '어워즈', '소원 트리', '결과', '엔딩']
export function Events({
  id,
  data,
  send,
  step,
  go,
  letter,
  voting,
  unlockAt = 0,
  categories = awards.map(name => ({ name, candidates: [] })),
  read,
}: {
  id: number
  data: Records
  send: (m: object) => void
  step: number
  go: (n: number) => void
  letter: number
  voting: FestivalView['voting']
  unlockAt?: number
  categories?: FestivalView['categories']
  read: (n: number) => void
}) {
  const { people, memories, letters, voted, ranks, direct, drafts, unlocked } = data
  const [recipient, select] = useState(0)
  const [sender, open] = useState(0)
  const [edits, edit] = useState<Record<number, { message: string; icon: number; color: number }>>({})
  const author = (n: number) => people.find((p) => p.id === n)?.name
  const inbox = direct.filter(l => l.recipient === id)
  const current = letter ? letters.find(l => l.id === letter) : inbox.find(l => l.id === sender)
  const personal = recipient ? direct.find(l => l.id === id && l.recipient === recipient) : letters.find(l => l.id === id)
  const draft = drafts.find(l => l.recipient === recipient)
  const { icon = 0, color = 0, message = '' } = edits[recipient] ?? draft ?? personal ?? {}
  function update(change: { message?: string; icon?: number; color?: number }) {
    edit({ ...edits, [recipient]: { icon, color, message, ...change } })
  }
  const totals = new Map<string, number>()
  for (const m of memories) totals.set(m.title, (totals.get(m.title) || 0) + 1)
  const ranking = [...totals].sort((a, b) => b[1] - a[1])
  if (current)
    return (
      <article>
        <h2>
          {ornaments[current.icon]} {author(current.id)}의 {current.recipient ? '개인 편지' : '메시지'}
        </h2>
        <p style={{ overflowWrap: 'anywhere' }}>{current.message ?? '아직 봉인된 편지예요. 공개 알림이 오면 열어 보세요.'}</p>
        {current.message && current.id !== id &&
          <button onClick={() => {
            if (confirm('신고하면 담당 관리자가 이 편지의 내용을 확인할 수 있어요. 신고할까요?'))
              send({ type: 'letter', action: 'report', index: current.id, recipient: current.recipient, message: current.message })
          }}>편지 신고</button>}
        <button onClick={() => { open(0); read(0) }}>트리로 돌아가기</button>
      </article>
    )
  return (
    <>
      <nav>
        {steps.map((s, i) => (
          <button key={s} aria-pressed={i === step} onClick={() => go(i)}>
            {s}
          </button>
        ))}
      </nav>
      {step === 0 && (
        <>
          <h2>우리 반 추억 타임캡슐</h2>
          {!memories.some((v) => v.id === id) ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                send({ type: 'memory', ...Object.fromEntries(new FormData(e.currentTarget)) })
              }}
            >
              <label>
                올해 가장 기억에 남는 이벤트는?
                <input name="title" placeholder="이벤트 제목 (최대 30자)" maxLength={30} required />
              </label>
              <label>
                추억 이야기
                <textarea name="story" maxLength={500} required />
              </label>
              <button className="gold">타임캡슐 저장</button>
            </form>
          ) : (
            <p>내 타임캡슐을 저장했어요.</p>
          )}
          <h3>타임캡슐 모음 · {memories.length}</h3>
          {memories.map((v) => (
            <article key={v.id}>
              <strong>{v.title}</strong> · {author(v.id)}
              <p>{v.story}</p>
            </article>
          ))}
        </>
      )}
      {step === 1 && (
        <>
          <h2>2026 은하수반 어워즈</h2>
          <p>{voting === 'open' ? '부문마다 한 번 투표할 수 있어요.' : voting === 'ended' ? '투표를 마쳤어요. 시상식에서 수상자를 발표해요.' : '투표가 열리면 참여할 수 있어요.'}</p>
          {categories.map(({ name: a, candidates }, i) => (
            <form
              key={a}
              onSubmit={(e) => {
                e.preventDefault()
                send({ type: 'vote', index: i, candidate: Number(new FormData(e.currentTarget).get('candidate')) })
              }}
            >
              <label>
                {a}
                {voted.includes(i) ? (
                  ' · 투표 완료'
                ) : voting === 'open' ? (
                  <select required name="candidate" defaultValue="">
                    <option value="" disabled>
                      후보 선택
                    </option>
                    {people.filter(p => !candidates.length || candidates.includes(p.id)).map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : null}
              </label>
              {voting === 'open' && !voted.includes(i) && <button>투표하기</button>}
            </form>
          ))}
        </>
      )}
      {step === 2 && (
        <>
          <h2>우리 반 메시지 오너먼트 트리</h2>
          <p>{unlocked ? '편지가 열렸어요. 트리에서 친구의 장식을 골라 보세요.' : '봉인 중 · 공개 전에는 쓴 사람만 내용을 볼 수 있어요.'}</p>
          {!unlocked && unlockAt > 0 && <p>공개 예정 · {new Date(unlockAt).toLocaleString('ko-KR', {
            timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short',
          })} (한국 시간)</p>}
          {!unlocked && unlockAt < 0 && <p>공개가 연기됐어요. 운영자 안내를 기다려 주세요.</p>}
          <div className="tree">
            <svg viewBox="0 0 300 280" aria-label="메시지 오너먼트 트리">
              <path fill="#996645" d="M138 225h24v52h-24z" />
              <path
                fill="#135e53"
                stroke="#74bd99"
                d="M150 10L82 105h27L52 181h32L21 249Q150 280 279 249L216 181h32L191 105h27Z"
              />
              <path
                fill="none"
                stroke="#ffce74"
                strokeWidth="2"
                d="M86 103Q163 90 178 53M60 179Q195 165 207 130M35 242Q175 246 225 191"
              />
              <text x="135" y="30" fontSize="30" fill="#ffcf66">
                ★
              </text>
            </svg>
            {letters.map((l) => {
              const i = l.id - 1
              const rows = [0, 2, 5, 10, 16, 23, 31, 40]
              const row = rows.findIndex((n) => n > i) - 1,
                count = rows[row + 1] - rows[row]
              return (
                <button
                  key={l.id}
                  aria-label={`${author(l.id)}의 메시지 오너먼트 읽기`}
                  style={{ left: 50 + (i - rows[row] - (count - 1) / 2) * 8.5 + '%', top: 19 + row * 11 + '%',
                    background: ornamentColors[l.color], borderRadius: '50%' }}
                  onClick={() => read(l.id)}
                >
                  {ornaments[l.icon]}
                </button>
              )
            })}
          </div>
          {letters.map((l) => (
            <button key={l.id} onClick={() => read(l.id)}>
              {ornaments[l.icon]} {author(l.id)}
            </button>
          ))}
          <h3>내게 온 개인 편지 · {inbox.length}</h3>
          {!inbox.length && <p>{unlocked ? '아직 도착한 편지가 없어요.' : '공개 시간이 되면 여기에 도착해요.'}</p>}
          {inbox.map(l => <button key={l.id} onClick={() => open(l.id)}>
            {ornaments[l.icon]} {author(l.id)}의 편지 열기
          </button>)}
          <form
            className="ornament-form"
            onSubmit={(e) => {
              e.preventDefault()
              send({ type: 'letter', action: 'seal', index: icon, message, color, recipient })
            }}
          >
            <h3>{recipient ? '개인 편지' : '내 메시지 오너먼트'} {personal ? '수정' : '만들기'}</h3>
            <label>받는 사람
              <select value={recipient} onChange={e => select(Number(e.target.value))}>
                <option value={0}>우리 반 모두 · 공개 트리{drafts.some(d => !d.recipient) ? ' (임시 저장)' : ''}</option>
                {people.filter(p => p.id !== id).map(p =>
                  <option key={p.id} value={p.id}>
                    {p.name} · 개인 편지{drafts.some(d => d.recipient === p.id) ? ' (임시 저장)' :
                      direct.some(d => d.id === id && d.recipient === p.id) ? ' (보냄)' : ''}
                  </option>)}
              </select>
            </label>
            <p>{recipient ? `${author(recipient)}에게만 전달돼요. 신고 시 관리자가 열람할 수 있어요.` :
              '트리에 걸면 친구들이 장식을 볼 수 있어요.'} {unlocked ? '저장하면 바로 전달돼요.' : '편지는 공개 시간까지 봉인돼요.'}</p>
            <div className="ornament-picker" role="group" aria-label="오너먼트 선택">
              {ornaments.map((o, i) => (
                <button
                  key={o}
                  type="button"
                  aria-label={`${o} 오너먼트`}
                  aria-pressed={i === icon}
                  onClick={() => update({ icon: i })}
                >
                  {o}
                </button>
              ))}
            </div>
            <div className="ornament-picker" role="group" aria-label="색상 선택" style={{ marginTop: 10 }}>
              {ornamentColors.map((hex, i) => <button key={hex} type="button" aria-pressed={color === i}
                aria-label={['빨강', '금색', '파랑', '은색', '초록'][i]} onClick={() => update({ color: i })}>
                <span style={{ color: hex }} aria-hidden="true">●</span>
              </button>)}
            </div>
            <label>
              {recipient ? `${author(recipient)}에게 남길 편지` : '우리 반에 남길 메시지'} · {message.length}/500
              <textarea name="message" required maxLength={500} value={message} onChange={e => update({ message: e.target.value })} />
            </label>
            <button type="button" disabled={!message.trim()} onClick={() =>
              send({ type: 'letter', action: 'draft', index: icon, message, color, recipient })}>임시 저장</button>
            <button className="gold" disabled={!message.trim()}>
              {recipient ? (unlocked ? '개인 편지 보내기' : '개인 편지 봉인하기') : '트리에 걸기'}
            </button>
          </form>
        </>
      )}
      {step === 3 && (
        <>
          <h2>우리 반 현황</h2>
          <h3>
            최다 언급 이벤트 ·{' '}
            {ranking
              .filter((v) => v[1] === ranking[0]?.[1])
              .map((v) => v[0])
              .join(', ') || '집계 중'}
          </h3>
          <ol>
            {ranking.map(([title, n]) => (
              <li key={title}>
                {title} · {n}회
              </li>
            ))}
          </ol>
          {categories.map(({ name: a }, i) => (
            <article key={a}>
              <strong>{a}</strong>
              {ranks
                .filter((r) => r.category === i)
                .map((r) => (
                  <p key={r.candidate}>
                    {author(r.candidate)}
                  </p>
                ))}
            </article>
          ))}
          <button onClick={() => go(2)}>트리 편지 {letters.length}개 보기</button>
        </>
      )}
      {step === 4 ? (
        <>
          <h2>Merry Christmas!!!</h2>
          <button onClick={() => go(0)}>추억 아카이브</button>
          <button onClick={() => go(3)}>우리반 현황 보러가기</button>
        </>
      ) : (
        <button className="next" onClick={() => go(step + 1)}>
          다음 · {steps[step + 1]} →
        </button>
      )}
    </>
  )
}
