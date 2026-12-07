import type { EventKind } from '../api/types'
import { EVENT_LABEL, fmtTime, TZ } from '../lib/time'
import { usePlanStore } from '../store/plan'
import { SyncStatus } from './SyncUi'

/** Each activity has its own colour so it is obvious which one is being edited. */
export const EVENT_COLOR: Record<EventKind, string> = { bible_study: '#2b3a67', sunday_service: '#0f7b6c' }

function Icon({ kind, color }: { kind: EventKind; color: string }) {
  return kind === 'bible_study' ? (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill={color} />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4.5" fill={color} />
      <g stroke={color} strokeWidth="2" strokeLinecap="round">
        <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
      </g>
    </svg>
  )
}

const day = (iso: string) =>
  new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, month: 'numeric', day: 'numeric' }).format(new Date(iso))

export default function EventBar() {
  const active = usePlanStore((s) => s.active)
  const switchEvent = usePlanStore((s) => s.switchEvent)
  const summary = usePlanStore((s) => s.summary)
  // Subscribe to what the summaries read (one stable value per selector, never a fresh array).
  usePlanStore((s) => s.plan)
  usePlanStore((s) => s.event)
  usePlanStore((s) => s.saved)
  usePlanStore((s) => s.requests)

  return (
    <div className="shrink-0 bg-card px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]" style={{ borderBottom: `3px solid ${EVENT_COLOR[active]}` }}>
      <div className="mx-auto flex max-w-xl gap-2" role="tablist" aria-label="选择活动">
        {(['bible_study', 'sunday_service'] as EventKind[]).map((kind) => {
          const on = kind === active
          const s = summary(kind)
          const color = EVENT_COLOR[kind]
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => switchEvent(kind)}
              className={`flex flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-left ${on ? 'text-white' : 'border border-line text-ink'}`}
              style={on ? { background: color } : undefined}
            >
              <Icon kind={kind} color={on ? '#ffffff' : color} />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-tight">{EVENT_LABEL[kind]}</span>
                <span className={`block text-xs tnum ${on ? 'text-white/80' : 'text-muted'}`}>
                  {day(s.event.starts_at)} {fmtTime(s.event.starts_at)} · {s.hasPlan ? '已有方案' : s.students ? `${s.students} 人待排` : '未开始'}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <SyncStatus />
    </div>
  )
}
