// Pairing by typing the six digits the phone shows, for when scanning is not an option.
import { useState } from "react"
import { LoadingButton, type Status } from "@/components/ui/loading-button"
import { OtpInput } from "@/components/ui/otp-input"
import { bridge, type Found } from "@/lib/bridge"

export function PairCode({ onPaired }: { onPaired: (found: Found) => void }) {
  const [code, setCode] = useState("")
  const [status, setStatus] = useState<Status>("idle")
  const [problem, setProblem] = useState("")

  const pair = async () => {
    setStatus("pending")
    try {
      const found = await bridge.pairCode(code)
      setStatus("success")
      setTimeout(() => onPaired(found), 600) // long enough to read "Paired"
    } catch (e) {
      setProblem(String(e))
      setStatus("error")
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (code.length === 6 && status !== "pending") void pair()
      }}
    >
      <OtpInput
        label="Pairing code"
        status={status === "pending" ? "idle" : status}
        message={status === "error" ? problem : "Your phone shows six digits."}
        disabled={status === "pending"}
        onChange={(v) => {
          setCode(v)
          setStatus("idle")
        }}
      />
      <div className="mt-3">
        <LoadingButton status={status} disabled={code.length < 6} labels={{ idle: "Pair", pending: "Pairing…", success: "Paired", error: "Try again" }} />
      </div>
    </form>
  )
}
