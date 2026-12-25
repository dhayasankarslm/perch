// Adapted from "Toolbar Dock" by Ruixen UI on 21st.dev: https://21st.dev/@ruixen.ui/components/toolbar-dock
// Changed for Perch: folding is driven from outside, items can be active, labels stay inside the window,
// clicks leave the keyboard with the phone, and the empty parts drag the window.
import { motion } from "motion/react"
import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react"
import { cn } from "@/lib/utils"

export type DockItem = {
  id: string
  label: string
  icon: ReactNode
  shortcut?: string
  badge?: boolean
  active?: boolean
  /** The one item that stays when the dock is folded. */
  toggle?: boolean
  onClick: () => void
}

const SLIDE = { type: "spring", stiffness: 650, damping: 44, mass: 0.7 } as const
const CLIP = { type: "spring", stiffness: 720, damping: 52, mass: 0.7 } as const
const FOLD = { type: "spring", stiffness: 460, damping: 42, mass: 0.9 } as const
const EDGE = 4 // closest a label gets to the side of the window

export function ToolbarDock({ items, collapsed, ref }: { items: DockItem[]; collapsed: boolean; ref?: Ref<HTMLDivElement> }) {
  const labels = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const shown = useRef(false)
  const [label, setLabel] = useState({ x: 0, clip: "inset(0px 100% 0px 0px round 10px)", on: false, jump: true })
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => setWidth(strip.current!.offsetWidth), [items.length])

  const reveal = (index: number, button: HTMLElement) => {
    const rail = labels.current!
    const own = rail.children[index] as HTMLElement
    const home = rail.parentElement!.getBoundingClientRect().left
    const b = button.getBoundingClientRect()
    const left = Math.max(EDGE, Math.min(b.left + b.width / 2 - own.offsetWidth / 2, innerWidth - EDGE - own.offsetWidth))
    const l = (own.offsetLeft / rail.offsetWidth) * 100
    const r = 100 - ((own.offsetLeft + own.offsetWidth) / rail.offsetWidth) * 100
    setLabel({ x: left - home - own.offsetLeft, clip: `inset(0px ${r}% 0px ${l}% round 10px)`, on: true, jump: !shown.current })
    shown.current = true
  }
  const hide = () => {
    shown.current = false
    setLabel((s) => ({ ...s, on: false }))
  }

  const button = (item: DockItem) => (
    <button
      key={item.id}
      type="button"
      aria-label={item.label}
      aria-pressed={item.toggle ? undefined : item.active}
      aria-expanded={item.toggle ? !collapsed : undefined}
      tabIndex={!item.toggle && collapsed ? -1 : undefined}
      onClick={() => {
        hide() // the label may be about to change
        item.onClick()
      }}
      onMouseEnter={(e) => reveal(items.indexOf(item), e.currentTarget)}
      onFocus={(e) => reveal(items.indexOf(item), e.currentTarget)}
      className={cn(
        "relative grid size-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-accent active:bg-border focus-visible:outline-offset-[-2px] [&>svg]:size-5",
        item.active && "bg-destructive text-white hover:bg-destructive active:bg-destructive",
      )}
    >
      {item.icon}
      {item.badge && <span className="absolute top-0.5 right-0.5 size-2 rounded-full border-[1.7px] border-background bg-live" />}
    </button>
  )

  return (
    <div ref={ref} style={{ width: width + 50 }} className="relative flex h-12 shrink-0 justify-end text-foreground">
      <div aria-hidden className="pointer-events-none absolute bottom-full left-0 z-20 mb-3">
        <motion.div
          ref={labels}
          initial={false}
          animate={{ x: label.x, clipPath: label.clip, opacity: label.on ? 1 : 0 }}
          transition={{ opacity: { duration: 0.18 }, x: label.jump ? { duration: 0 } : SLIDE, clipPath: label.jump ? { duration: 0 } : CLIP }}
          className="relative flex w-max rounded-[10px] bg-primary text-primary-foreground"
        >
          {items.map((item) => (
            <div key={item.id} className="flex h-8 items-center gap-2 px-3 text-[14px] leading-tight font-medium whitespace-nowrap">
              {item.label}
              {item.shortcut && <kbd className="font-sans text-[13px] font-normal opacity-70">{item.shortcut}</kbd>}
            </div>
          ))}
        </motion.div>
      </div>
      <div
        data-tauri-drag-region
        onMouseDown={(e) => e.preventDefault()}
        onMouseLeave={hide}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && hide()}
        className="relative z-10 flex h-12 items-center rounded-full border border-border bg-background p-2 shadow-[0_4px_12px_rgb(0_0_0/0.22)]"
      >
        <motion.div
          className="relative h-8 overflow-hidden"
          initial={false}
          animate={{ width: collapsed ? 0 : width, opacity: collapsed ? 0 : 1 }}
          transition={{ width: FOLD, opacity: { duration: 0.18 } }}
        >
          <div ref={strip} className="absolute top-0 right-0 flex h-8 w-max items-center gap-0.5 pr-0.5">
            {items.filter((i) => !i.toggle).map(button)}
          </div>
        </motion.div>
        {items.filter((i) => i.toggle).map(button)}
      </div>
    </div>
  )
}
