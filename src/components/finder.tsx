// The card you see before the phone is open: pair, wait, allow, or open.
import { Minus } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { LoadingButton, Spinner } from "@/components/ui/loading-button"
import { QRCode } from "@/components/ui/qr-code"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { bridge, type Found } from "@/lib/bridge"
import { PairCode } from "./pair-code"

const EDGE = 20 // room around the card for its shadow
const HOW = { qr: "Scan a QR code", code: "Type a code" }
const STEPS = {
  qr: ["Open Settings on your phone", "Go to Developer options, then Wireless debugging", "Tap Pair device with QR code and scan. The normal camera app won't work."],
  code: ["Open Settings on your phone", "Go to Developer options, then Wireless debugging", "Tap Pair device with pairing code"],
  lost: ["Open Settings, then About phone", "Tap Build number 7 times", "Go back. Developer options is now in Settings, often under System."],
}

const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="text-[26px] leading-tight font-medium text-balance">{children}</h1>
)
const Text = ({ children }: { children: ReactNode }) => <p className="text-[16px] leading-normal text-muted-foreground">{children}</p>
const Quiet = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="-mx-2.5 h-9 self-start rounded-[10px] px-2.5 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
  >
    {children}
  </button>
)
const Steps = ({ steps }: { steps: string[] }) => (
  <ol className="flex flex-col gap-2.5 text-[15px] leading-snug">
    {steps.map((s, i) => (
      <li key={s} className="flex gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-medium">{i + 1}</span>
        <span className="pt-0.5">{s}</span>
      </li>
    ))}
  </ol>
)

export function Finder({ found, opening, problem, pairing, onOpen, onPair, onPaired }: {
  found: Found | null
  opening: boolean
  problem: string | null
  pairing: boolean
  onOpen: (serial: string, name: string) => void
  onPair: (on: boolean) => void
  onPaired: (found: Found) => void
}) {
  const [how, setHow] = useState<keyof typeof HOW>("qr")
  const [lost, setLost] = useState(false)
  const card = useRef<HTMLElement>(null)
  const isNew = found?.state === "new"

  // The window is exactly as big as the card
  useEffect(() => {
    const el = card.current!
    const watch = new ResizeObserver(() => void bridge.resize(el.offsetWidth + 2 * EDGE, el.offsetHeight + 2 * EDGE))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <motion.main
      ref={card}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", bounce: 0.15, duration: 0.5 }}
      data-tauri-drag-region
      className="absolute left-1/2 -ml-[180px] w-[360px] rounded-[28px] bg-background p-5 pb-6 text-foreground shadow-[0_6px_16px_rgb(0_0_0/0.24)]"
      style={{ top: EDGE }}
    >
      <header data-tauri-drag-region className="flex min-h-11 items-center justify-between">
        {isNew ? (
          <SegmentedControl label="How to pair" options={HOW} value={how} onChange={setHow} />
        ) : (
          <span className="pointer-events-none pl-1 text-[17px] font-medium">Perch</span>
        )}
        <button
          type="button"
          onClick={() => void bridge.hide()}
          title="Hide Perch"
          aria-label="Hide Perch"
          className="grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Minus className="size-5" />
        </button>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={isNew ? how : (found?.state ?? "start")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="flex flex-col gap-3 px-1 pt-4"
          aria-live="polite"
        >
          {found === null && (
            <div className="flex items-center gap-3">
              <Spinner className="size-6" />
              <Title>Looking around…</Title>
            </div>
          )}

          {isNew && (
            <>
              {how === "qr" && (
                <div className="mb-2 self-center">
                  <QRCode value={found.qr} size={248} />
                </div>
              )}
              <Title>{lost ? "Turn on Developer options" : how === "qr" ? "Connect your phone" : "Type the code"}</Title>
              <Steps steps={STEPS[lost ? "lost" : how]} />
              <div className="flex justify-between">
                <Quiet onClick={() => setLost(!lost)}>{lost ? "Done, what's next?" : "No Developer options?"}</Quiet>
                {pairing && <Quiet onClick={() => onPair(false)}>Cancel</Quiet>}
              </div>
              {how === "code" && <PairCode onPaired={onPaired} />}
            </>
          )}

          {found?.state === "away" && (
            <>
              <div className="flex items-center gap-3">
                <Spinner className="size-6 shrink-0" />
                <Title>Looking for {found.name}…</Title>
              </div>
              <Text>
                Put it on the same Wi-Fi and check that Wireless debugging is still on. Android likes to switch it off. A
                cable works too.
              </Text>
              <Quiet onClick={() => onPair(true)}>Pair a different phone</Quiet>
            </>
          )}

          {found?.state === "ask" && (
            <>
              <Title>Tap Allow on your phone</Title>
              <Text>Tick “Always allow” and it won't ask again.</Text>
            </>
          )}

          {found?.state === "here" && (
            <>
              <Title>{found.name} is here</Title>
              <div className="mt-3">
                <LoadingButton
                  status={opening ? "pending" : "idle"}
                  labels={{ idle: "Open", pending: "Opening…" }}
                  onClick={() => onOpen(found.serial, found.name)}
                />
              </div>
            </>
          )}

          {problem && !(isNew && how === "code") && (
            <p role="alert" className="text-[15px] leading-snug text-red-600 select-text">{problem}</p>
          )}
        </motion.section>
      </AnimatePresence>
    </motion.main>
  )
}
