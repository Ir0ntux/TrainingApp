import { useState } from 'preact/hooks'

export function Stepper({ label, value, hint, decimal, onChange, onStep }: {
  label: string; value: number | null; hint?: string; decimal?: boolean
  onChange: (v: number | null) => void; onStep: (dir: 1 | -1) => void
}) {
  const [text, setText] = useState<string | null>(null)
  return (
    <div class="stepper">
      <span>{label}{hint && ` (${hint})`}</span>
      <div>
        <button type="button" aria-label={`Lower ${label}`} onClick={() => { setText(null); onStep(-1) }}>−</button>
        <input aria-label={label} inputMode={decimal ? 'decimal' : 'numeric'} value={text ?? value ?? ''} placeholder="–"
          onFocus={(e) => e.currentTarget.select()} onBlur={() => setText(null)}
          onInput={(e) => {
            const raw = e.currentTarget.value.replace(',', '.')
            setText(raw)
            const n = Number(raw)
            const ok = raw.trim() !== '' && n >= 0 && n <= (decimal ? 2000 : 36000) && (decimal || Number.isInteger(n))
            onChange(ok ? n : null)
          }} />
        <button type="button" aria-label={`Raise ${label}`} onClick={() => { setText(null); onStep(1) }}>+</button>
      </div>
    </div>
  )
}
