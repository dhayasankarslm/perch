// Adapted from "Segmented Control" by Halaska UI (MIT) on 21st.dev: https://21st.dev/@halaska-studio/components/segmented-control
import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

export function SegmentedControl<T extends string>({ options, value, onChange, label }: {
  options: Record<T, string>
  value: T
  onChange: (value: T) => void
  label: string
}) {
  const ids = Object.keys(options) as T[]
  const box = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState({ left: 0, width: 0 })
  useEffect(() => {
    const place = () => {
      const b = box.current?.querySelector<HTMLElement>("[aria-checked=true]")
      if (b) setThumb({ left: b.offsetLeft, width: b.offsetWidth })
    }
    place()
    const watch = new ResizeObserver(place) // also when the font arrives
    for (const b of box.current!.querySelectorAll("button")) watch.observe(b)
    return () => watch.disconnect()
  }, [value])

  return (
    <div
      ref={box}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
        if (!step) return
        e.preventDefault()
        const next = (ids.indexOf(value) + step + ids.length) % ids.length
        onChange(ids[next])
        box.current!.querySelectorAll("button")[next].focus()
      }}
      className="relative flex rounded-2xl bg-[#e4e4e4]/60 p-[3px]"
    >
      <div
        className="absolute inset-y-[3px] rounded-[13px] bg-white shadow-[0_1px_3px_rgb(0_0_0/0.1)] transition-[left,width] duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
        style={thumb}
      />
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          tabIndex={value === id ? 0 : -1}
          onClick={() => onChange(id)}
          className={cn(
            "relative rounded-[13px] px-3.5 py-2 text-[15px] leading-[1.4] whitespace-nowrap transition-colors",
            value === id ? "font-medium text-foreground" : "text-muted-foreground",
          )}
        >
          {options[id]}
        </button>
      ))}
    </div>
  )
}
