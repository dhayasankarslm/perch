// Adapted from "OTP Input" by ddoemonn on 21st.dev: https://21st.dev/@ddoemonn/components/otp-input
// Digits only, light only. Typing, pasting, arrows, backspace and the shake are the original's.
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

const LENGTH = 6
const EASE = [0.23, 1, 0.32, 1] as const

export function OtpInput({ onChange, status, message, label, disabled }: {
  onChange: (code: string) => void
  status: "idle" | "error" | "success"
  message: string
  label: string
  disabled?: boolean
}) {
  const [chars, setChars] = useState<string[]>(() => Array(LENGTH).fill(""))
  const now = useRef(chars)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const [focused, setFocused] = useState(-1)
  const error = status === "error"

  const commit = (next: string[]) => {
    now.current = next
    setChars(next)
    onChange(next.join(""))
  }
  const set = (i: number, v: string) => commit(now.current.map((c, j) => (j === i ? v : c)))
  const focusAt = (i: number) => {
    const el = boxes.current[Math.max(0, Math.min(LENGTH - 1, i))]
    el?.focus({ preventScroll: true })
    el?.select()
  }
  const fill = (from: number, text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, LENGTH - from)
    if (!digits) return
    commit(now.current.map((c, i) => digits[i - from] ?? c))
    focusAt(from + digits.length)
  }
  // Ready to type at first, and again after each try
  useEffect(() => {
    if (!disabled && status !== "success") focusAt(0)
  }, [disabled])

  return (
    <div>
      <motion.div
        role="group"
        aria-label={label}
        className="flex justify-between"
        initial={false}
        animate={{ x: error ? [0, -5, 4, -3, 0] : 0 }}
        transition={{ duration: 0.32, ease: EASE }}
      >
        {chars.map((char, i) => (
          <div key={i} className={cn("relative h-14 w-11", i === 3 && "ml-2")}>
            <input
              ref={(el) => void (boxes.current[i] = el)}
              value={char}
              disabled={disabled}
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              aria-label={`${label}, digit ${i + 1} of ${LENGTH}`}
              aria-invalid={error || undefined}
              aria-describedby="otp-message"
              onChange={(e) => {
                const before = now.current[i]
                const raw = e.currentTarget.value
                if (!raw) set(i, "")
                else fill(i, raw.length > 1 && before && raw.startsWith(before) ? raw.slice(before.length) : raw)
              }}
              onKeyDown={(e) => {
                const go = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: LENGTH - 1 }[e.key]
                if (go !== undefined) focusAt(go)
                else if (/^\d$/.test(e.key) && !e.ctrlKey) fill(i, e.key) // the same digit again would not count as a change
                else if (e.key === "Delete" || (e.key === "Backspace" && now.current[i])) set(i, "")
                else if (e.key === "Backspace" && i > 0) {
                  set(i - 1, "")
                  focusAt(i - 1)
                } else return
                e.preventDefault()
              }}
              onPaste={(e) => {
                e.preventDefault()
                const text = e.clipboardData.getData("text").replace(/\D/g, "")
                fill(text.length >= LENGTH ? 0 : i, text)
              }}
              onFocus={(e) => {
                e.currentTarget.select()
                const empty = now.current.indexOf("")
                if (empty !== -1 && empty < i) focusAt(empty)
                else setFocused(i)
              }}
              onBlur={(e) => !boxes.current.includes(e.relatedTarget as HTMLInputElement) && setFocused(-1)}
              className={cn(
                "size-full rounded-xl border-2 bg-white text-center text-transparent caret-transparent outline-none transition-colors selection:bg-transparent",
                error ? "border-red-500"
                  : status === "success" ? "border-emerald-500"
                  : focused === i ? "border-focus"
                  : char ? "border-stone-300"
                  : "border-stone-200 bg-stone-100/70",
              )}
            />
            <span aria-hidden className={cn("pointer-events-none absolute inset-0 grid place-items-center", disabled && "opacity-50")}>
              <AnimatePresence initial={false} mode="popLayout">
                {char && (
                  <motion.span
                    key={char}
                    initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -6, filter: "blur(3px)" }}
                    transition={{ duration: 0.22, ease: EASE }}
                    className="col-start-1 row-start-1 text-[24px] font-medium tabular-nums"
                  >
                    {char}
                  </motion.span>
                )}
              </AnimatePresence>
              {focused === i && !char && !disabled && <span className="caret col-start-1 row-start-1 h-6 w-[1.5px] bg-foreground" />}
            </span>
          </div>
        ))}
      </motion.div>
      <p id="otp-message" role="status" className={cn("mt-3 min-h-10 text-[15px] leading-5", error ? "text-red-600" : "text-muted-foreground")}>
        {message}
      </p>
    </div>
  )
}
