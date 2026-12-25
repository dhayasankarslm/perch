import { bridge } from "./bridge"
import type { Sound } from "./sound"

export async function record(canvas: HTMLCanvasElement, sound: Sound) {
  const mp4 = MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.640028,mp4a.40.2")
  const type = mp4 ? "video/mp4;codecs=avc1.640028,mp4a.40.2" : "video/webm;codecs=vp9,opus"
  const tap = sound.tap()
  const stream = canvas.captureStream(60)
  stream.addTrack(tap.track)
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10_000_000 })
  await bridge.recordStart(mp4)
  let writing: Promise<unknown> = Promise.resolve()
  let failed: unknown
  rec.ondataavailable = (e) => {
    if (e.data.size)
      writing = writing
        .then(async () => bridge.recordChunk(await e.data.arrayBuffer()))
        .catch((err) => (failed ??= err))
  }
  rec.start(1000)
  return async () => {
    if (rec.state !== "inactive") {
      const stopped = new Promise((done) => (rec.onstop = done))
      rec.stop()
      await stopped
    }
    await writing
    tap.stop()
    await bridge.recordStop()
    if (failed) throw failed
  }
}
