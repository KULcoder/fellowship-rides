import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { Button } from '../components/ui'
import { carColor } from '../lib/colors'
import { driverText, groupText, navLink, toCsv } from '../lib/export'
import { download, planImage } from '../lib/image'
import { EVENT_LABEL, fmtTime } from '../lib/time'
import { usePlanStore } from '../store/plan'
import { useUi } from '../store/ui'

const MAPS_KEY = import.meta.env.VITE_GOOGLE_BROWSER_KEY ?? ''

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    useUi.getState().show(`已复制${what}`)
  } catch {
    useUi.getState().show('复制失败，请长按文字手动复制', 'error')
  }
}

export default function ExportPage() {
  const { plan, drivers, event, problem } = usePlanStore()
  const show = useUi((s) => s.show)
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  if (!plan) {
    return (
      <main className="mx-auto max-w-xl px-4 pt-10 text-center">
        <p className="text-muted">还没有方案。先去生成方案，再回来导出。</p>
        <Link to="/plan" className="mt-4 inline-block rounded-lg bg-road px-4 py-2.5 font-semibold">去方案</Link>
      </main>
    )
  }

  const p = problem()
  const text = groupText(p, plan)
  const fileBase = `接送-${event.starts_at.slice(0, 10)}`

  const publish = async () => {
    const hard = plan.metrics.hard_violations
    if (hard > 0 && !confirm(`方案仍有 ${hard} 个硬性问题，确定发布吗？`)) return
    setBusy('publish')
    try {
      const { token } = await api.publish(p, plan)
      setLink(`${location.origin}/p/${token}`)
      show('已发布')
    } catch (e) {
      show((e as Error).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  const image = async () => {
    setBusy('image')
    try {
      // Road paths are cached on the server, so this normally costs no extra Google calls.
      const roads: Record<string, string> = {}
      try {
        for (const r of await api.routePaths(p, plan.routes)) if (r.polyline) roads[r.driver_id] = r.polyline
      } catch {
        /* fall back to straight lines */
      }
      download(await planImage(p, plan, MAPS_KEY, `${EVENT_LABEL[event.kind]} 接送安排`, roads), `${fileBase}.png`)
    } catch (e) {
      show((e as Error).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 pb-28 pt-6">
      <h1 className="text-2xl font-semibold">导出</h1>

      <section className="rounded-xl border border-line bg-card p-4">
        <h2 className="font-semibold">只读链接</h2>
        <p className="mt-1 text-sm text-muted">发到群里给其他同工看。链接上只有姓名和时间，不含电话和住址；活动结束两天后自动失效。</p>
        {link ? (
          <div className="mt-3 flex gap-2">
            <input readOnly value={link} className="min-w-0 flex-1 rounded-lg border border-line bg-paper px-3 py-2 text-sm" aria-label="只读链接" />
            <Button onClick={() => void copy(link, '链接')}>复制</Button>
          </div>
        ) : null}
        <Button kind="primary" className="mt-3 w-full" disabled={busy === 'publish'} onClick={() => void publish()}>
          {link ? '更新已发布的方案' : '发布只读链接'}
        </Button>
      </section>

      <section className="rounded-xl border border-line bg-card p-4">
        <h2 className="font-semibold">发群文字</h2>
        <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-paper p-3 text-sm leading-relaxed">{text}</pre>
        <div className="mt-3 flex gap-2">
          <Button kind="primary" className="flex-1" onClick={() => void copy(text, '发群文字')}>复制发群文字</Button>
          <Button disabled={busy === 'image'} onClick={() => void image()}>{busy === 'image' ? '生成中…' : '下载图片'}</Button>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-card p-4">
        <h2 className="font-semibold">私发给司机</h2>
        <p className="mt-1 text-sm text-muted">含乘客电话、地址和导航链接，请单独发给每位司机。</p>
        <ul className="mt-2 divide-y divide-line">
          {drivers.map((d, i) => {
            const r = plan.routes.find((x) => x.driver_id === d.id)
            if (!r || !r.request_ids.length) return null
            return (
              <li key={d.id} className="flex items-center gap-2 py-3">
                <span className="h-3 w-3 rounded-full" style={{ background: carColor(i) }} />
                <span className="flex-1">
                  {d.person.name}
                  <span className="ml-2 text-sm text-muted tnum">{fmtTime(r.depart_at)} 出发 · {r.request_ids.length} 人</span>
                </span>
                <a href={navLink(p, r)} target="_blank" rel="noreferrer" className="px-2 text-sm text-muted underline">导航</a>
                <Button onClick={() => void copy(driverText(p, r), `给${d.person.name}的文字`)}>复制</Button>
              </li>
            )
          })}
        </ul>
      </section>

      <Button className="w-full" onClick={() => download(new Blob([toCsv(p, plan)], { type: 'text/csv;charset=utf-8' }), `${fileBase}.csv`)}>
        下载表格（CSV）
      </Button>
    </main>
  )
}
