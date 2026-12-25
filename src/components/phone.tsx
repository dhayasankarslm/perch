// The open phone: its live screen in your case, working side buttons, and the island.
import { Camera, Check, ChevronLeft, Circle, Square, Video, X } from "lucide-react"
import { motion } from "motion/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Island, IslandButton } from "@/components/ui/island"
import { bridge } from "@/lib/bridge"
import { attachInput, forgetInput, Keys, press, send } from "@/lib/input"
import { Player } from "@/lib/player"
import { record } from "@/lib/recorder"
import { Sound } from "@/lib/sound"
import { CaseDot, type Case } from "./case-color"

const EDGE = 16 // room around the case for its shadow and buttons
const TOP = 60 // the island
const RIM = 13 // thickness of the case around the screen

type Note = { text: string; saved?: boolean }

export function Phone({
  serial, name, next, onCase, onReady, onClosed,
}: {
  serial: string
  name: string
  next: Case
  onCase: () => void
  onReady: () => void
  onClosed: (problem?: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const keys = useRef<HTMLTextAreaElement>(null)
  const sound = useRef<Sound>(null)
  const stopRec = useRef<(() => Promise<void>) | null>(null)
  const [video, setVideo] = useState<{ w: number; h: number } | null>(null)
  const [win, setWin] = useState({ w: innerWidth, h: innerHeight })
  const [hover, setHover] = useState(false)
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
      const h = Math.min(s.h * 0.88, 900, ((s.w * 0.7 - 2 * EDGE - 2 * RIM) * video.h) / video.w + TOP + EDGE + 2 * RIM)
      const screenH = h - TOP - EDGE - 2 * RIM
      return bridge.resize(Math.max(300, (screenH * video.w) / video.h + 2 * RIM + 2 * EDGE), h)
    })
  }, [turned, !video])

  useEffect(() => {
    const on = () => setWin({ w: innerWidth, h: innerHeight })
    addEventListener("resize", on)
    return () => removeEventListener("resize", on)
  }, [])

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
  const scale = Math.min((win.w - 2 * EDGE - 2 * RIM) / v.w, (win.h - TOP - EDGE - 2 * RIM) / v.h)
  const sw = Math.max(0, v.w * scale)
  const sh = Math.max(0, v.h * scale)
  const corner = Math.min(38, Math.min(sw, sh) * 0.11)

  const secs = recSince === null ? 0 : Math.max(0, Math.floor((now - recSince) / 1000))
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`
  const view = note ? "note" : hover ? "tools" : recSince !== null ? "rec" : "idle"
  const width = Math.min(win.w - 2 * EDGE, { note: 250, tools: 336, rec: 120, idle: 190 }[view])

  return (
    <div data-tauri-drag-region className="absolute inset-0" style={{ visibility: video ? "visible" : "hidden" }}>
      <div
        className="absolute inset-x-0 top-2 z-10 mx-auto flex w-fit max-w-full justify-center"
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={(e) => e.target.matches(":focus-visible") && setHover(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHover(false)}
      >
        <Island view={view} width={width}>
          {view === "idle" && (
            <button type="button" className="pointer-events-none flex max-w-full items-center gap-2 px-4 text-[15px] font-medium" aria-label={`${name}, show controls`}>
              <span className="size-2 shrink-0 rounded-full bg-live" />
              <span className="truncate">{name}</span>
            </button>
          )}
          {view === "rec" && (
            <span data-tauri-drag-region className="flex items-center gap-2 text-[15px] font-medium tabular-nums">
              <span className="size-2.5 animate-pulse rounded-full bg-rec" /> {clock}
            </span>
          )}
          {view === "note" && (
            <span role="status" className="flex max-w-full items-center gap-2 px-3 text-[15px] font-medium">
              {note!.saved && <Check className="size-4 shrink-0 text-live" strokeWidth={3} />}
              <span className="truncate">{note!.text}</span>
              {note!.saved && (
                <button type="button" onClick={() => void bridge.showSaved()} className="rounded-full bg-white/15 px-3 py-1.5 hover:bg-white/25">
                  Show
                </button>
              )}
            </span>
          )}
          {view === "tools" && (
            <div className="flex w-full px-1">
              <IslandButton label="Back (right-click)" onClick={() => press(Keys.back)}><ChevronLeft strokeWidth={2.5} /></IslandButton>
              <IslandButton label="Home (middle-click)" onClick={() => press(Keys.home)}><Circle strokeWidth={2.5} /></IslandButton>
              <IslandButton label="Recent apps" onClick={() => press(Keys.recents)}><Square strokeWidth={2.5} /></IslandButton>
              <IslandButton label="Screenshot" onClick={shoot}><Camera strokeWidth={2.2} /></IslandButton>
              <IslandButton label={recSince === null ? "Record" : "Stop recording"} onClick={toggleRec} className={recSince === null ? "" : "text-rec hover:text-rec"}>
                {recSince === null ? <Video strokeWidth={2.2} /> : <Square fill="currentColor" />}
              </IslandButton>
              <IslandButton label="Change case colour" onClick={onCase}><CaseDot color={next} /></IslandButton>
              <IslandButton label="Close phone" onClick={() => onClosed()}><X strokeWidth={2.5} /></IslandButton>
            </div>
          )}
        </Island>
      </div>

      <motion.div
        className="absolute left-1/2"
        style={{ top: TOP, width: sw + 2 * RIM, height: sh + 2 * RIM, x: "-50%" }}
        initial={{ opacity: 0, scale: 0.94 }}
        animate={video ? { opacity: 1, scale: 1 } : {}}
        transition={{ type: "spring", bounce: 0.2, duration: 0.55 }}
      >
        <SideButton label="Volume up" top="18%" height="8%" onClick={() => press(Keys.volumeUp)} />
        <SideButton label="Volume down" top="27%" height="8%" onClick={() => press(Keys.volumeDown)} />
        <SideButton label="Power" top="39%" height="6%" onClick={() => press(Keys.power)} />
        <div data-tauri-drag-region className="case relative size-full" style={{ borderRadius: corner + RIM, padding: RIM }}>
          <canvas
            ref={canvas}
            aria-label={`${name}'s screen`}
            className="block size-full touch-none bg-ink"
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
            <div className="absolute grid place-items-center bg-case text-center text-3xl leading-tight font-semibold" style={{ inset: RIM, borderRadius: corner }}>
              Drop it on<br />your phone
            </div>
          )}
          <div className="absolute right-0 bottom-0 size-7 cursor-nwse-resize" onPointerDown={(e) => e.button === 0 && bridge.startResize()} />
        </div>
      </motion.div>
    </div>
  )
}

const SideButton = ({ label, top, height, onClick }: { label: string; top: string; height: string; onClick: () => void }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    onClick={onClick}
    className="absolute -right-4 z-10 w-4"
    style={{ top, height, minHeight: 28 }}
  >
    <span className="side absolute inset-y-0 left-0 block w-1.5 rounded-r-md" />
  </button>
)
