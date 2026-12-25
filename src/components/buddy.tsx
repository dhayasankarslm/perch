// The little phone that waits with you. Asleep when it is away, pointing at Allow, happy when it is here.
import { motion } from "motion/react"

export type Mood = "asleep" | "ask" | "awake"

const Eyes = ({ mood }: { mood: Mood }) =>
  mood === "asleep" ? (
    <path d="M62 96q9 9 18 0M100 96q9 9 18 0" fill="none" stroke="var(--case)" strokeWidth={6} strokeLinecap="round" />
  ) : (
    <motion.g
      fill="var(--case)"
      style={{ transformBox: "fill-box", transformOrigin: "center" }}
      animate={{ scaleY: [1, 1, 0.1, 1, 1] }}
      transition={{ duration: 3.6, times: [0, 0.46, 0.5, 0.54, 1], repeat: Infinity }}
    >
      <rect x={64} y={82} width={14} height={24} rx={7} />
      <rect x={102} y={82} width={14} height={24} rx={7} />
    </motion.g>
  )

export function Buddy({ mood }: { mood: Mood }) {
  return (
    <div className="grid min-h-0 flex-1 place-items-center py-4" aria-hidden>
      <motion.svg
        viewBox="0 0 180 262"
        className="h-full max-h-[270px] overflow-visible"
        initial={{ rotate: mood === "asleep" ? -8 : 0 }}
        animate={mood === "asleep" ? { rotate: -8, y: [0, 4, 0] } : { rotate: [0, -3, 3, 0], y: [0, -5, 0] }}
        transition={{ duration: mood === "asleep" ? 4 : 2.4, repeat: Infinity, ease: "easeInOut" }}
      >
        <rect x={14} y={4} width={152} height={254} rx={40} fill="var(--on)" />
        <rect x={164} y={70} width={8} height={34} rx={4} fill="var(--on)" />
        <Eyes mood={mood} />
        {mood === "asleep" && <path d="M82 128h16" stroke="var(--case)" strokeWidth={6} strokeLinecap="round" />}
        {mood === "awake" && <path d="M72 124q18 20 36 0" fill="none" stroke="var(--case)" strokeWidth={6} strokeLinecap="round" />}
        {mood === "ask" && (
          <>
            <circle cx={90} cy={130} r={7} fill="var(--case)" />
            <motion.g
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
              animate={{ scale: [1, 1.08, 1] }}
              transition={{ duration: 1.2, repeat: Infinity }}
            >
              <rect x={42} y={188} width={96} height={42} rx={21} fill="var(--case)" />
              <text x={90} y={216} textAnchor="middle" fontSize={22} fontWeight={600} fill="var(--on)">Allow</text>
            </motion.g>
          </>
        )}
      </motion.svg>
    </div>
  )
}
