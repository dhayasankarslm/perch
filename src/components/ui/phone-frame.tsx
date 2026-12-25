// Adapted from "Iphone Mockup" by lovesickfromthe6ix on 21st.dev: https://21st.dev/@lovesickfromthe6ix/components/iphone-mockup
// Kept: the body's gradient, rounding and shadow. Sized from outside, so it fits any phone's screen.
import type { ReactNode } from "react"

export const PhoneFrame = ({ bezel, radius, children }: { bezel: number; radius: number; children: ReactNode }) => (
  <div
    data-tauri-drag-region
    className="relative size-full"
    style={{
      padding: bezel,
      borderRadius: radius + bezel,
      background: "linear-gradient(135deg, #1e2025 0%, #1c1e22 40%, #18191d 100%)",
      boxShadow: "0 8px 18px rgb(0 0 0 / 0.3), 0 2px 5px rgb(0 0 0 / 0.2)",
    }}
  >
    {children}
  </div>
)
