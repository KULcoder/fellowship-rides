import type { Draft } from '../store/plan'
import type { EventKind, Location, MoveOption, Plan, Problem, PublicPlan, Route } from './types'

export class ApiError extends Error {
  status: number
  body: unknown
  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.status = status
    this.body = body
  }
}

let getCode: () => string = () => ''
let onUnauthorized: () => void = () => {}

export function configureApi(opts: { getCode: () => string; onUnauthorized: () => void }) {
  getCode = opts.getCode
  onUnauthorized = opts.onUnauthorized
}

async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Coordinator-Code': getCode() },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/public')) onUnauthorized()
    let msg = '请求失败，请稍后再试'
    let data: unknown
    try {
      data = await res.json()
      const detail = (data as { detail?: unknown }).detail
      if (typeof detail === 'string') msg = detail
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, msg, data)
  }
  return res.json() as Promise<T>
}

export const api = {
  geocode: (address: string) => call<Location>('POST', '/api/geocode', { address }),
  solve: (problem: Problem, fixedRoutes: Route[] = [], avoidDriverIds: string[] = []) =>
    call<Plan>('POST', '/api/solve', { problem, fixed_routes: fixedRoutes, avoid_driver_ids: avoidDriverIds }),
  solveWeek: (sat: { problem: Problem; fixed: Route[] }, sun: { problem: Problem; fixed: Route[] }) =>
    call<{ bible_study: Plan; sunday_service: Plan; shared_drivers: number }>('POST', '/api/solve-week', {
      bible_study: { problem: sat.problem, fixed_routes: sat.fixed },
      sunday_service: { problem: sun.problem, fixed_routes: sun.fixed },
    }),
  evaluate: (problem: Problem, routes: Route[]) => call<Plan>('POST', '/api/evaluate', { problem, routes }),
  moveOptions: (problem: Problem, routes: Route[], requestId: string) =>
    call<MoveOption[]>('POST', '/api/move-options', { problem, routes, request_id: requestId }),
  publish: (problem: Problem, plan: Plan) => call<{ token: string }>('POST', '/api/publish', { problem, plan }),
  getPublic: (token: string) => call<PublicPlan>('GET', `/api/public/${encodeURIComponent(token)}`),
  routePaths: (problem: Problem, routes: Route[]) =>
    call<{ driver_id: string; polyline: string | null }[]>('POST', '/api/route-paths', { problem, routes }),
  getDrafts: () => call<Partial<Record<EventKind, { version: number; draft: unknown }>>>('GET', '/api/drafts'),
  saveDraft: (kind: EventKind, baseVersion: number, draft: Draft) =>
    call<{ version: number }>('PUT', `/api/drafts/${kind}`, { base_version: baseVersion, draft }),
  getSignups: () => call<import('../lib/signupImport').Signup[]>('GET', '/api/signups'),
  checkCode: () => call<{ ok: boolean }>('GET', '/api/auth-check'),
}
