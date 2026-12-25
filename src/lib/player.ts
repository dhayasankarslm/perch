// Turns the phone's H.264 stream into pictures on our own canvas.
const CONFIG = 1, KEY = 2, FRAME = 3, SIZE = 4, ENDED = 9

/** Builds the codec name, such as avc1.42c028, from the stream's own settings block. */
export function codecOf(config: Uint8Array): string | null {
  for (let i = 0; i + 6 < config.length; i++) {
    if (config[i] === 0 && config[i + 1] === 0 && config[i + 2] === 1 && (config[i + 3] & 0x1f) === 7) {
      return "avc1." + [4, 5, 6].map((k) => config[i + k].toString(16).padStart(2, "0")).join("")
    }
  }
  return null
}

export class Player {
  private decoder?: VideoDecoder
  private ctx: CanvasRenderingContext2D
  private config = new Uint8Array()
  private needKey = true
  private latest?: VideoFrame
  private raf = 0
  private failures = 0
  private closed = false

  constructor(
    private canvas: HTMLCanvasElement,
    private on: { size(w: number, h: number): void; ended(): void; stuck(): void; broken(why: string): void },
  ) {
    this.ctx = canvas.getContext("2d", { alpha: false })!
  }

  push = (raw: ArrayBuffer) => {
    if (this.closed) return
    const b = new Uint8Array(raw)
    switch (b[0]) {
      case SIZE: {
        const v = new DataView(raw)
        this.on.size(v.getUint32(1), v.getUint32(5))
        break
      }
      case CONFIG:
        this.config = b.slice(9)
        this.restart()
        break
      case KEY:
      case FRAME: {
        const key = b[0] === KEY
        if ((this.needKey && !key) || this.decoder?.state !== "configured") return
        let data = b.subarray(9)
        if (key) {
          const joined = new Uint8Array(this.config.length + data.length)
          joined.set(this.config)
          joined.set(data, this.config.length)
          data = joined
        }
        this.needKey = false
        const timestamp = Number(new DataView(raw).getBigUint64(1))
        this.decoder.decode(new EncodedVideoChunk({ type: key ? "key" : "delta", timestamp, data }))
        break
      }
      case ENDED:
        this.on.ended()
    }
  }

  private restart() {
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close()
    this.needKey = true
    const codec = codecOf(this.config)
    if (!codec) return
    this.decoder = new VideoDecoder({
      output: (f) => {
        this.failures = 0
        this.latest?.close()
        this.latest = f
        this.raf ||= requestAnimationFrame(this.draw)
      },
      error: (e) => {
        if (this.closed) return
        if (++this.failures > 3) return this.on.broken(e.message)
        this.restart()
        this.on.stuck() // asks the phone for a fresh picture
      },
    })
    this.decoder.configure({
      codec,
      optimizeForLatency: true,
      // Some graphics drivers trip over phone video, so later attempts decode without them
      hardwareAcceleration: this.failures > 1 ? "prefer-software" : "no-preference",
    })
  }

  private draw = () => {
    this.raf = 0
    const f = this.latest
    if (!f) return
    this.latest = undefined
    if (this.canvas.width !== f.displayWidth || this.canvas.height !== f.displayHeight) {
      this.canvas.width = f.displayWidth
      this.canvas.height = f.displayHeight
    }
    this.ctx.drawImage(f, 0, 0)
    f.close()
  }

  close() {
    this.closed = true
    cancelAnimationFrame(this.raf)
    this.latest?.close()
    this.latest = undefined
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close()
  }
}
