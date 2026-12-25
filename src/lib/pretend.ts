// Development only: a pretend phone, so the look can be worked on without Rust or a real one.
import type { Bridge, Found, Msg } from "./bridge"

export function pretend(): Bridge {
  const q = new URLSearchParams(location.search)
  const log = ((window as any).perchLog = [] as unknown[])
  const states: Record<string, Found> = {
    new: { state: "new", qr: "WIFI:T:ADB;S:perch-1a2b3c4d;P:0f1e2d3c4b5a;;" },
    away: { state: "away", name: "Pixel 8" },
    ask: { state: "ask" },
    here: { state: "here", serial: "x", name: "Pixel 8" },
  }
  let on: ((b: ArrayBuffer) => void) | null = null
  const note = async (what: string, v?: unknown) => void log.push([what, v])
  return {
    scan: async (pairing) => (pairing ? states.new : (states[q.get("state") ?? "new"] ?? states.new)),
    async pairCode(code) {
      await new Promise((r) => setTimeout(r, 900))
      if (code !== "123456") throw "That code did not work. Close it on your phone, open it again and type the new one."
      q.set("state", "here")
      return states.here
    },
    async open(_s, _n, onVideo) {
      await new Promise((r) => setTimeout(r, 400))
      if (q.has("fail")) throw "The phone did not start sharing in time."
      on = onVideo
      const all = await (await fetch("/pretend.bin")).arrayBuffer()
      const v = new DataView(all)
      void (async () => {
        for (let i = 0; i < all.byteLength && on === onVideo; ) {
          const n = v.getUint32(i)
          const kind = v.getUint8(i + 4)
          onVideo(all.slice(i + 4, i + 4 + n))
          i += 4 + n
          if (kind === 2 || kind === 3) await new Promise((r) => setTimeout(r, 33))
        }
      })()
    },
    close: async () => void (on = null),
    send: (m: Msg) => note("send", m),
    type: (t) => note("type", t),
    paste: () => note("paste"),
    sendFiles: async (p) => p.length,
    saveShot: (b) => note("shot", b.byteLength),
    recordStart: (m) => note("recStart", m),
    recordChunk: (b) => note("recChunk", b.byteLength),
    recordStop: () => note("recStop"),
    showSaved: () => note("showSaved"),
    hide: () => note("hide"),
    resize: (w, h, shift) => note("resize", [w, h, shift]),
    float: (on) => note("float", on),
    screen: async () => ({ w: innerWidth, h: innerHeight }),
    startResize: () => {},
    onVisible: () => () => {},
    onDrop: () => () => {},
  }
}
