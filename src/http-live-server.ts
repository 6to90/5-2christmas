import { EventEmitter } from 'node:events'

// Same-origin HTTPS polling for networks that support HTTP but not WebSocket.
// World simulation and permissions remain in server.ts.
export class HttpLiveSocket extends EventEmitter {
  readonly mode = 'http'
  readonly id: string
  lastSeen = Date.now()
  lastPoll = 0
  closedCode: number | null = null
  private frame: string | null = null
  private vehicleSnapshot: string | null = null
  private queue: string[] = []
  private queuedBytes = 0

  constructor(id: string) {
    super()
    this.id = id
  }

  get bufferedAmount() { return this.queuedBytes + (this.vehicleSnapshot ? Buffer.byteLength(this.vehicleSnapshot) : 0) }

  send(data: string | Uint8Array) {
    if (this.closedCode !== null) return
    if (typeof data !== 'string') {
      this.frame = Buffer.from(data).toString('base64')
      return
    }
    // Full vehicle snapshots are replaceable, just like binary player poses.
    if (data.startsWith('{"vehicles":')) { this.vehicleSnapshot = data; return }
    const size = Buffer.byteLength(data)
    if (this.queuedBytes + size > 256 * 1024 || this.queue.length >= 128) {
      this.close(1013)
      return
    }
    this.queue.push(data)
    this.queuedBytes += size
  }

  ping() {
    if (this.closedCode === null && Date.now() - this.lastSeen < 12000)
      this.emit('pong')
  }

  terminate() { this.close(1006) }

  close(code = 1000, _reason?: string) {
    if (this.closedCode !== null) return
    this.closedCode = code
    this.frame = null
    this.vehicleSnapshot = null
    this.queue = []
    this.queuedBytes = 0
    this.emit('close', code)
  }

  poll(messages: string[]) {
    this.lastSeen = Date.now()
    for (const message of messages) {
      if (this.closedCode !== null) break
      this.emit('message', Buffer.from(message), false)
    }
    const result = { close: this.closedCode, frame: this.frame, messages: this.vehicleSnapshot ? [...this.queue, this.vehicleSnapshot] : this.queue }
    this.frame = null
    this.vehicleSnapshot = null
    this.queue = []
    this.queuedBytes = 0
    return result
  }
}
