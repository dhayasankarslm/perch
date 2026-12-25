// Adapted from "QR Code" by tom_ui (Spell) on 21st.dev: https://21st.dev/@tom_ui/components/qr-code
import QRCodeLib from "qrcode"
import { useMemo } from "react"

const inFinder = (r: number, c: number, n: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7)

export function QRCode({ value, className }: { value: string; className?: string }) {
  const { n, dots } = useMemo(() => {
    const { modules } = QRCodeLib.create(value, { errorCorrectionLevel: "M" })
    const n = modules.size
    let dots = ""
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (modules.get(r, c) && !inFinder(r, c, n)) dots += `M${c + 0.25} ${r}h.5a.25 .25 0 0 1 .25 .25v.5a.25 .25 0 0 1-.25 .25h-.5a.25 .25 0 0 1-.25-.25v-.5a.25 .25 0 0 1 .25-.25z`
    return { n, dots }
  }, [value])

  return (
    <svg viewBox={`0 0 ${n} ${n}`} role="img" aria-label="Pairing code to scan with your phone" className={className}>
      <path d={dots} fill="currentColor" />
      {[[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={0} fill="none" stroke="currentColor" />
          <rect x={x + 2} y={y + 2} width={3} height={3} rx={0} fill="currentColor" />
        </g>
      ))}
    </svg>
  )
}
