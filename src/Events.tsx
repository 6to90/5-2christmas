'use client'

import { useState } from 'react'
import { awards, ornamentColors, ornaments, type Records } from './world'
import type { FestivalView } from './festival'
import { countVotes, useClassSubmissions } from './class-submissions'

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
  categories = awards.map((name) => ({ name, candidates: [] })),
  read,
}: {
  id: number
  data: Records
  send: (message: object) => void
  step: number
  go: (step: number) => void
  letter: number
  voting: FestivalView['voting']
  unlockAt?: number
  categories?: FestivalView['categories']
  read: (letterId: number) => void
}) {
  const { people, memories, letters, ranks, direct, drafts, unlocked } = data
  const [recipient, select] = useState(0)
  const [sender, open] = useState(0)
  const [edits, edit] = useState<
    Record<number, { message: string; icon: number; color: number }>
  >({})

  const { submissions, loading, error } = useClassSubmissions(
    step === 0 || step === 1 || step === 2
  )
  const externalAwards = countVotes(submissions)
  const externalCapsules = submissions.filter(
    (submission) =>
      submission.capsuleEvent.trim() || submission.capsuleDetail.trim()
  )
  const externalMessages = submissions.filter(
    (submission) => submission.treeMessage.trim()
  )

  const author = (personId: number) =>
    people.find((person) => person.id === personId)?.name

  const inbox = direct.filter((letterItem) => letterItem.recipient === id)
  const current = letter
    ? letters.find((letterItem) => letterItem.id === letter)
    : inbox.find((letterItem) => letterItem.id === sender)

  const personal = recipient
    ? direct.find(
        (letterItem) => letterItem.id === id && letterItem.recipient === recipient
      )
    : letters.find((letterItem) => letterItem.id === id)

  const draft = drafts.find(
    (letterItem) => letterItem.recipient === recipient
  )

  const {
    icon = 0,
    color = 0,
    message = '',
  } = edits[recipient] ?? draft ?? personal ?? {}

  function update(change: {
    message?: string
    icon?: number
    color?: number
  }) {
    edit({
      ...edits,
      [recipient]: {
        icon,
        color,
        message,
        ...change,
      },
    })
  }

  const totals = new Map<string, number>()

  for (const memory of memories) {
    totals.set(memory.title, (totals.get(memory.title) || 0) + 1)
  }

  const ranking = [...totals].sort((a, b) => b[1] - a[1])

  if (current) {
    return (
      <article>
        <h2>
          {ornaments[current.icon]} {author(current.id)}의{' '}
          {current.recipient ? '개인 편지' : '메시지'}
        </h2>

        <p style={{ overflowWrap: 'anywhere' }}>
          {current.message ??
            '아직 봉인된 편지예요. 공개 알림이 오면 열어 보세요.'}
        </p>

        {current.message && current.id !== id && (
          <button
            onClick={() => {
              if (
                confirm(
                  '신고하면 담당 관리자가 이 편지의 내용을 확인할 수 있어요. 신고할까요?'
                )
              ) {
                send({
                  type: 'letter',
                  action: 'report',
                  index: current.id,
                  recipient: current.recipient,
                  message: current.message,
                })
              }
            }}
          >
            편지 신고
          </button>
        )}

        <button
          onClick={() => {
            open(0)
            read(0)
          }}
        >
          트리로 돌아가기
        </button>
      </article>
    )
  }

  return (
    <>
      <nav>
        {steps.map((stepName, index) => (
          <button
            key={stepName}
            aria-pressed={index === step}
            onClick={() => go(index)}
          >
            {stepName}
          </button>
        ))}
      </nav>

      {step === 0 && (
        <>
          <h2>우리 반 추억 타임캡슐</h2>

          {!memories.some((memory) => memory.id === id) ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                send({
                  type: 'memory',
                  ...Object.fromEntries(new FormData(event.currentTarget)),
                })
              }}
            >
              <label>
                올해 가장 기억에 남는 이벤트는?
                <input
                  name="title"
                  placeholder="이벤트 제목 (최대 30자)"
                  maxLength={30}
                  required
                />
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

          {memories.map((memory) => (
            <article key={memory.id}>
              <strong>{memory.title}</strong> · {author(memory.id)}
              <p>{memory.story}</p>
            </article>
          ))}

          <h3>별도 웹 타임캡슐 · {externalCapsules.length}</h3>
          {loading && <p>별도 웹 입력 내용을 불러오는 중입니다...</p>}
          {error && (
            <p role="status">
              별도 웹의 입력 내용을 불러오지 못했어요.
            </p>
          )}
          {!loading && !error && externalCapsules.length === 0 && (
            <p>아직 별도 웹에 등록된 추억이 없어요.</p>
          )}
          {!loading &&
            !error &&
            externalCapsules.map((submission) => (
              <article key={submission.nickname}>
                <strong>
                  {submission.capsuleEvent || '추억'} · {submission.nickname}
                </strong>
                <p>{submission.capsuleDetail}</p>
              </article>
            ))}
        </>
      )}

      {step === 1 && (
        <>
          <h2>2026 은하수반 어워즈 결과</h2>

          <p>
            이 페이지에서는 투표할 수 없습니다. 별도의 웹에서 저장된 실시간
            결과만 확인할 수 있습니다.
          </p>

          {loading && <p>결과를 불러오는 중입니다...</p>}

          {error && <p role="status">별도 웹의 투표 내용을 불러오지 못했어요. 다른 이벤트와 편지 기능은 정상적으로 사용할 수 있어요.</p>}

          {!loading && !error && (
            <>
              {[
                ['올해의 분위기 메이커상', externalAwards.mood],
                ['은하수반 리액션상', externalAwards.reaction],
                ['숨은 능력자상', externalAwards.hidden],
              ].map(([title, rank]) => (
                <article key={String(title)}>
                  <h3>{String(title)}</h3>

                  {(rank as { name: string; votes: number }[]).length > 0 ? (
                    <ol>
                      {(rank as { name: string; votes: number }[]).map(
                        (entry) => (
                          <li key={entry.name}>
                            {entry.name} — {entry.votes}표
                          </li>
                        )
                      )}
                    </ol>
                  ) : (
                    <p>아직 집계된 투표가 없습니다.</p>
                  )}
                </article>
              ))}
            </>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <h2>우리 반 메시지 오너먼트 트리</h2>

          <p>
            {unlocked
              ? '편지가 열렸어요. 트리에서 친구의 장식을 골라 보세요.'
              : '봉인 중 · 공개 전에는 쓴 사람만 내용을 볼 수 있어요.'}
          </p>

          <h3>별도 웹 메시지 오너먼트 · {externalMessages.length}</h3>
          {loading && <p>별도 웹 입력 내용을 불러오는 중입니다...</p>}
          {error && (
            <p role="status">
              별도 웹의 입력 내용을 불러오지 못했어요.
            </p>
          )}
          {!loading && !error && externalMessages.length === 0 && (
            <p>아직 별도 웹에 등록된 메시지가 없어요.</p>
          )}
          {!loading &&
            !error &&
            externalMessages.map((submission) => (
              <article key={submission.nickname}>
                <strong>
                  {submission.ornament || '⭐'} {submission.nickname}
                </strong>
                <p>{submission.treeMessage}</p>
              </article>
            ))}

          {!unlocked && unlockAt > 0 && (
            <p>
              공개 예정 ·{' '}
              {new Date(unlockAt).toLocaleString('ko-KR', {
                timeZone: 'Asia/Seoul',
                dateStyle: 'medium',
                timeStyle: 'short',
              })}{' '}
              (한국 시간)
            </p>
          )}

          {!unlocked && unlockAt < 0 && (
            <p>공개가 연기됐어요. 운영자 안내를 기다려 주세요.</p>
          )}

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

            {letters.map((letterItem) => {
              const index = letterItem.id - 1
              const rows = [0, 2, 5, 10, 16, 23, 31, 40]

              const row = rows.findIndex((number) => number > index) - 1
              const count = rows[row + 1] - rows[row]

              return (
                <button
                  key={letterItem.id}
                  aria-label={`${author(letterItem.id)}의 메시지 오너먼트 읽기`}
                  style={{
                    left:
                      50 +
                      (index -
                        rows[row] -
                        (count - 1) / 2) *
                        8.5 +
                      '%',
                    top: 19 + row * 11 + '%',
                    background: ornamentColors[letterItem.color],
                    borderRadius: '50%',
                  }}
                  onClick={() => read(letterItem.id)}
                >
                  {ornaments[letterItem.icon]}
                </button>
              )
            })}
          </div>

          {letters.map((letterItem) => (
            <button
              key={letterItem.id}
              onClick={() => read(letterItem.id)}
            >
              {ornaments[letterItem.icon]} {author(letterItem.id)}
            </button>
          ))}

          <h3>내게 온 개인 편지 · {inbox.length}</h3>

          {!inbox.length && (
            <p>
              {unlocked
                ? '아직 도착한 편지가 없어요.'
                : '공개 시간이 되면 여기에 도착해요.'}
            </p>
          )}

          {inbox.map((letterItem) => (
            <button
              key={letterItem.id}
              onClick={() => open(letterItem.id)}
            >
              {ornaments[letterItem.icon]} {author(letterItem.id)}의 편지 열기
            </button>
          ))}

          <form
            className="ornament-form"
            onSubmit={(event) => {
              event.preventDefault()
              send({
                type: 'letter',
                action: 'seal',
                index: icon,
                message,
                color,
                recipient,
              })
            }}
          >
            <h3>
              {recipient ? '개인 편지' : '내 메시지 오너먼트'}{' '}
              {personal ? '수정' : '만들기'}
            </h3>

            <label>
              받는 사람
              <select
                value={recipient}
                onChange={(event) => select(Number(event.target.value))}
              >
                <option value={0}>
                  우리 반 모두 · 공개 트리
                  {drafts.some((letterItem) => !letterItem.recipient)
                    ? ' (임시 저장)'
                    : ''}
                </option>

                {people
                  .filter((person) => person.id !== id)
                  .map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name} · 개인 편지
                      {drafts.some(
                        (letterItem) =>
                          letterItem.recipient === person.id
                      )
                        ? ' (임시 저장)'
                        : direct.some(
                              (letterItem) =>
                                letterItem.id === id &&
                                letterItem.recipient === person.id
                            )
                          ? ' (보냄)'
                          : ''}
                    </option>
                  ))}
              </select>
            </label>

            <p>
              {recipient
                ? `${author(recipient)}에게만 전달돼요. 신고 시 관리자가 열람할 수 있어요.`
                : '트리에 걸면 친구들이 장식을 볼 수 있어요.'}{' '}
              {unlocked
                ? '저장하면 바로 전달돼요.'
                : '편지는 공개 시간까지 봉인돼요.'}
            </p>

            <div
              className="ornament-picker"
              role="group"
              aria-label="오너먼트 선택"
            >
              {ornaments.map((ornament, ornamentIndex) => (
                <button
                  key={ornament}
                  type="button"
                  aria-label={`${ornament} 오너먼트`}
                  aria-pressed={ornamentIndex === icon}
                  onClick={() => update({ icon: ornamentIndex })}
                >
                  {ornament}
                </button>
              ))}
            </div>

            <div
              className="ornament-picker"
              role="group"
              aria-label="색상 선택"
              style={{ marginTop: 10 }}
            >
              {ornamentColors.map((hex, colorIndex) => (
                <button
                  key={hex}
                  type="button"
                  aria-pressed={colorIndex === color}
                  aria-label={
                    ['빨강', '금색', '파랑', '은색', '초록'][colorIndex]
                  }
                  onClick={() => update({ color: colorIndex })}
                >
                  <span style={{ color: hex }} aria-hidden="true">
                    ●
                  </span>
                </button>
              ))}
            </div>

            <label>
              {recipient
                ? `${author(recipient)}에게 남길 편지`
                : '우리 반에 남길 메시지'}{' '}
              · {message.length}/500
              <textarea
                name="message"
                required
                maxLength={500}
                value={message}
                onChange={(event) =>
                  update({ message: event.target.value })
                }
              />
            </label>

            <button
              type="button"
              disabled={!message.trim()}
              onClick={() =>
                send({
                  type: 'letter',
                  action: 'draft',
                  index: icon,
                  message,
                  color,
                  recipient,
                })
              }
            >
              임시 저장
            </button>

            <button className="gold" disabled={!message.trim()}>
              {recipient
                ? unlocked
                  ? '개인 편지 보내기'
                  : '개인 편지 봉인하기'
                : '트리에 걸기'}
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
              .filter((entry) => entry[1] === ranking[0]?.[1])
              .map((entry) => entry[0])
              .join(', ') || '집계 중'}
          </h3>

          <ol>
            {ranking.map(([title, count]) => (
              <li key={title}>
                {title} · {count}회
              </li>
            ))}
          </ol>

          {categories.map(({ name }, categoryIndex) => (
            <article key={name}>
              <strong>{name}</strong>

              {ranks
                .filter((rank) => rank.category === categoryIndex)
                .map((rank) => (
                  <p key={rank.candidate}>{author(rank.candidate)}</p>
                ))}
            </article>
          ))}

          <button onClick={() => go(2)}>
            트리 편지 {letters.length}개 보기
          </button>
        </>
      )}

      {step === 4 ? (
        <>
          <h2>Merry Christmas!!!</h2>
          <button onClick={() => go(0)}>추억 아카리브</button>
          <button onClick={() => go(3)}>
            우리반 현황 보러가기
          </button>
        </>
      ) : (
        <button className="next" onClick={() => go(step + 1)}>
          다음 · {steps[step + 1]} →
        </button>
      )}
    </>
  )
}
