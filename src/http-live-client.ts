// Minimal WebSocket-compatible interface backed by authenticated HTTPS requests.
export class HttpLiveClient {
  readyState = 0
  binaryType: BinaryType = 'arraybuffer'
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  private readonly id = crypto.randomUUID()
  private outgoing: string[] = []
  private timer = 0
  private request: AbortController | null = null
  private first = true
  private readonly ticket: string

  constructor(ticket: string) {
    this.ticket = ticket
    this.timer = window.setTimeout(() => void this.poll(), 0)
  }

  send(data: string) {
    if (this.readyState !== 1) return
    // Only consecutive movement updates are coalesced; actions/text retain order.
    try {
      const current = JSON.parse(data)
      const previous = JSON.parse(this.outgoing.at(-1) || 'null')
      if (previous && (current.type === 'input' || current.type === 'drive') && previous.type === current.type) {
        if (current.type === 'input') current.jump = !!(previous.jump || current.jump)
        this.outgoing[this.outgoing.length - 1] = JSON.stringify(current)
        return
      }
    } catch { /* server validates malformed packets */ }
    if (this.outgoing.length >= 32) {
      this.finish(1013)
      return
    }
    this.outgoing.push(data)
  }

  close(code = 1000) { this.finish(code) }

  private finish(code: number) {
    if (this.readyState === 3) return
    this.readyState = 3
    clearTimeout(this.timer)
    this.request?.abort()
    this.outgoing = []
    this.onclose?.(new CloseEvent('close', { code }))
  }

  private async poll() {
    if (this.readyState === 3) return
    const started = performance.now()
    const controller = new AbortController()
    this.request = controller
    const timeout = window.setTimeout(() => controller.abort(), 7000)
    const messages = this.outgoing.splice(0, 32)
    try {
      const response = await fetch('/live/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({ id: this.id, ...(this.first ? { ticket: this.ticket } : {}), messages }),
      })
      if (Number(this.readyState) === 3) return
      const value = await response.json()
      if (Number(this.readyState) === 3) return
      if (typeof value.close === 'number') return this.finish(value.close)
      if (!response.ok) return this.finish(response.status === 403 || response.status === 401 ? 4003 : 1006)
      if (!Array.isArray(value.messages) || !(value.frame === null || typeof value.frame === 'string'))
        return this.finish(1006)
      if (this.first) {
        this.first = false
        this.readyState = 1
        this.onopen?.(new Event('open'))
      }
      for (const entry of value.messages) {
        if (typeof entry === 'string') this.onmessage?.(new MessageEvent('message', { data: entry }))
      }
      if (value.frame) {
        const bytes = Uint8Array.from(atob(value.frame), c => c.charCodeAt(0))
        this.onmessage?.(new MessageEvent('message', { data: bytes.buffer }))
      }
      if (Number(this.readyState) !== 3) {
        const active = this.outgoing.length > 0 || messages.length > 0
        const period = active ? 155 : 215
        // Never stack concurrent requests or add a full fixed delay after a slow response.
        this.timer = window.setTimeout(() => void this.poll(), Math.max(65, period - (performance.now() - started)))
      }
    } catch {
      if (Number(this.readyState) !== 3) this.finish(1006)
    } finally {
      clearTimeout(timeout)
      this.request = null
    }
  }
}
