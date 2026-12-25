// The card you see before the phone is open: pair, wait, allow, or open.
import { Minus } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { useState, type ReactNode } from "react"
import { QRCode } from "@/components/ui/qr-code"
import type { Found } from "@/lib/bridge"
import { Buddy } from "./buddy"
import { CaseDot, type Case } from "./case-color"

const Big = ({ children, ...p }: { children: ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button
    type="button"
    {...p}
    className="h-16 w-full rounded-full bg-on text-2xl font-semibold text-case transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
  >
    {children}
  </button>
)

const Quiet = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="-mx-3 min-h-11 self-start rounded-full px-3 text-left text-base font-medium underline decoration-2 underline-offset-4 hover:bg-on/10"
  >
    {children}
  </button>
)

const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="text-[34px] leading-[1.02] font-semibold tracking-[-0.02em] text-balance">{children}</h1>
)

const Path = ({ steps }: { steps: string[] }) => (
  <p className="text-[17px] leading-snug font-medium">
    {steps.map((s, i) => (
      <span key={s}>
        {i > 0 && <span className="opacity-60"> › </span>}
        <span className="whitespace-nowrap">{s}</span>
      </span>
    ))}
  </p>
)

export function Finder({
  found, opening, problem, pairing, onOpen, onPair, onHide, next, onCase,
}: {
  found: Found | null
  opening: boolean
  problem: string | null
  pairing: boolean
  onOpen: (serial: string, name: string) => void
  onPair: (on: boolean) => void
  onHide: () => void
  next: Case
  onCase: () => void
}) {
  const [lost, setLost] = useState(false)
  const view = found?.state ?? "start"

  return (
    <motion.main
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
      data-tauri-drag-region
      className="case absolute inset-4 flex flex-col rounded-[52px] p-7"
    >
      <header data-tauri-drag-region className="flex items-center gap-1">
        <span data-tauri-drag-region className="mr-auto text-xl font-semibold">Perch</span>
        <button type="button" onClick={onCase} title="Change case colour" aria-label="Change case colour" className="grid size-11 place-items-center rounded-full hover:bg-on/10">
          <CaseDot color={next} />
        </button>
        <button type="button" onClick={onHide} title="Tuck away" aria-label="Tuck away" className="grid size-11 place-items-center rounded-full hover:bg-on/10">
          <Minus className="size-5" strokeWidth={2.5} />
        </button>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={view}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.18 }}
          className="flex min-h-0 flex-1 flex-col"
          aria-live="polite"
        >
          {found === null && (
            <>
              <Buddy mood="asleep" />
              <Title>Looking around…</Title>
            </>
          )}

          {found?.state === "new" && (
            <>
              <div className="mx-auto my-auto rounded-[36px] bg-paper p-5 text-ink">
                <QRCode value={found.qr} className="size-[204px]" />
              </div>
              <div className="flex flex-col gap-3">
                <Title>Scan this with your phone</Title>
                {lost ? (
                  <Path steps={["Settings", "About phone", "tap Build number 7 times"]} />
                ) : (
                  <>
                    <Path steps={["Settings", "Developer options", "Wireless debugging", "Pair with QR code"]} />
                    <p className="text-[15px] leading-snug font-medium">Your phone's normal camera won't work.</p>
                  </>
                )}
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <Quiet onClick={() => setLost(!lost)}>{lost ? "Got it, what's next?" : "No Developer options?"}</Quiet>
                  {pairing && <Quiet onClick={() => onPair(false)}>Back</Quiet>}
                </div>
              </div>
            </>
          )}

          {found?.state === "away" && (
            <div className="min-h-0 flex-1 flex flex-col gap-4">
              <Buddy mood="asleep" />
              <Title>Looking for {found.name}…</Title>
              <p className="text-[17px] leading-snug font-medium">
                Is it on the same Wi-Fi? Check that <b className="font-semibold">Wireless debugging</b> is still on. Android
                likes to switch it off. A cable works too.
              </p>
              <Quiet onClick={() => onPair(true)}>Pair a different phone</Quiet>
            </div>
          )}

          {found?.state === "ask" && (
            <div className="min-h-0 flex-1 flex flex-col gap-4">
              <Buddy mood="ask" />
              <Title>Tap Allow on your phone</Title>
              <p className="text-[17px] leading-snug font-medium">Tick “Always allow” and it won't ask again.</p>
            </div>
          )}

          {found?.state === "here" && (
            <div className="min-h-0 flex-1 flex flex-col gap-6">
              <Buddy mood="awake" />
              <Title>{found.name} is here</Title>
              <Big disabled={opening} onClick={() => onOpen(found.serial, found.name)}>
                {opening ? "Opening…" : "Open"}
              </Big>
            </div>
          )}

          {problem && <p role="alert" className="mt-3 text-[15px] leading-snug font-medium select-text">{problem}</p>}
        </motion.section>
      </AnimatePresence>
    </motion.main>
  )
}
