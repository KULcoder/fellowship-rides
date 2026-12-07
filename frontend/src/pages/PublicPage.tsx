import { Map, Marker, useApiIsLoaded } from '@vis.gl/react-google-maps'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import type { PublicPlan } from '../api/types'
import { carColor } from '../lib/colors'
import { EVENT_LABEL, fmtTime } from '../lib/time'

function dot(color: string, label: string): google.maps.Icon {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><circle cx="13" cy="13" r="10" fill="${color}" stroke="#fff" stroke-width="2"/><text x="13" y="17.5" text-anchor="middle" font-size="12" font-weight="700" font-family="sans-serif" fill="#fff">${label}</text></svg>`
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, anchor: new google.maps.Point(13, 13) }
}

function PublicMap({ plan }: { plan: PublicPlan }) {
  const center = { lat: plan.destination_lat ?? 32.8345, lng: plan.destination_lng ?? -117.1677 }
  return (
    <Map defaultCenter={center} defaultZoom={11} gestureHandling="greedy" disableDefaultUI clickableIcons={false}>
      <Marker position={center} title="教会" />
      {plan.routes.flatMap((r, i) =>
        r.stops.map((s, k) =>
          s.lat != null && s.lng != null ? (
            <Marker key={`${i}-${k}`} position={{ lat: s.lat, lng: s.lng }} icon={dot(carColor(i), String(k + 1))} title={s.name} />
          ) : null,
        ),
      )}
    </Map>
  )
}

export default function PublicPage() {
  const { token = '' } = useParams()
  const loaded = useApiIsLoaded()
  const [plan, setPlan] = useState<PublicPlan | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.getPublic(token).then(setPlan).catch((e: ApiError) => setError(e.status === 404 ? '方案不存在或已过期' : '暂时无法加载，请稍后刷新'))
  }, [token])

  if (error) return <main className="mx-auto max-w-xl px-4 pt-16 text-center text-muted">{error}</main>
  if (!plan) return <main className="mx-auto max-w-xl px-4 pt-16 text-center text-muted">加载中…</main>

  const day = new Intl.DateTimeFormat('zh-CN', { timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(plan.starts_at))
  return (
    <main className="mx-auto max-w-xl pb-10">
      <div className="h-[38vh]">{loaded ? <PublicMap plan={plan} /> : <div className="h-full bg-line" />}</div>
      <div className="px-4 pt-4">
        <h1 className="text-xl font-semibold">{EVENT_LABEL[plan.event_kind]}接送安排</h1>
        <p className="text-sm text-muted tnum">{day} · {fmtTime(plan.starts_at)} 开始 · 地图位置为大致范围</p>
        <div className="mt-4 space-y-3">
          {plan.routes.map((r, i) => (
            <article key={i} className="rounded-xl border border-line bg-card px-4 py-3">
              <header className="flex items-baseline justify-between">
                <h2 className="font-semibold">
                  <span className="mr-2 inline-block h-3 w-3 rounded-full" style={{ background: carColor(i) }} />
                  {r.driver_name}
                </h2>
                <span className="text-lg font-semibold tnum">{fmtTime(r.depart_at)} 出发</span>
              </header>
              <ol className="mt-2 space-y-1">
                {r.stops.map((s, k) => (
                  <li key={k} className="flex justify-between text-[15px]">
                    <span>{k + 1}. {s.name}</span>
                    <span className="text-muted tnum">{fmtTime(s.eta)}</span>
                  </li>
                ))}
              </ol>
            </article>
          ))}
          {plan.unassigned_names.length > 0 && (
            <p className="rounded-xl border border-hard bg-card px-4 py-3 text-hard">还没有车：{plan.unassigned_names.join('、')}</p>
          )}
        </div>
      </div>
    </main>
  )
}
