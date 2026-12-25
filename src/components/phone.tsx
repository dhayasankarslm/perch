// The open phone: its live screen with the dock under it. Tucked away, only the dock's last button is left.
import { Camera, Check, ChevronLeft, ChevronsDown, Circle, Smartphone, Square, Video, Volume1, Volume2, X } from "lucide-react"
import { motion } from "motion/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { PhoneFrame } from "@/components/ui/phone-frame"
import { ToolbarDock } from "@/components/ui/toolbar-dock"
import { bridge } from "@/lib/bridge"
import { attachInput, forgetInput, Keys, press, send } from "@/lib/input"
import { Player } from "@/lib/player"
import { record } from "@/lib/recorder"
import { Sound } from "@/lib/sound"
import { cn } from "@/lib/utils"

const EDGE = 20 // room around the phone for its shadow and power button
const DOCK = 82 // the dock, with the space above and below it
const RIM = 10 // thickness of the frame around the screen
const MIN_W = 380 // the whole dock fits
const SMALL = { w: 140, h: 120, right: 28 } // the window while tucked away, and where the button sits in it

type Note = { text: string; saved?: boolean }

export function Phone({
  serial, name, onReady, onClosed,
}: {
  serial: string
  name: string
  onReady: () => void
  onClosed: (problem?: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const keys = useRef<HTMLTextAreaElement>(null)
  const sound = useRef<Sound>(null)
  const stopRec = useRef<(() => Promise<void>) | null>(null)
  const [video, setVideo] = useState<{ w: number; h: number } | null>(null)
  const [win, setWin] = useState({ w: innerWidth, h: innerHeight })
  const [tucked, setTucked] = useState(false)
  const dock = useRef<HTMLDivElement>(null)
  /** The size to go back to while tucked, and how far the button sits from its tucked place. */
  const full = useRef<{ w: number; h: number; shift: number } | null>(null)
  const small = useRef(false)
  const folding = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [note, setNote] = useState<Note | null>(null)
  const [dropping, setDropping] = useState(false)
  const [recSince, setRecSince] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const closed = useRef(onClosed)
  closed.current = onClosed
  const ready = useRef(onReady)
  ready.current = onReady

  const say = useCallback((n: Note) => setNote(n), [])
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), note.saved ? 4000 : 3000)
    return () => clearTimeout(t)
  }, [note])

  // One connection for as long as this is on screen
  useEffect(() => {
    let over = false
    const end = (problem?: string) => {
      if (over) return
      over = true
      closed.current(problem)
    }
    const s = (sound.current = new Sound())
    const player = new Player(canvas.current!, {
      size: (w, h) => {
        setVideo({ w, h })
        ready.current()
      },
      ended: () => end("The connection dropped."),
      stuck: () => send({ t: "resetVideo" }),
      broken: (why) => end(`This computer could not show the phone's video. ${why}`),
    })
    const detach = attachInput(canvas.current!, keys.current!)
    bridge.open(serial, name, player.push, s.push).then(
      () => over && void bridge.close(), // closed while it was still opening
      (e) => end(String(e)),
    )
    return () => {
      over = true
      detach()
      forgetInput()
      player.close()
      const finish = stopRec.current?.() ?? Promise.resolve()
      void finish.catch(() => {}).finally(() => {
        s.close()
        void bridge.close()
      })
    }
  }, [serial, name])

  // Shape the window around the phone, and again when it turns sideways
  useEffect(() => void (video && keys.current?.focus({ preventScroll: true })), [!video])
  const turned = video ? video.w > video.h : null
  useEffect(() => {
    if (!video) return
    void bridge.screen().then((s) => {
      const h = Math.min(s.h * 0.92, 940, ((s.w * 0.7 - 2 * EDGE - 2 * RIM) * video.h) / video.w + EDGE + DOCK + 2 * RIM)
      const screenH = h - EDGE - DOCK - 2 * RIM
      const w = Math.max(MIN_W, (screenH * video.w) / video.h + 2 * RIM + 2 * EDGE)
      const f = full.current
      if (f) full.current = { w, h, shift: f.shift + (w - f.w) / 2 } // turned while tucked away
      else return bridge.resize(w, h)
    })
  }, [turned, !video])

  useEffect(() => {
    const on = () => !small.current && setWin({ w: innerWidth, h: innerHeight })
    addEventListener("resize", on)
    return () => removeEventListener("resize", on)
  }, [])

  // The phone shrinks into the dock first, then the window shrinks around the one button left
  const tuck = () => {
    full.current = { w: innerWidth, h: innerHeight, shift: innerWidth - dock.current!.getBoundingClientRect().right - SMALL.right }
    setTucked(true)
    folding.current = setTimeout(() => {
      small.current = true
      void bridge.resize(SMALL.w, SMALL.h, -full.current!.shift)
      void bridge.float(true)
    }, 380)
  }
  const show = useCallback(async () => {
    const f = full.current
    if (!f) return
    full.current = null
    clearTimeout(folding.current)
    if (small.current) {
      small.current = false
      void bridge.float(false)
      await bridge.resize(f.w, f.h, f.shift)
    }
    setTucked(false)
  }, [])
  useEffect(() => void (!tucked && keys.current?.focus({ preventScroll: true })), [tucked])
  useEffect(() => bridge.onVisible((v) => void (v && show())), [show])
  useEffect(
    () => () => {
      clearTimeout(folding.current)
      if (small.current) void bridge.float(false)
    },
    [],
  )

  useEffect(
    () =>
      bridge.onDrop(async ({ over, paths }) => {
        setDropping(over)
        if (!paths?.length) return
        say({ text: "Sending…" })
        try {
          const n = await bridge.sendFiles(paths)
          say({ text: n === 1 ? "In your Downloads" : `${n} files in Downloads` })
        } catch (e) {
          say({ text: String(e) })
        }
      }),
    [say],
  )

  useEffect(() => {
    if (recSince === null) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [recSince])

  const shoot = () =>
    canvas.current!.toBlob(async (b) => {
      try {
        await bridge.saveShot(await b!.arrayBuffer())
        say({ text: "Screenshot saved", saved: true })
      } catch {
        say({ text: "Could not save it" })
      }
    }, "image/png")

  const toggleRec = async () => {
    try {
      if (stopRec.current) {
        const stop = stopRec.current
        stopRec.current = null
        setRecSince(null)
        await stop()
        say({ text: "Recording saved", saved: true })
      } else {
        stopRec.current = await record(canvas.current!, sound.current!)
        setNow(Date.now())
        setRecSince(Date.now())
      }
    } catch {
      say({ text: "Recording failed" })
    }
  }

  const v = video ?? { w: 9, h: 20 }
  const scale = Math.min((win.w - 2 * EDGE - 2 * RIM) / v.w, (win.h - EDGE - DOCK - 2 * RIM) / v.h)
  const sw = Math.max(0, v.w * scale)
  const sh = Math.max(0, v.h * scale)
  const corner = Math.min(38, Math.min(sw, sh) * 0.11)

  const secs = recSince === null ? 0 : Math.max(0, Math.floor((now - recSince) / 1000))
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`
  const recording = recSince !== null

  return (
    <div data-tauri-drag-region className="absolute inset-0" style={{ visibility: video ? "visible" : "hidden" }}>
      <motion.div
        inert={tucked}
        className="absolute left-1/2"
        style={{ top: EDGE, width: sw + 2 * RIM, height: sh + 2 * RIM, x: "-50%", originX: 0.8, originY: 1 }}
        initial={{ opacity: 0, scale: 0.94 }}
        animate={!video ? {} : tucked ? { opacity: 0, scale: 0.2, y: 60 } : { opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 30 }}
      >
        <button
          type="button"
          title="Power"
          aria-label="Power"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => press(Keys.power)}
          className="absolute top-[24%] -right-4 h-[9%] min-h-8 w-4"
        >
          <span className="absolute inset-y-0 left-0 w-1 rounded-r-sm bg-[#3a3d44]" />
        </button>
        <PhoneFrame bezel={RIM} radius={corner}>
          <canvas
            ref={canvas}
            aria-label={`${name}'s screen`}
            className="block size-full touch-none bg-black"
            style={{ borderRadius: corner }}
          />
          <textarea
            ref={keys}
            aria-label="Type on your phone"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="pointer-events-none absolute top-1/2 left-1/2 size-px resize-none opacity-0"
          />
          {dropping && (
            <div className="absolute grid place-items-center bg-background text-center text-[26px] leading-tight font-medium" style={{ inset: RIM, borderRadius: corner }}>
              Drop it on<br />your phone
            </div>
          )}
          <div className="absolute right-0 bottom-0 size-7 cursor-nwse-resize" onPointerDown={(e) => e.button === 0 && bridge.startResize()} />
          <div className="pointer-events-none absolute inset-x-0 top-12 flex justify-center px-6">
            <span
              role="status"
              className={cn(
                "flex h-10 max-w-full items-center gap-2 rounded-full bg-primary px-4 text-[15px] font-medium text-primary-foreground tabular-nums transition-opacity",
                !note && !recording && "opacity-0",
              )}
            >
              {note?.saved && <Check className="size-4 shrink-0" />}
              {!note && recording && <span className="size-2 shrink-0 rounded-full bg-destructive" />}
              <span className="truncate">{note?.text ?? (recording ? `Recording ${clock}` : "")}</span>
              {note?.saved && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void bridge.showSaved()}
                  className="pointer-events-auto -mr-2.5 h-7 rounded-full bg-white/15 px-3 hover:bg-white/25"
                >
                  Show
                </button>
              )}
            </span>
          </div>
        </PhoneFrame>
      </motion.div>

      {/* Centred under the phone. In the small window the row runs out on the left, so the last button stays in view. */}
      <div data-tauri-drag-region className="absolute bottom-5 flex justify-end" style={{ left: SMALL.right, right: SMALL.right }}>
        <div className="mx-auto">
          <ToolbarDock
            ref={dock}
            collapsed={tucked}
            items={[
              { id: "back", label: "Back", shortcut: "Right-click", icon: <ChevronLeft />, onClick: () => press(Keys.back) },
              { id: "home", label: "Home", shortcut: "Middle-click", icon: <Circle />, onClick: () => press(Keys.home) },
              { id: "recents", label: "Recent apps", icon: <Square />, onClick: () => press(Keys.recents) },
              { id: "shot", label: "Screenshot", icon: <Camera />, onClick: shoot },
              { id: "rec", label: recording ? "Stop recording" : "Record", icon: <Video />, active: recording, onClick: toggleRec },
              { id: "down", label: "Volume down", icon: <Volume1 />, onClick: () => press(Keys.volumeDown) },
              { id: "up", label: "Volume up", icon: <Volume2 />, onClick: () => press(Keys.volumeUp) },
              { id: "close", label: "Close phone", icon: <X />, onClick: () => onClosed() },
              tucked
                ? { id: "tuck", label: "Show phone", icon: <Smartphone />, toggle: true, badge: true, active: recording, onClick: () => void show() }
                : { id: "tuck", label: "Tuck away", icon: <ChevronsDown />, toggle: true, onClick: tuck },
            ]}
          />
        </div>
      </div>
    </div>
  )
}
