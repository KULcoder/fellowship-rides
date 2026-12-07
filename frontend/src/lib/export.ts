import type { Plan, Problem, Route } from '../api/types'
import { carColor } from './colors'
import { EVENT_LABEL, fmtTime, TZ } from './time'

const CHURCH_NAME = '教会'

function eventTitle(problem: Problem): string {
  const d = new Date(problem.event.starts_at)
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric' }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value
  return `${EVENT_LABEL[problem.event.kind]} ${get('month')}月${get('day')}日 接送安排`
}

const byId = <T extends { id: string }>(xs: T[]) => Object.fromEntries(xs.map((x) => [x.id, x])) as Record<string, T>

/** Text for the group chat: names and times only, never phones or addresses. */
export function groupText(problem: Problem, plan: Plan): string {
  const req = byId(problem.requests)
  const drv = byId(problem.drivers)
  const cars = plan.routes
    .filter((r) => r.request_ids.length && drv[r.driver_id])
    .map((r) => {
      const stops = r.request_ids.map((id) => `${req[id]?.person.name ?? id} ${fmtTime(r.etas[id])}`)
      return [`🚗 司机 ${drv[r.driver_id].person.name} ${fmtTime(r.depart_at)} 出发`, ...stops, `${CHURCH_NAME} ${fmtTime(r.arrive_at)}`].join(' → ')
    })
  const out = [eventTitle(problem), ...cars]
  const missing = plan.unassigned.map((u) => req[u.request_id]?.person.name).filter(Boolean)
  if (missing.length) out.push(`未分配：${missing.join('、')}`)
  return out.join('\n\n')
}

/** Google Maps directions: driver home → pickups in order (exact pins) → church. */
export function navLink(problem: Problem, route: Route): string {
  const req = byId(problem.requests)
  const driver = problem.drivers.find((d) => d.id === route.driver_id)
  const waypoints = route.request_ids
    .map((id) => req[id]?.pickup)
    .filter((l) => !!l)
    .map((l) => (l.lat != null && l.lng != null ? `${l.lat},${l.lng}` : l.address))
  const params: [string, string][] = [
    ['api', '1'],
    ['origin', driver?.start.address ?? ''],
    ['destination', problem.event.destination.address],
    ['waypoints', waypoints.join('|')],
    ['travelmode', 'driving'],
  ]
  return 'https://www.google.com/maps/dir/?' + params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')
}

/** Private message for one driver: includes phones and addresses. */
export function driverText(problem: Problem, route: Route): string {
  const req = byId(problem.requests)
  const driver = problem.drivers.find((d) => d.id === route.driver_id)
  const lines = [
    `${driver?.person.name ?? ''}，${eventTitle(problem)}：`,
    `${fmtTime(route.depart_at)} 出发`,
    ...route.request_ids.map((id, i) => {
      const r = req[id]
      return `${i + 1}. ${r?.person.name ?? id} ${fmtTime(route.etas[id])} · ${r?.person.phone ?? ''} · ${r?.pickup.address ?? ''}`
    }),
    `${fmtTime(route.arrive_at)} 到达${CHURCH_NAME}（${problem.event.destination.address}）`,
    `导航：${navLink(problem, route)}`,
  ]
  return lines.join('\n')
}

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/** One row per passenger; BOM so Excel opens Chinese correctly. */
export function toCsv(problem: Problem, plan: Plan): string {
  const req = byId(problem.requests)
  const drv = byId(problem.drivers)
  const rows = [['车', '顺序', '姓名', '电话', '地址', 'ETA']]
  for (const r of plan.routes) {
    r.request_ids.forEach((id, i) => {
      const s = req[id]
      if (!s) return
      rows.push([drv[r.driver_id]?.person.name ?? '', String(i + 1), s.person.name, s.person.phone, s.pickup.address, fmtTime(r.etas[id])])
    })
  }
  for (const u of plan.unassigned) {
    const s = req[u.request_id]
    if (s) rows.push(['未分配', '', s.person.name, s.person.phone, s.pickup.address, ''])
  }
  return '﻿' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/** Static Maps image of every used car's route (for the shareable picture).
 *  `roads` maps driver id → encoded road polyline; cars without one get straight segments. */
export function staticMapUrl(problem: Problem, plan: Plan, key: string, roads: Record<string, string> = {}): string {
  const req = byId(problem.requests)
  const build = (digits: number) => {
    const ll = (lat?: number | null, lng?: number | null) => `${lat?.toFixed(digits)},${lng?.toFixed(digits)}`
    const dest = problem.event.destination
    const parts = ['size=640x640', 'scale=2', `markers=${encodeURIComponent(`color:0x1b2432|label:J|${ll(dest.lat, dest.lng)}`)}`]
    problem.drivers.forEach((d, i) => {
      const r = plan.routes.find((x) => x.driver_id === d.id)
      if (!r || !r.request_ids.length) return
      const color = carColor(i).replace('#', '0x')
      const pts = [d.start, ...r.request_ids.map((id) => req[id]?.pickup), dest]
        .filter((l) => l && l.lat != null && l.lng != null)
        .map((l) => ll(l!.lat, l!.lng))
      const line = roads[d.id] ? `enc:${roads[d.id]}` : pts.join('|')
      parts.push(`path=${encodeURIComponent(`color:${color}ff|weight:4|${line}`)}`)
      parts.push(`markers=${encodeURIComponent(`size:small|color:${color}|${pts.slice(1, -1).join('|')}`)}`)
    })
    parts.push(`key=${encodeURIComponent(key)}`)
    return 'https://maps.googleapis.com/maps/api/staticmap?' + parts.join('&')
  }
  for (const digits of [5, 4, 3]) {
    const url = build(digits)
    if (url.length < 8192) return url
  }
  // Static Maps rejects URLs over 8192 chars: drop road geometry before dropping precision further.
  if (Object.keys(roads).length) return staticMapUrl(problem, plan, key)
  return build(2)
}
