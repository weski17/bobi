// A socket with an outgoing queue. `socket.write` may accept only part of a chunk; the rest must be written when the
// socket drains, or the stream is cut off (security review 2026-12-05, H-6: 64 MB in, 56.6 MB out).
import type { Socket } from "bun"

export class Pipe {
  private queue: Uint8Array[] = []
  private ending = false
  constructor(private readonly socket: Socket<unknown>) {}

  send(chunk: Uint8Array) {
    if (this.queue.length) return void this.queue.push(chunk)
    const written = this.socket.write(chunk)
    if (written < 0) return // closed
    if (written < chunk.byteLength) this.queue.push(chunk.subarray(written))
  }

  drain() {
    while (this.queue.length) {
      const chunk = this.queue[0]!
      const written = this.socket.write(chunk)
      if (written < 0) return void (this.queue.length = 0)
      if (written < chunk.byteLength) {
        this.queue[0] = chunk.subarray(written)
        return
      }
      this.queue.shift()
    }
    if (this.ending) this.socket.end()
  }

  /** Closes after everything queued has been written. */
  end() {
    this.ending = true
    if (!this.queue.length) this.socket.end()
  }
}
