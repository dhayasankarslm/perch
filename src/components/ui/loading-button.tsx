// Adapted from "Loading Button" by ddoemonn on 21st.dev: https://21st.dev/@ddoemonn/components/loading-button
// The dark look of the original, one size up. Its state comes from outside.
import { motion } from "motion/react"
import { cn } from "@/lib/utils"

export type Status = "idle" | "pending" | "success" | "error"

export const Spinner = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={cn("size-3.5 animate-spin", className)}>
    <circle cx="6" cy="6" r="4.5" strokeOpacity="0.22" />
    <path d="M10.5 6A4.5 4.5 0 0 0 6 1.5" strokeLinecap="round" />
  </svg>
)
const Mark = ({ d }: { d: string }) => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-3.5">
    <path d={d} />
  </svg>
)

export function LoadingButton({ status, labels, disabled, onClick }: {
  status: Status
  labels: { idle: string } & Partial<Record<Status, string>>
  disabled?: boolean
  /** Leave out inside a form: the button then submits it. */
  onClick?: () => void
}) {
  const faces = [
    { key: "idle", tone: "text-stone-100", icon: null },
    { key: "pending", tone: "text-stone-300", icon: status === "pending" && <Spinner /> },
    { key: "success", tone: "text-emerald-400", icon: <Mark d="M2.6 6.3 4.9 8.6 9.4 3.6" /> },
    { key: "error", tone: "text-red-300", icon: <Mark d="M6 2.9v3.5M6 9.05h.01" /> },
  ] as const
  return (
    <motion.button
      type={onClick ? "button" : "submit"}
      disabled={disabled || status === "pending" || status === "success"}
      aria-label={labels[status] ?? labels.idle}
      aria-busy={status === "pending" || undefined}
      whileTap={{ y: 1 }}
      onClick={onClick}
      className={cn(
        "grid h-12 w-full place-items-center rounded-[13px] bg-[#252522] px-4 text-[16px] font-medium shadow-[0_1px_2px_rgb(0_0_0/0.4)] transition-[background-color,opacity] hover:bg-[#33332f]",
        disabled && "opacity-45",
      )}
    >
      {faces.map((f) => (
        <motion.span
          key={f.key}
          aria-hidden
          initial={false}
          animate={f.key === status ? { opacity: 1, y: 0, filter: "blur(0px)" } : { opacity: 0, y: 3, filter: "blur(3px)" }}
          transition={{ type: "spring", stiffness: 260, damping: 34, mass: 0.8 }}
          className={cn("col-start-1 row-start-1 flex items-center gap-2 whitespace-nowrap", f.tone)}
        >
          {f.icon}
          {labels[f.key] ?? labels.idle}
        </motion.span>
      ))}
    </motion.button>
  )
}
