import { useEffect, useRef } from 'react'
import { api } from '../api/client'
import { usePlanStore } from '../store/plan'
import { useUi } from '../store/ui'

/** Arrangement fingerprint: which students ride with whom, in order, plus roster content. */
export function useAutoEvaluate() {
  const plan = usePlanStore((s) => s.plan)
  const requests = usePlanStore((s) => s.requests)
  const drivers = usePlanStore((s) => s.drivers)
  const event = usePlanStore((s) => s.event)
  const settings = usePlanStore((s) => s.settings)
  const sig = plan
    ? JSON.stringify([plan.routes.map((r) => [r.driver_id, r.request_ids, r.locked]), requests, drivers, event, settings])
    : ''
  const last = useRef('')

  useEffect(() => {
    if (!sig || sig === last.current) return
    const t = setTimeout(async () => {
      const { plan: current, problem, replacePlan } = usePlanStore.getState()
      if (!current) return
      try {
        const fresh = await api.evaluate(problem(), current.routes)
        last.current = sig
        replacePlan(fresh)
      } catch (e) {
        useUi.getState().show((e as Error).message, 'error')
      }
    }, 300)
    return () => clearTimeout(t)
  }, [sig])
}
