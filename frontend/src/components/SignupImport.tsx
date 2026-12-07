import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Gender, RideRequest } from '../api/types'
import { geocodeQuery, planImport, type ImportItem } from '../lib/signupImport'
import { EVENT_LABEL } from '../lib/time'
import { usePlanStore } from '../store/plan'
import { newId } from './PersonForm'
import { Button, Sheet } from './ui'

/** Pull this week's ride signups for the active activity from the form responses sheet. */
export default function SignupImport({ onClose }: { onClose: () => void }) {
  const { active, requests, upsertRequest } = usePlanStore()
  const [items, setItems] = useState<ImportItem[] | null>(null)
  const [error, setError] = useState('')
  const [genders, setGenders] = useState<Record<number, Gender>>({})
  const [progress, setProgress] = useState<string | null>(null)

  useEffect(() => {
    api.getSignups().then((s) => setItems(planImport(s, active, requests))).catch((e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const fresh = (items ?? []).map((it, i) => ({ it, i })).filter(({ it }) => it.status === 'new')
  const ready = fresh.filter(({ it, i }) => it.signup.gender || genders[i])
  const existing = (items ?? []).filter((it) => it.status === 'existing').length

  const run = async () => {
    let n = 0
    for (const { it, i } of ready) {
      setProgress(`正在查找地址 ${++n}/${ready.length}…`)
      let pickup: RideRequest['pickup'] = { address: it.address, lat: null, lng: null, place_id: null, status: 'needs_review' }
      if (it.address) {
        try {
          pickup = await api.geocode(geocodeQuery(it.address))
        } catch {
          /* keep as needs_review */
        }
      }
      upsertRequest({
        id: newId('s'),
        person: { id: newId('p'), name: it.signup.name, phone: it.signup.contact, gender: (it.signup.gender ?? genders[i]) as Gender },
        pickup,
        note: '',
      })
    }
    onClose()
  }

  return (
    <Sheet title={`从报名表导入 · ${EVENT_LABEL[active]}`} onClose={onClose}>
      {error && <p className="rounded-lg bg-hard-bg px-3 py-2 text-sm text-hard">{error}</p>}
      {!items && !error && <p className="py-6 text-center text-muted">正在读取报名表…</p>}
      {items && (
        <>
          <p className="text-sm text-muted">
            本周报名要接送的：{items.length} 人，其中 {existing} 人已在名单里（不会重复导入）。同一人多次提交以最后一次为准。
          </p>
          {fresh.length === 0 ? (
            <p className="py-6 text-center text-muted">没有需要新增的同学。</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {fresh.map(({ it, i }) => (
                <li key={i} className="flex items-center gap-2 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{it.signup.name}</span>
                    <span className="block truncate text-sm text-muted">{it.address || '（地址没填，导入后再补）'}</span>
                  </span>
                  {it.signup.gender ? (
                    <span className="text-sm text-muted">{it.signup.gender === 'M' ? '男' : '女'}</span>
                  ) : (
                    <span className="flex gap-1" aria-label={`${it.signup.name} 的性别`}>
                      {(['M', 'F'] as Gender[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          aria-pressed={genders[i] === g}
                          onClick={() => setGenders((x) => ({ ...x, [i]: g }))}
                          className={`rounded-md border px-2.5 py-1 text-sm ${genders[i] === g ? 'border-ink bg-ink text-white' : 'border-soft text-soft'}`}
                        >
                          {g === 'M' ? '男' : '女'}
                        </button>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Button kind="primary" className="mt-3 w-full" disabled={!ready.length || !!progress} onClick={() => void run()}>
            {progress ?? (ready.length < fresh.length ? `导入 ${ready.length} 人（还有 ${fresh.length - ready.length} 人缺性别）` : `导入 ${ready.length} 人`)}
          </Button>
        </>
      )}
    </Sheet>
  )
}
