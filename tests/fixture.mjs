import { CAPACITY } from '../src/world.ts'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
export const invites = Array.from({ length: CAPACITY }, () => randomBytes(24).toString('hex'))
export async function launch(port, db = ':memory:', ttl = 600000, extraEnv = {}) {
  const origin = 'http://127.0.0.1:' + port
  const child = spawn(process.execPath, ['server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      GAME_DB: db,
      GAME_ORIGIN: origin,
      GAME_CODES: invites.join(','),
      GAME_ADMIN_CODE: invites[0],
      GAME_UNTIL: new Date(Date.now() + ttl).toISOString(),
      GAME_CLASS_CODE: '',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill()
      await once(child, 'exit')
    }
  }
  try {
    await Promise.race([
      new Promise((resolve, reject) => {
        // Keep stdout drained after startup; breaking an async iterator destroys
        // the pipe and makes subsequent server diagnostics throw EPIPE.
        let startup = ''
        const onData = chunk => {
          startup = (startup + chunk.toString()).slice(-4096)
          if (startup.includes('Village listening')) {
            child.stdout.off('data', onData)
            child.stdout.resume()
            resolve()
          }
        }
        child.stdout.on('data', onData)
        child.once('exit', () => reject(Error('Startup failed')))
      }),
      delay(15000, null, { ref: false }).then(() => {
        throw Error('timeout')
      }),
    ])
    return { origin, stop, child }
  } catch (e) {
    await stop()
    throw e
  }
}

export async function enter(origin, i) {
  const res = await fetch(origin + '/session', {
    method: 'POST',
    headers: { Origin: origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: '친구' + (i + 1), ...(i === 0 ? { code: invites[0] } : {}) }),
  })
  if (res.status !== 201) throw Error('Join failed ' + res.status)
  const { id } = await res.json()
  return { cookie: res.headers.get('set-cookie').split(';')[0], id }
}
