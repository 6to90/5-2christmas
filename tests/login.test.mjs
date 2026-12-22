import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, invites } from './fixture.mjs'

test('login: admin code works with any nickname, duplicate names and a full roster give distinct messages', { timeout: 90000 }, async t => {
  const { origin, stop } = await launch(3168)
  t.after(stop)
  const post = body => fetch(origin + '/session', { method: 'POST', headers: { Origin: origin, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  // First admin login creates the staff account.
  const first = await post({ name: '선생님', code: invites[0], staff: 1 })
  assert.equal(first.status, 201)
  const id = (await first.json()).id
  // Logging in again with a DIFFERENT nickname must still reach the same admin account (previously: "이미 사용 중인 이름이거나 정원이 찼습니다.").
  const again = await post({ name: '다른닉네임', code: invites[0], staff: 1 })
  assert.equal(again.status, 201, await again.clone().text())
  assert.equal((await again.json()).id, id)
  // A wrong admin code is still refused.
  assert.equal((await post({ name: '가짜관리자', code: 'wrong', staff: 1 })).status, 403)
  // Duplicate name (case-insensitive) says so.
  assert.equal((await post({ name: 'Mina' })).status, 201)
  const dup = await post({ name: 'mina' })
  assert.equal(dup.status, 409)
  assert.match(await dup.text(), /이미 사용 중인 이름/)
  // Fill the roster: the next newcomer is told the roster is full, not that the name is taken.
  const fill = async n => { for (let i = 0; i < n; i++) { const r = await post({ name: 'P' + i + 'x' + Math.random().toString(36).slice(2, 6) }); if (r.status !== 201) return r } }
  let blocked
  for (let i = 0; i < 45 && !blocked; i++) { const r = await post({ name: 'fill' + i }); if (r.status === 409) blocked = r; if (r.status === 429) { await new Promise(res => setTimeout(res, 1000)); i-- } }
  assert.ok(blocked, 'roster eventually fills')
  assert.match(await blocked.text(), /정원/)
  void fill
})
