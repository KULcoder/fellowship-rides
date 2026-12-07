import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { MoveOption } from '../api/types'
import { usePlanStore } from '../store/plan'
import { useUi } from '../store/ui'
import { Button, Sheet } from './ui'

export default function MoveSheet({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const { plan, drivers, requests, moveRequest, problem } = usePlanStore()
  const show = useUi((s) => s.show)
  const [options, setOptions] = useState<MoveOption[] | null>(null)
  const name = requests.find((r) => r.id === requestId)?.person.name ?? ''
  const isAssigned = plan?.routes.some((r) => r.request_ids.includes(requestId))

  useEffect(() => {
    if (!plan) return
    api.moveOptions(problem(), plan.routes, requestId)
      .then((o) => setOptions([...o].sort((a, b) => a.new_hard_violations - b.new_hard_violations || a.delta_detour_min - b.delta_detour_min)))
      .catch((e: Error) => { show(e.message, 'error'); onClose() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId])

  const driverName = (id: string) => drivers.find((d) => d.id === id)?.person.name ?? id

  return (
    <Sheet title={`把 ${name} 安排到…`} onClose={onClose}>
      {!options && <p className="py-6 text-center text-muted">正在计算每辆车的绕路时间…</p>}
      {options && (
        <ul className="divide-y divide-line">
          {options.map((o) => {
            const route = plan?.routes.find((r) => r.driver_id === o.driver_id)
            return (
              <li key={o.driver_id}>
                <button
                  type="button"
                  disabled={route?.locked}
                  className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-40"
                  onClick={() => { moveRequest(requestId, o.driver_id, o.request_ids); onClose() }}
                >
                  <span className="flex-1 font-medium">
                    {driverName(o.driver_id)}
                    {route?.locked && <span className="ml-2 text-xs text-muted">已锁定</span>}
                  </span>
                  {o.new_hard_violations > 0 && <span className="rounded bg-hard-bg px-2 py-0.5 text-xs text-hard">会违规</span>}
                  {o.new_hard_violations === 0 && o.new_soft_violations > 0 && <span className="rounded bg-soft-bg px-2 py-0.5 text-xs text-soft">有提醒</span>}
                  <span className="w-20 text-right tnum">+{Math.max(o.delta_detour_min, 0).toFixed(0)} 分钟</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {isAssigned && (
        <Button className="mt-3 w-full" onClick={() => { moveRequest(requestId, null); onClose() }}>
          移到未分配
        </Button>
      )}
    </Sheet>
  )
}
