import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'
import { gameDocument } from '../src/archive-document.ts'
import { places, arrival, resolve, height } from '../src/world.ts'
import { launch, enter } from './fixture.mjs'

test('three playable source documents keep correct identity and executable inline script syntax', () => {
  const titles = { combo: '콤보 아레나', drone: '드론 월드', smash: '주술 대난투' }
  for (const [id, title] of Object.entries(titles)) {
    const original = readFileSync(new URL('../archive-games/'+id+'.txt', import.meta.url), 'utf8')
    assert.ok(original.includes('<title>'+title), id)
    assert.ok(!original.includes('/.netlify/scripts/'))
    assert.ok(!/credential\s*:\s*["']/.test(original), 'embedded relay credentials')
    const doc = gameDocument(original, { test: '</script><script>BAD</script>' }, 'instance-id')
    assert.ok(doc.includes('Content-Security-Policy'))
    assert.ok(!doc.includes('</script><script>BAD</script>'))
    const scripts = [...doc.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    for (const [_,attrs,code] of scripts) {
      if (/\bsrc\s*=/.test(attrs) || /type=["'](?:application\/json|module)/.test(attrs) || !code.trim()) continue
      new Script(code, { filename: id+'-inline.js' })
    }
  }
})
test('archive has a walkable map landing and existing place indexes', () => {
  assert.equal(places.length, 22)
  assert.equal(places[18].name, '은하수반 게임 아카이브')
  const p=arrival(18, [])
  assert.deepEqual(resolve(p.x,p.z,height(p.x,p.z)), [p.x,p.z])
  const occupied = []
  for (let i=0; i<26; i++) {
    const spot=arrival(18,occupied)
    assert.deepEqual(resolve(spot.x,spot.z,height(spot.x,spot.z)), [spot.x,spot.z])
    assert.ok(occupied.every(q => Math.hypot(q.x-spot.x,q.z-spot.z) >= .94))
    occupied.push(spot)
  }
})
test('game documents are inert text and require a valid world session', { timeout: 45000 }, async t => {
  const { origin, stop }=await launch(3199)
  t.after(stop)
  assert.equal((await fetch(origin+'/game-archive/combo')).status,403)
  const { cookie }=await enter(origin, 1)
  for (const id of ['combo','drone','smash']) {
    const res=await fetch(origin+'/game-archive/'+id,{headers:{Cookie:cookie}})
    assert.equal(res.status,200)
    assert.match(res.headers.get('content-type'), /^text\/plain/)
    assert.match(res.headers.get('content-security-policy'), /sandbox/)
    assert.match(res.headers.get('cache-control'), /no-store/)
    assert.match(await res.text(), /<title>/i)
  }
  assert.equal((await fetch(origin+'/game-archive/unknown',{headers:{Cookie:cookie}})).status,404)
})
