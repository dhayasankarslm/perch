// The morphing shell is adapted from "Morph Island" by sajad on 21st.dev:
// https://21st.dev/@sajad/components/morph-island
import { AnimatePresence, motion } from "motion/react"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

const content = {
  initial: { opacity: 0, filter: "blur(6px)", scale: 0.96 },
  animate: { opacity: 1, filter: "blur(0px)", scale: 1, transition: { duration: 0.25, delay: 0.06 } },
  exit: { opacity: 0, filter: "blur(6px)", scale: 0.96, transition: { duration: 0.12 } },
}

export function Island({ view, width, children }: { view: string; width: number; children: ReactNode }) {
  return (
    <motion.div
      data-tauri-drag-region
      className="island relative h-11 max-w-full overflow-hidden rounded-full bg-ink text-white"
      initial={false}
      animate={{ width }}
      transition={{ type: "spring", bounce: 0.2, duration: 0.45 }}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={view}
          {...content}
          data-tauri-drag-region
          className="absolute inset-0 flex items-center justify-center"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

export function IslandButton({
  label, onClick, children, className,
}: { label: string; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid h-11 min-w-0 flex-1 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white active:bg-white/25 [&_svg]:size-[18px]",
        className,
      )}
    >
      {children}
    </button>
  )
}
