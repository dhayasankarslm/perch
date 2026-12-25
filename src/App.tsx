import { useEffect, useRef, useState } from "react"
import { useCase } from "@/components/case-color"
import { Finder } from "@/components/finder"
import { Phone } from "@/components/phone"
import { bridge, type Found } from "@/lib/bridge"

const CARD = { w: 400, h: 620 }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function App() {
  const [found, setFound] = useState<Found | null>(null)
  const [pairing, setPairing] = useState(false)
  const [open, setOpen] = useState<{ serial: string; name: string } | null>(null)
  const [live, setLive] = useState(false)
  const [visible, setVisible] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)
  const { next, change } = useCase()
  const wasLive = useRef(false)

  useEffect(
    () =>
      bridge.onVisible((v) => {
        setVisible(v)
        if (!v) setOpen(null)
      }),
    [],
  )

  // Keep looking for a phone while the card is on screen
  useEffect(() => {
    if (open || !visible) return
    let on = true
    void (async () => {
      while (on) {
        try {
          const f = await bridge.scan(pairing)
          if (!on) return
          setFound(f)
          if (f.state !== "new") setProblem((p) => (p?.startsWith("Pairing") ? null : p))
          if (pairing && f.state !== "new") setPairing(false)
        } catch (e) {
          if (on) setProblem(String(e))
        }
        await wait(1200)
      }
    })()
    return () => void (on = false)
  }, [open, visible, pairing])

  useEffect(() => {
    if (!open) setLive(false)
  }, [open])
  useEffect(() => {
    if (wasLive.current && !live) void bridge.resize(CARD.w, CARD.h)
    wasLive.current = live
  }, [live])

  return (
    <>
      {!live && (
        <Finder
          found={found}
          opening={!!open}
          problem={problem}
          pairing={pairing}
          next={next}
          onCase={change}
          onHide={() => void bridge.hide()}
          onPair={(on) => {
            setFound(null)
            setPairing(on)
          }}
          onOpen={(serial, name) => {
            setProblem(null)
            setOpen({ serial, name })
          }}
        />
      )}
      {open && (
        <Phone
          {...open}
          next={next}
          onCase={change}
          onReady={() => setLive(true)}
          onClosed={(p) => {
            setProblem(p ?? null)
            setOpen(null)
          }}
        />
      )}
    </>
  )
}
