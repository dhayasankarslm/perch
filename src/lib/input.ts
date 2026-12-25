// Mouse, touch and keyboard, sent to the phone in order.
import { bridge, type Msg } from "./bridge"

export const Keys = { home: 3, back: 4, volumeUp: 24, volumeDown: 25, power: 26, recents: 187 }

const SPECIAL: Record<string, number> = {
  Enter: 66, Backspace: 67, Delete: 112, Tab: 61, Escape: 4, ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21,
  ArrowRight: 22, Home: 122, End: 123, PageUp: 92, PageDown: 93,
}
const SHIFT = 0x41, CTRL = 0x3000

type Job = Msg | { t: "type"; text: string } | { t: "paste" }
let jobs: Job[] = []
let busy = false

async function run() {
  if (busy) return
  busy = true
  for (let j; (j = jobs.shift()); ) {
    try {
      if (j.t === "type") await bridge.type(j.text)
      else if (j.t === "paste") await bridge.paste()
      else await bridge.send(j)
    } catch {
      // the phone went away; the video stream reports that
    }
  }
  busy = false
}

export function send(j: Job) {
  const last = jobs[jobs.length - 1]
  // Only the newest position matters while a finger is moving
  if (j.t === "touch" && j.action === 2 && last?.t === "touch" && last.action === 2 && last.finger === j.finger)
    jobs[jobs.length - 1] = j
  else jobs.push(j)
  void run()
}

export function press(code: number, meta = 0) {
  send({ t: "key", action: 0, code, meta })
  send({ t: "key", action: 1, code, meta })
}

export function forgetInput() {
  jobs = []
}

/** Returns a function that removes every listener again. */
export function attachInput(canvas: HTMLCanvasElement, keys: HTMLTextAreaElement) {
  const stop = new AbortController()
  const opt = { signal: stop.signal }
  const down = new Set<number>()

  const at = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect()
    const fit = (v: number, max: number) => Math.round(Math.min(Math.max(v, 0), max - 1))
    return {
      x: fit(((e.clientX - r.left) / r.width) * canvas.width, canvas.width),
      y: fit(((e.clientY - r.top) / r.height) * canvas.height, canvas.height),
      w: canvas.width,
      h: canvas.height,
    }
  }
  const touch = (e: PointerEvent, action: 0 | 1 | 2) =>
    send({
      t: "touch", action, ...at(e), pressure: action === 1 ? 0 : 1,
      finger: e.pointerType === "touch" ? e.pointerId >>> 0 : undefined,
    })

  canvas.addEventListener("pointerdown", (e) => {
    keys.focus({ preventScroll: true })
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    if (e.button === 2) send({ t: "backOrWake", action: 0 })
    else if (e.button === 1) press(Keys.home)
    else if (e.button === 0) {
      down.add(e.pointerId)
      touch(e, 0)
    }
  }, opt)
  canvas.addEventListener("pointermove", (e) => {
    if (down.has(e.pointerId)) touch(e, 2)
  }, opt)
  canvas.addEventListener("pointerup", (e) => {
    if (e.button === 2) send({ t: "backOrWake", action: 1 })
    else if (down.delete(e.pointerId)) touch(e, 1)
  }, opt)
  canvas.addEventListener("pointercancel", (e) => {
    if (down.delete(e.pointerId)) touch(e, 1)
  }, opt)
  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), opt)
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault()
    const unit = e.deltaMode === 0 ? 100 : 3
    send({ t: "scroll", ...at(e), dx: e.deltaX / unit, dy: -e.deltaY / unit })
  }, { ...opt, passive: false })

  keys.addEventListener("keydown", (e) => {
    if (e.isComposing) return
    const k = e.key.toLowerCase()
    if (e.ctrlKey && !e.altKey) {
      e.preventDefault()
      if (k === "v") send({ t: "paste" })
      else if (k === "c" || k === "x") send({ t: "copy", cut: k === "x" })
      else if (/^[a-z]$/.test(k)) press(29 + k.charCodeAt(0) - 97, CTRL)
      return
    }
    const code = SPECIAL[e.key]
    if (code === undefined) return
    e.preventDefault()
    send({ t: "key", action: 0, code, repeat: e.repeat ? 1 : 0, meta: e.shiftKey ? SHIFT : 0 })
  }, opt)
  keys.addEventListener("keyup", (e) => {
    const code = SPECIAL[e.key]
    if (code !== undefined && !e.ctrlKey) send({ t: "key", action: 1, code, meta: e.shiftKey ? SHIFT : 0 })
  }, opt)
  // Normal typing goes through a hidden field, so accents and emoji work like anywhere else
  const flush = () => {
    if (keys.value) send({ t: "type", text: keys.value })
    keys.value = ""
  }
  keys.addEventListener("input", (e) => {
    if (!(e as InputEvent).isComposing) flush()
  }, opt)
  keys.addEventListener("compositionend", flush, opt)
  keys.focus({ preventScroll: true })

  return () => stop.abort()
}
