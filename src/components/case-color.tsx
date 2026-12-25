import { useEffect, useState } from "react"

const CASES = ["butter", "tomato", "sky", "leaf", "night"] as const
export type Case = (typeof CASES)[number]
const FILL: Record<Case, string> = { butter: "#ffc93c", tomato: "#ff7057", sky: "#7cc4ff", leaf: "#93cf7a", night: "#35333b" }

export function useCase() {
  const [color, setColor] = useState<Case>(() => {
    const saved = localStorage.getItem("case") as Case | null
    return saved && CASES.includes(saved) ? saved : "butter"
  })
  useEffect(() => {
    document.documentElement.dataset.case = color
    localStorage.setItem("case", color)
  }, [color])
  const next = CASES[(CASES.indexOf(color) + 1) % CASES.length]
  return { next, change: () => setColor(next) }
}

/** Shows the colour you get next. */
export const CaseDot = ({ color }: { color: Case }) => (
  <span className="block size-[18px] rounded-full border-2 border-current" style={{ background: FILL[color] }} />
)
