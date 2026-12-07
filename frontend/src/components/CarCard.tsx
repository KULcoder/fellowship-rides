import type { DriverOffer, RideRequest, Route, Violation } from '../api/types'
import { GENDER_LABEL } from '../lib/colors'
import { fmtTime } from '../lib/time'

interface Props {
  driver: DriverOffer
  route: Route
  color: string
  requests: Record<string, RideRequest>
  violations: Violation[]
  selected: boolean
  onSelect: () => void
  onTapStudent: (requestId: string) => void
  onMove: (from: number, to: number) => void
  onToggleLock: () => void
  /** e.g. "周日也出车" when this driver also drives the other activity this week */
  alsoDrives?: string
}

function Seats({ driver, route, requests }: Pick<Props, 'driver' | 'route' | 'requests'>) {
  const seats = driver.seats ?? 4
  const front = route.front_seat_request_id
  const back = route.request_ids.filter((id) => id !== front)
  const cell = (id: string | undefined, key: string) => (
    <span key={key} className={`flex h-6 w-6 items-center justify-center rounded text-[11px] ${id ? 'bg-ink text-white' : 'border border-dashed border-line text-transparent'}`}>
      {id ? GENDER_LABEL[requests[id]?.person.gender ?? 'M'] : '·'}
    </span>
  )
  return (
    <div className="flex items-center gap-2" aria-label="座位">
      <div className="flex gap-1">{cell(front ?? undefined, 'f')}</div>
      <span className="h-5 w-px bg-line" />
      <div className="flex gap-1">{Array.from({ length: Math.max(seats - 1, 0) }, (_, i) => cell(back[i], `b${i}`))}</div>
    </div>
  )
}

export default function CarCard({ driver, route, color, requests, violations, selected, onSelect, onTapStudent, onMove, onToggleLock, alsoDrives }: Props) {
  const ids = route.request_ids
  const hard = violations.filter((v) => v.severity === 'hard')
  const soft = violations.filter((v) => v.severity === 'soft')
  const idle = ids.length === 0

  return (
    <article
      className={`overflow-hidden rounded-xl border bg-card ${selected ? 'border-ink' : hard.length ? 'border-hard' : 'border-line'}`}
      onClick={onSelect}
    >
      <header className="flex items-start gap-3 px-4 pt-3">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">
            {driver.person.name}
            <span className="ml-2 text-sm font-normal text-muted">{GENDER_LABEL[driver.person.gender]}</span>
            {alsoDrives && <span className="ml-2 rounded bg-soft-bg px-1.5 py-0.5 text-xs font-normal text-soft">{alsoDrives}</span>}
          </h3>
          {idle ? (
            <p className="text-sm text-muted">
              本次不出车：
              {alsoDrives
                ? `${alsoDrives.slice(0, 2)}已出车，这次安排${driver.person.gender === 'M' ? '他' : '她'}休息`
                : (route.idle_reason ?? '备用')}
            </p>
          ) : (
            <p className="text-sm text-muted tnum">绕路 {Math.round(route.detour_min)} 分钟 · {fmtTime(route.arrive_at)} 到达</p>
          )}
        </div>
        {!idle && (
          <div className="text-right">
            <div className="text-[28px] font-semibold leading-none tnum">{fmtTime(route.depart_at)}</div>
            <div className="mt-1 text-xs text-muted">出发</div>
          </div>
        )}
      </header>

      {!idle && (
        <ol className="relative mx-4 mt-3 border-l-[3px] pl-4" style={{ borderColor: color }}>
          {ids.map((id, k) => {
            const r = requests[id]
            return (
              <li key={id} className="flex items-center gap-2 py-1.5">
                <span className="-ml-[27px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: color }}>
                  {k + 1}
                </span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={(e) => { e.stopPropagation(); onTapStudent(id) }}>
                  <span className="font-medium">{r?.person.name ?? id}</span>
                  <span className="ml-1.5 text-sm text-muted">{r ? GENDER_LABEL[r.person.gender] : ''}</span>
                  {route.front_seat_request_id === id && <span className="ml-1.5 text-xs text-muted">副驾</span>}
                </button>
                <span className="text-sm tnum">{fmtTime(route.etas[id])}</span>
                <span className="flex">
                  <button type="button" aria-label="上移" disabled={k === 0} className="px-1.5 py-1 text-muted disabled:opacity-20" onClick={(e) => { e.stopPropagation(); onMove(k, k - 1) }}>↑</button>
                  <button type="button" aria-label="下移" disabled={k === ids.length - 1} className="px-1.5 py-1 text-muted disabled:opacity-20" onClick={(e) => { e.stopPropagation(); onMove(k, k + 1) }}>↓</button>
                </span>
              </li>
            )
          })}
        </ol>
      )}

      {(hard.length > 0 || soft.length > 0) && (
        <ul className="mx-4 mt-2 space-y-1">
          {hard.map((v) => <li key={v.rule} className="rounded bg-hard-bg px-2 py-1 text-sm text-hard">{v.message}</li>)}
          {soft.map((v) => <li key={v.rule} className="rounded bg-soft-bg px-2 py-1 text-sm text-soft">{v.message}</li>)}
        </ul>
      )}

      <footer className="mt-2 flex items-center justify-between border-t border-line px-4 py-2">
        <Seats driver={driver} route={route} requests={requests} />
        <button
          type="button"
          aria-pressed={route.locked}
          className={`rounded-md px-3 py-1 text-sm ${route.locked ? 'bg-ink text-white' : 'text-muted'}`}
          onClick={(e) => { e.stopPropagation(); onToggleLock() }}
        >
          {route.locked ? '已锁定' : '锁定'}
        </button>
      </footer>
    </article>
  )
}
