// Plays the phone's sound: 48 kHz stereo, 16-bit.
const RATE = 48000

export class Sound {
  private ctx = new AudioContext({ sampleRate: RATE, latencyHint: "interactive" })
  private out = this.ctx.createGain()
  private next = 0

  constructor() {
    this.out.connect(this.ctx.destination)
    void this.ctx.resume()
  }

  push = (raw: ArrayBuffer) => {
    if (this.ctx.state !== "running") return
    const now = this.ctx.currentTime
    if (this.next - now > 0.35) return // too far behind: skip a little to catch up
    const pcm = new Int16Array(raw, 0, raw.byteLength >> 1)
    const n = pcm.length >> 1
    if (!n) return
    const buf = this.ctx.createBuffer(2, n, RATE)
    const l = buf.getChannelData(0), r = buf.getChannelData(1)
    for (let i = 0; i < n; i++) {
      l[i] = pcm[2 * i] / 32768
      r[i] = pcm[2 * i + 1] / 32768
    }
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.connect(this.out)
    if (this.next < now) this.next = now + 0.06
    src.start(this.next)
    this.next += n / RATE
  }

  /** A copy of the sound, for recordings. */
  tap() {
    const node = this.ctx.createMediaStreamDestination()
    this.out.connect(node)
    return { track: node.stream.getAudioTracks()[0], stop: () => this.out.disconnect(node) }
  }

  close() {
    void this.ctx.close()
  }
}
