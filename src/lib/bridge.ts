// Everything the window asks the Rust side to do.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"
import { getCurrentWebview } from "@tauri-apps/api/webview"
import { currentMonitor, getCurrentWindow, PhysicalPosition, PhysicalSize } from "@tauri-apps/api/window"

export type Found =
  | { state: "new"; qr: string }
  | { state: "away"; name: string }
  | { state: "ask" }
  | { state: "here"; serial: string; name: string }

export type Msg =
  | { t: "key"; action: 0 | 1; code: number; repeat?: number; meta?: number }
  | { t: "touch"; action: 0 | 1 | 2; finger?: number; x: number; y: number; w: number; h: number; pressure: number }
  | { t: "scroll"; x: number; y: number; w: number; h: number; dx: number; dy: number }
  | { t: "backOrWake"; action: 0 | 1 }
  | { t: "copy"; cut: boolean }
  | { t: "resetVideo" }

export interface Bridge {
  scan(pairing: boolean): Promise<Found>
  /** Pairs with the six digits the phone shows. Rejects with a message for the person. */
  pairCode(code: string): Promise<Found>
  open(serial: string, name: string, onVideo: (b: ArrayBuffer) => void, onAudio: (b: ArrayBuffer) => void): Promise<void>
  close(): Promise<void>
  send(msg: Msg): Promise<void>
  type(text: string): Promise<void>
  paste(): Promise<void>
  sendFiles(paths: string[]): Promise<number>
  saveShot(png: ArrayBuffer): Promise<void>
  recordStart(mp4: boolean): Promise<void>
  recordChunk(data: ArrayBuffer): Promise<void>
  recordStop(): Promise<void>
  showSaved(): Promise<void>
  hide(): Promise<void>
  /**
   * Keeps the top centre in place. With `shift`, keeps the bottom instead and moves the right side by that much.
   * Never leaves the screen.
   */
  resize(w: number, h: number, shift?: number): Promise<void>
  /** Stay above other windows. */
  float(on: boolean): Promise<void>
  /** Usable screen area, in CSS pixels. */
  screen(): Promise<{ w: number; h: number }>
  startResize(): void
  onVisible(fn: (visible: boolean) => void): () => void
  onDrop(fn: (e: { over: boolean; paths?: string[] }) => void): () => void
}

const later = (p: Promise<() => void>) => () => void p.then((off) => off())

function real(): Bridge {
  const win = getCurrentWindow()
  let resizing: Promise<unknown> = Promise.resolve()
  return {
    scan: (pairing) => invoke("scan", { pairing }),
    pairCode: (code) => invoke("pair_code", { code }),
    open: (serial, name, onVideo, onAudio) =>
      invoke("open_phone", { serial, name, video: new Channel<ArrayBuffer>(onVideo), audio: new Channel<ArrayBuffer>(onAudio) }),
    close: () => invoke("close_phone"),
    send: (msg) => invoke("send", { msg }),
    type: (text) => invoke("type_text", { text }),
    paste: () => invoke("paste"),
    sendFiles: (paths) => invoke("send_files", { paths }),
    saveShot: (png) => invoke("save_shot", png),
    recordStart: (mp4) => invoke("record_start", { mp4 }),
    recordChunk: (data) => invoke("record_chunk", data),
    recordStop: () => invoke("record_stop"),
    showSaved: () => invoke("show_saved"),
    hide: () => win.close(), // the Rust side turns this into "tuck into the tray"
    resize(w, h, shift) {
      const place = async () => {
        const [m, at, now] = await Promise.all([currentMonitor(), win.outerPosition(), win.outerSize()])
        const f = m?.scaleFactor ?? devicePixelRatio
        const nw = Math.round(w * f)
        const nh = Math.round(h * f)
        let x = shift === undefined ? at.x + (now.width - nw) / 2 : at.x + now.width + shift * f - nw
        let y = shift === undefined ? at.y : at.y + now.height - nh
        if (m) {
          const { position: p, size: s } = m.workArea
          x = Math.max(p.x, Math.min(x, p.x + s.width - nw))
          y = Math.max(p.y, Math.min(y, p.y + s.height - nh))
        }
        await Promise.all([
          win.setPosition(new PhysicalPosition(Math.round(x), Math.round(y))),
          win.setSize(new PhysicalSize(nw, nh)),
        ])
      }
      const done = resizing.then(place) // one at a time, each starts from where the last one ended
      resizing = done.catch(() => {})
      return done
    },
    float: (on) => win.setAlwaysOnTop(on),
    async screen() {
      const m = await currentMonitor()
      if (!m) return { w: screen.availWidth, h: screen.availHeight }
      const s = m.workArea.size.toLogical(m.scaleFactor)
      return { w: s.width, h: s.height }
    },
    startResize: () => void win.startResizeDragging("SouthEast"),
    onVisible(fn) {
      const a = later(win.listen("shown", () => fn(true)))
      const b = later(win.listen("hidden", () => fn(false)))
      return () => (a(), b())
    },
    onDrop: (fn) =>
      later(
        getCurrentWebview().onDragDropEvent(({ payload: p }) => {
          if (p.type === "drop") fn({ over: false, paths: p.paths })
          else if (p.type === "leave") fn({ over: false })
          else fn({ over: true })
        }),
      ),
  }
}

export let bridge: Bridge

export async function connectBridge() {
  // In a plain browser during development there is no Rust side, so use a pretend phone.
  bridge = import.meta.env.DEV && !isTauri() ? (await import("./pretend")).pretend() : real()
}
