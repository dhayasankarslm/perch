// Adapted from "QR Code" in beUI by Saurabh (MIT) on 21st.dev: https://21st.dev/@starc007/components/beui-qr-code
// Kept: the canvas drawing and the "swarm" arrival, where the squares fly in from below.
import { useReducedMotion } from "motion/react"
import QRCodeLib from "qrcode"
import { useEffect, useRef } from "react"

const QUIET = 2 // empty squares around the code
const SPREAD = 600 // ms between the first square leaving and the last
const FLIGHT = 500 // ms each square travels
const JITTER = 70
const QUARTER = Math.PI / 2
const OMEGA = 7
const SETTLE_END = 1 - (1 + OMEGA) * Math.exp(-OMEGA)
const settle = (t: number) => (1 - (1 + OMEGA * t) * Math.exp(-OMEGA * t)) / SETTLE_END
const speedAt = (t: number) => OMEGA * t * Math.exp(1 - OMEGA * t)

type Piece = { eye: boolean; x: number; y: number; side: number; start: number; bend: number; far: number }

function layout(value: string, size: number) {
  const { modules } = QRCodeLib.create(value, { errorCorrectionLevel: "M" })
  const n = modules.size
  const cell = Math.floor(size / (n + QUIET * 2))
  const gap = Math.max(1, Math.round(cell * 0.12))
  const start = Math.round((size - n * cell) / 2)
  const pieces: Piece[] = []
  const add = (eye: boolean, col: number, row: number) => {
    const side = cell * (eye ? 7 : 1) - gap
    const x = start + col * cell
    const y = start + row * cell
    const far = Math.hypot(x + side / 2 - size / 2, y + side / 2 - size) / (size * 1.12)
    const random = Math.random()
    pieces.push({ eye, x, y, side, far, start: far * (SPREAD - JITTER) + random * JITTER, bend: 0.14 + 0.12 * random })
  }
  add(true, 0, 0)
  add(true, n - 7, 0)
  add(true, 0, n - 7)
  const inEye = (r: number, c: number) => (r < 7 && (c < 7 || c >= n - 7)) || (r >= n - 7 && c < 7)
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (modules.get(r, c) && !inEye(r, c)) add(false, c, r)
  return { cell, pieces }
}

/** One piece, centred on where the canvas is now. */
function stamp(c: CanvasRenderingContext2D, eye: boolean, w: number, h: number, cell: number, radius: number) {
  c.beginPath()
  if (!eye) c.roundRect(-w / 2, -h / 2, w, h, radius)
  else {
    for (const [inset, r] of [[0, 2], [1, 1], [2, 0.6]])
      c.roundRect(-w / 2 + inset * cell, -h / 2 + inset * cell, w - 2 * inset * cell, h - 2 * inset * cell, r * cell)
  }
  c.fill("evenodd")
}

function draw(c: CanvasRenderingContext2D, { cell, pieces }: ReturnType<typeof layout>, size: number, clock: number) {
  c.fillStyle = "#fff"
  c.fillRect(0, 0, size, size)
  c.fillStyle = "#0a0a0a"
  const from = { x: size / 2, y: size }
  for (const p of pieces) {
    const t = Math.min(1, (clock - p.start) / FLIGHT)
    if (t <= 0) continue
    const cx = p.x + p.side / 2
    const cy = p.y + p.side / 2
    const radius = p.side * 0.32
    c.save()
    if (t === 1) {
      c.translate(cx, cy)
      stamp(c, p.eye, p.side, p.side, cell, radius)
    } else {
      const k = settle(t)
      const u = 1 - k
      const dx = cx - from.x
      const dy = cy - from.y
      const bend = p.bend * (dx < 0 ? 1 : -1)
      const qx = from.x + dx / 2 + dy * bend
      const qy = from.y + dy / 2 - dx * bend
      const angle = Math.atan2(u * (qy - from.y) + k * (cy - qy), u * (qx - from.x) + k * (cx - qx))
      const rest = Math.round(angle / QUARTER) * QUARTER
      const along = 1 + 1.3 * speedAt(t) * p.far * (p.eye ? 0.2 : 1)
      c.globalAlpha = Math.min(1, t * 6)
      c.translate(u * u * from.x + 2 * u * k * qx + k * k * cx, u * u * from.y + 2 * u * k * qy + k * k * cy)
      c.rotate(rest + (angle - rest) * (1 - k) ** 2)
      if (p.eye) c.scale(along, 1 / along)
      stamp(c, p.eye, p.eye ? p.side : p.side * along, p.eye ? p.side : p.side / along, cell, radius / along)
    }
    c.restore()
  }
}

export function QRCode({ value, size }: { value: string; size: number }) {
  const still = useReducedMotion()
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const c = el.getContext("2d")!
    const sharp = Math.max(1, devicePixelRatio)
    el.width = el.height = Math.round(size * sharp)
    c.scale(sharp, sharp)
    const pieces = layout(value, size)
    const began = performance.now() - (still ? SPREAD + FLIGHT : 0)
    let frame = 0
    const tick = () => {
      const clock = performance.now() - began
      draw(c, pieces, size, clock)
      if (clock < SPREAD + FLIGHT) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [value, size, still])
  return <canvas ref={canvas} role="img" aria-label="Pairing code to scan with your phone" className="rounded-2xl ring-1 ring-border" style={{ width: size, height: size }} />
}
