import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import CarCard from '../components/CarCard'
import MapView from '../components/MapView'
import MoveSheet from '../components/MoveSheet'
import { Button } from '../components/ui'
import { carColor, GENDER_LABEL } from '../lib/colors'
import { useAutoEvaluate } from '../lib/planSync'
import { driversBusyInOther } from '../lib/rest'
import { EVENT_LABEL } from '../lib/time'
import { usePlanStore } from '../store/plan'
import { useUi } from '../store/ui'

const REASON: Record<string, string> = {
  no_seats: '座位不够',
  too_far: '离所有司机都太远（超过 60 分钟绕路底线）',
  seat_rule: '加进任何车都会超出 60 分钟绕路底线或违反座位规则',
  bad_address: '地址未确认',
}

type SheetSize = 'small' | 'mid' | 'large'
const SIZES: Record<SheetSize, number> = { small: 0.2, mid: 0.42, large: 0.72 } // share of the viewport

/** Map/list split: drag the handle between three stops, tap to toggle, scrolling the list shrinks the map. */
function useMapSheet() {
  const [size, setSize] = useState<SheetSize>('mid')
  const [dragPx, setDragPx] = useState<number | null>(null)
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null)
  const autoShrunk = useRef(false)
  const vh = () => window.innerHeight

  const nearest = (px: number): SheetSize =>
    (Object.keys(SIZES) as SheetSize[]).reduce((a, b) => (Math.abs(SIZES[b] * vh() - px) < Math.abs(SIZES[a] * vh() - px) ? b : a))

  const handle = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { y: e.clientY, h: SIZES[size] * vh(), moved: false }
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current
      if (!d) return
      const dy = e.clientY - d.y
      if (Math.abs(dy) > 6) d.moved = true
      if (d.moved) setDragPx(Math.min(Math.max(d.h + dy, SIZES.small * vh() * 0.8), SIZES.large * vh()))
    },
    onPointerUp: () => {
      const d = drag.current
      drag.current = null
      autoShrunk.current = false
      if (d?.moved && dragPx !== null) setSize(nearest(dragPx))
      else setSize(size === 'small' ? 'mid' : 'small')
      setDragPx(null)
    },
  }

  const onListScroll = (e: { currentTarget: HTMLDivElement }) => {
    const top = e.currentTarget.scrollTop
    if (top > 60 && size === 'mid') {
      autoShrunk.current = true
      setSize('small')
    } else if (top < 8 && size === 'small' && autoShrunk.current) {
      autoShrunk.current = false
      setSize('mid')
    }
  }

  return { size, height: dragPx ?? `${SIZES[size] * 100}vh`, dragging: dragPx !== null, handle, onListScroll }
}

export default function PlanPage() {
  const { event, plan, past, requests, drivers, setPlan, setPlanFor, reorder, toggleLock, undo, problem, active, saved, draftOf } = usePlanStore()
  const otherKind = active === 'bible_study' ? 'sunday_service' : 'bible_study'
  const busyElsewhere = driversBusyInOther(drivers, saved[otherKind]?.drivers ?? [], saved[otherKind]?.plan)
  const show = useUi((s) => s.show)
  const [selected, setSelected] = useState<string | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sheet = useMapSheet()
  const reqById = useMemo(() => Object.fromEntries(requests.map((r) => [r.id, r])), [requests])
  useAutoEvaluate()

  const locked = plan?.routes.filter((r) => r.locked && drivers.some((d) => d.id === r.driver_id)) ?? []
  const generate = async () => {
    setBusy(true)
    try {
      setPlan(await api.solve(problem(), locked, [...busyElsewhere]))
    } catch (e) {
      show((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const other = saved[otherKind]
  const canDoWeek = !!other && other.requests.length > 0 && other.drivers.length > 0 && requests.length > 0 && drivers.length > 0
  const lockedOf = (p: typeof plan, ds: typeof drivers) => p?.routes.filter((r) => r.locked && ds.some((d) => d.id === r.driver_id)) ?? []
  const generateWeek = async () => {
    setBusy(true)
    try {
      const sat = draftOf('bible_study')
      const sun = draftOf('sunday_service')
      const toProblem = (d: typeof sat) => ({ event: d.event, requests: d.requests, drivers: d.drivers, settings: d.settings, pins: d.pins })
      const res = await api.solveWeek(
        { problem: toProblem(sat), fixed: lockedOf(sat.plan, sat.drivers) },
        { problem: toProblem(sun), fixed: lockedOf(sun.plan, sun.drivers) },
      )
      setPlanFor('bible_study', res.bible_study)
      setPlanFor('sunday_service', res.sunday_service)
      show(res.shared_drivers ? `两天方案已生成，${res.shared_drivers} 位司机两天都出车（已尽量减少）` : '两天方案已生成，没有司机两天都出车')
    } catch (e) {
      show((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!requests.length || !drivers.length) {
    return (
      <main className="mx-auto max-w-xl px-4 pt-10 text-center">
        <p className="text-muted">先在名单里加入学生和司机，再来生成方案。</p>
        <Link to="/roster" className="mt-4 inline-block rounded-lg bg-road px-4 py-2.5 font-semibold">去名单</Link>
      </main>
    )
  }

  const m = plan?.metrics
  return (
    <main className="flex h-full flex-col">
      <div className="shrink-0" style={{ height: sheet.height, transition: sheet.dragging ? 'none' : 'height 200ms ease' }}>
        <MapView event={event} plan={plan} requests={requests} drivers={drivers} selected={selected} onSelect={setSelected} fitKey={sheet.size} />
      </div>
      <div
        role="separator"
        aria-label="拖动调整地图大小，点击切换"
        className="-mt-4 flex h-8 shrink-0 cursor-row-resize touch-none items-center justify-center rounded-t-2xl bg-paper"
        {...sheet.handle}
      >
        <span className="h-1.5 w-12 rounded-full bg-muted/50" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-paper pb-28" onScroll={sheet.onListScroll}>
        <div className="sticky top-0 z-10 bg-paper/95 px-4 pb-2 pt-1 backdrop-blur">
          {m && (
            <p className="text-sm tnum">
              已分配 <b>{m.assigned}/{m.total}</b> · 用车 <b>{m.drivers_used}</b> 辆 · 总绕路 <b>{Math.round(m.total_detour_min)}</b> 分钟
              {m.hard_violations > 0 && <span className="text-hard"> · {m.hard_violations} 个问题</span>}
              {m.soft_violations > 0 && <span className="text-soft"> · {m.soft_violations} 个提醒</span>}
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <Button kind="primary" className="flex-1" disabled={busy} onClick={() => void generate()}>
              {busy ? '正在计算…' : !plan ? '生成方案' : locked.length ? `重排其余（保留 ${locked.length} 辆锁定）` : '重新生成'}
            </Button>
            <Button disabled={!past.length} onClick={undo}>撤销</Button>
          </div>
          {canDoWeek && (
            <Button className="mt-2 w-full" disabled={busy} onClick={() => void generateWeek()}>
              {busy ? '正在计算两天的方案…' : '一键生成周六 + 周日（尽量让司机轮休）'}
            </Button>
          )}
        </div>

        {plan && (
          <div className="space-y-3 px-4 pt-2">
            {plan.unassigned.length > 0 && (
              <section className="rounded-xl border border-hard bg-card p-4">
                <h2 className="font-semibold text-hard">未分配 {plan.unassigned.length} 人</h2>
                <ul className="mt-2 divide-y divide-line">
                  {plan.unassigned.map((u) => (
                    <li key={u.request_id}>
                      <button type="button" className="flex w-full justify-between py-2 text-left" onClick={() => setMoving(u.request_id)}>
                        <span>
                          {reqById[u.request_id]?.person.name}
                          <span className="ml-1.5 text-sm text-muted">{reqById[u.request_id] ? GENDER_LABEL[reqById[u.request_id].person.gender] : ''}</span>
                        </span>
                        <span className="text-sm text-muted">{REASON[u.reason]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {drivers.map((d, i) => {
              const route = plan.routes.find((r) => r.driver_id === d.id)
              if (!route) return null
              return (
                <CarCard
                  key={d.id}
                  driver={d}
                  route={route}
                  color={carColor(i)}
                  requests={reqById}
                  violations={plan.violations.filter((v) => v.driver_id === d.id)}
                  selected={selected === d.id}
                  onSelect={() => setSelected(selected === d.id ? null : d.id)}
                  onTapStudent={setMoving}
                  onMove={(from, to) => reorder(d.id, from, to)}
                  onToggleLock={() => toggleLock(d.id)}
                  alsoDrives={busyElsewhere.has(d.id) ? `${EVENT_LABEL[otherKind].slice(0, 2)}也出车` : undefined}
                />
              )
            })}
          </div>
        )}
      </div>
      {moving && <MoveSheet requestId={moving} onClose={() => setMoving(null)} />}
    </main>
  )
}
