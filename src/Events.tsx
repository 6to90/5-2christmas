import { useState } from 'react'
import { awards, ornaments, type Records } from './world'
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
  read,
}: {
  id: number
  data: Records
  send: (m: object) => void
  step: number
  go: (n: number) => void
  letter: number
  voting: FestivalView['voting']
  read: (n: number) => void
}) {
  const { people, memories, letters, voted, ranks } = data
  const [chosen, choose] = useState<number>()
  const author = (n: number) => people.find((p) => p.id === n)?.name
  const current = letters.find((l) => l.id === letter)
  const personal = letters.find(l => l.id === id)
  const icon = chosen ?? personal?.icon ?? 0
  const totals = new Map<string, number>()
  for (const m of memories) totals.set(m.title, (totals.get(m.title) || 0) + 1)
  const ranking = [...totals].sort((a, b) => b[1] - a[1])
  if (current)
    return (
      <article>
        <h2>
          {ornaments[current.icon]} {author(current.id)}의 메시지
        </h2>
        <p>{current.message}</p>
        <button onClick={() => read(0)}>트리로 돌아가기</button>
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
          {awards.map((a, i) => (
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
                    {people.map((p) => (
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
            {letters.map((l, i) => {
              const rows = [0, 2, 5, 10, 16, 23, 31, 40]
              const row = rows.findIndex((n) => n > i) - 1,
                count = rows[row + 1] - rows[row]
              return (
                <button
                  key={l.id}
                  aria-label={`${author(l.id)}의 메시지 오너먼트 읽기`}
                  style={{ left: 50 + (i - rows[row] - (count - 1) / 2) * 8.5 + '%', top: 19 + row * 11 + '%' }}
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
          <form
            className="ornament-form"
            onSubmit={(e) => {
              e.preventDefault()
              send({ type: 'letter', index: icon, message: new FormData(e.currentTarget).get('message') })
            }}
          >
            <h3>{personal ? '내 메시지 오너먼트 수정' : '메시지 오너먼트 만들기'}</h3>
            <p>오너먼트를 고르고 우리 반 친구들에게 남길 메시지를 적어 주세요.</p>
            <div className="ornament-picker" role="group" aria-label="오너먼트 선택">
              {ornaments.map((o, i) => (
                <button
                  key={o}
                  type="button"
                  aria-label={`${o} 오너먼트`}
                  aria-pressed={i === icon}
                  onClick={() => choose(i)}
                >
                  {o}
                </button>
              ))}
            </div>
            <label>
              우리 반에 남길 메시지
              <textarea key={personal?.message ?? ''} name="message" required maxLength={500} defaultValue={personal?.message} />
            </label>
            <button className="gold">{personal ? '메시지 오너먼트 수정' : '트리에 메시지 걸기'}</button>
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
          {awards.map((a, i) => (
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
