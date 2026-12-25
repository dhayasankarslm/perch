import { MotionConfig } from "motion/react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { connectBridge } from "./lib/bridge"
import "./styles.css"

await connectBridge()
createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
)
