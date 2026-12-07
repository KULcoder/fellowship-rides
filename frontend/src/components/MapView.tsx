import { Map, Marker, useApiIsLoaded, useMap } from '@vis.gl/react-google-maps'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import type { DriverOffer, Event, Plan, RideRequest } from '../api/types'
import { carColor } from '../lib/colors'
import { decodePolyline } from '../lib/polyline'
import { usePlanStore } from '../store/plan'

interface Props {
  event: Event
  plan: Plan | null
  requests: RideRequest[]
  drivers: DriverOffer[]
  selected: string | null
  onSelect: (driverId: string | null) => void
  /** Changes when the map's box is resized, so the view is re-fitted. */
  fitKey?: string
}

const pt = (l: { lat?: number | null; lng?: number | null }) =>
  l.lat != null && l.lng != null ? { lat: l.lat, lng: l.lng } : null

function dot(color: string, label: string, hollow = false, faded = false): google.maps.Icon {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="11" fill="${hollow ? '#fff' : color}" stroke="${hollow ? '#98a2b3' : '#fff'}" stroke-width="${hollow ? 2.5 : 2}" opacity="${faded ? 0.3 : 1}"/><text x="14" y="18.5" text-anchor="middle" font-size="12" font-weight="700" font-family="sans-serif" fill="${hollow ? '#667085' : '#fff'}" opacity="${faded ? 0.4 : 1}">${label}</text></svg>`
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, anchor: new google.maps.Point(14, 14) }
}

function square(color: string, faded: boolean): google.maps.Icon {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><rect x="2" y="2" width="18" height="18" rx="4" fill="${color}" stroke="#fff" stroke-width="2" opacity="${faded ? 0.3 : 1}"/></svg>`
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, anchor: new google.maps.Point(11, 11) }
}

function church(): google.maps.Icon {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34"><circle cx="17" cy="17" r="15" fill="#1b2432" stroke="#f4b400" stroke-width="3"/><path d="M17 8v18M11 14h12" stroke="#fff" stroke-width="3"/></svg>`
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, anchor: new google.maps.Point(17, 17) }
}

/** Road paths when available (fetched + cached server-side), straight segments meanwhile or on failure. */
function Lines({ paths }: { paths: { color: string; path: google.maps.LatLngLiteral[]; faded: boolean }[] }) {
  const map = useMap()
  useEffect(() => {
    if (!map) return
    const lines = paths.map(
      (p) =>
        new google.maps.Polyline({
          map, path: p.path, strokeColor: p.color, strokeOpacity: p.faded ? 0.2 : 0.85, strokeWeight: p.faded ? 2 : 4,
        }),
    )
    return () => lines.forEach((l) => l.setMap(null))
  }, [map, paths])
  return null
}

function FitBounds({ points, extra = '' }: { points: google.maps.LatLngLiteral[]; extra?: string }) {
  const map = useMap()
  const key = extra + points.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|')
  useEffect(() => {
    if (!map || points.length < 2) return
    const b = new google.maps.LatLngBounds()
    points.forEach((p) => b.extend(p))
    map.fitBounds(b, 32)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key])
  return null
}

export default function MapView(props: Props) {
  // Marker icons need the google namespace, which only exists once the Maps script has loaded.
  return useApiIsLoaded() ? <LoadedMap {...props} /> : <div className="h-full w-full bg-line" />
}

function LoadedMap({ event, plan, requests, drivers, selected, onSelect, fitKey }: Props) {
  const dest = pt(event.destination) ?? { lat: 32.8345, lng: -117.1677 }
  const reqById = useMemo(() => Object.fromEntries(requests.map((r) => [r.id, r])), [requests])
  const routes = plan?.routes ?? []
  const assigned = new Set(routes.flatMap((r) => r.request_ids))

  // One road path per car, keyed by that car's exact stop sequence so stale paths are never drawn.
  const seqKey = (driverId: string, ids: string[]) => `${driverId}:${ids.join(',')}`
  const routesKey = routes.map((r) => seqKey(r.driver_id, r.request_ids)).join('|')
  const [roads, setRoads] = useState<Record<string, google.maps.LatLngLiteral[]>>({})
  useEffect(() => {
    if (!routes.some((r) => r.request_ids.length)) return
    let live = true
    const t = setTimeout(() => {
      api
        .routePaths(usePlanStore.getState().problem(), routes)
        .then((list) => {
          if (!live) return
          const next: Record<string, google.maps.LatLngLiteral[]> = {}
          for (const p of list) {
            const r = routes.find((x) => x.driver_id === p.driver_id)
            if (p.polyline && r) next[seqKey(r.driver_id, r.request_ids)] = decodePolyline(p.polyline)
          }
          setRoads((old) => ({ ...old, ...next }))
        })
        .catch(() => {})
    }, 400)
    return () => {
      live = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routesKey])

  const paths = useMemo(
    () =>
      drivers.flatMap((d, i) => {
        const r = routes.find((x) => x.driver_id === d.id)
        const start = pt(d.start)
        if (!r || !r.request_ids.length || !start) return []
        const stops = r.request_ids.map((id) => (reqById[id] ? pt(reqById[id].pickup) : null)).filter((p): p is google.maps.LatLngLiteral => !!p)
        const road = roads[seqKey(d.id, r.request_ids)]
        return [{ id: d.id, color: carColor(i), path: road ?? [start, ...stops, dest], faded: !!selected && selected !== d.id }]
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drivers, routes, reqById, selected, dest.lat, dest.lng, roads],
  )

  const allPoints = [dest, ...drivers.map((d) => pt(d.start)), ...requests.map((r) => pt(r.pickup))].filter(
    (p): p is google.maps.LatLngLiteral => !!p,
  )

  // A selected car zooms the map to its own route; otherwise show everyone.
  const chosen = selected ? paths.find((p) => p.id === selected) : undefined
  const focus = chosen ? chosen.path : allPoints

  return (
    <Map defaultCenter={dest} defaultZoom={12} gestureHandling="greedy" disableDefaultUI clickableIcons={false} onClick={() => onSelect(null)}>
      <FitBounds points={focus} extra={fitKey} />
      <Lines paths={paths} />
      <Marker position={dest} icon={church()} title="目的地" zIndex={10} />
      {drivers.map((d, i) => {
        const p = pt(d.start)
        if (!p) return null
        return <Marker key={d.id} position={p} icon={square(carColor(i), !!selected && selected !== d.id)} title={`司机 ${d.person.name}`} onClick={() => onSelect(d.id)} />
      })}
      {drivers.flatMap((d, i) => {
        const r = routes.find((x) => x.driver_id === d.id)
        return (r?.request_ids ?? []).map((id, k) => {
          const p = reqById[id] ? pt(reqById[id].pickup) : null
          if (!p) return null
          return <Marker key={id} position={p} icon={dot(carColor(i), String(k + 1), false, !!selected && selected !== d.id)} title={reqById[id].person.name} onClick={() => onSelect(d.id)} />
        })
      })}
      {requests.filter((r) => !assigned.has(r.id)).map((r) => {
        const p = pt(r.pickup)
        return p ? <Marker key={r.id} position={p} icon={dot('#fff', '?', true)} title={`${r.person.name}（未分配）`} /> : null
      })}
    </Map>
  )
}
