import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Kind = 'primary' | 'secondary' | 'danger' | 'quiet'

const KIND: Record<Kind, string> = {
  primary: 'bg-road text-ink font-semibold active:bg-road-deep',
  secondary: 'bg-card text-ink border border-line active:bg-paper',
  danger: 'bg-card text-hard border border-line',
  quiet: 'text-muted',
}

export function Button({ kind = 'secondary', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind }) {
  return (
    <button
      type="button"
      className={`rounded-lg px-4 py-2.5 text-[15px] disabled:opacity-40 ${KIND[kind]} ${className}`}
      {...rest}
    />
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

// min-w-0 + appearance-none: iOS date/time inputs otherwise keep an intrinsic width and overflow their grid cell.
export const inputCls =
  'block w-full min-w-0 appearance-none rounded-lg border border-line bg-card px-3 py-2.5 text-left text-[16px] outline-none focus:border-ink'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" className="px-2 py-1 text-muted" onClick={onClose} aria-label="关闭">
            关闭
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg border border-line bg-paper p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md py-2 text-[15px] ${value === o.value ? 'bg-card font-semibold shadow-sm' : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
