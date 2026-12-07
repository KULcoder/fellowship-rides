import { useState } from 'react'
import { api } from '../api/client'
import type { DriverOffer, RideRequest } from '../api/types'
import { parseRoster } from '../lib/roster'
import { usePlanStore } from '../store/plan'
import { newId } from './PersonForm'
import { Button, Sheet } from './ui'

/** Shown as an example only (never inserted, so fake rows can't be imported by accident). */
const TEMPLATE = '张三，858-111-2222，男，9500 Gilman Dr, La Jolla, CA 92093\n李四，619-333-4444，女，3300 Nobel Dr, San Diego, CA 92122，4'

export default function PasteImport({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [progress, setProgress] = useState<string | null>(null)
  const { upsertRequest, upsertDriver } = usePlanStore()
  const { rows, errors } = parseRoster(text)

  const importAll = async () => {
    let done = 0
    for (const r of rows) {
      setProgress(`正在查找地址 ${++done}/${rows.length}…`)
      let loc
      try {
        loc = await api.geocode(r.address)
      } catch {
        loc = { address: r.address, lat: null, lng: null, place_id: null, status: 'needs_review' as const }
      }
      const person = { id: newId('p'), name: r.name, phone: r.phone, gender: r.gender }
      if (r.seats) {
        const d: DriverOffer = { id: newId('d'), person, start: loc, seats: r.seats, seat_layout: [1, 3] }
        upsertDriver(d)
      } else {
        const s: RideRequest = { id: newId('s'), person, pickup: loc, note: '' }
        upsertRequest(s)
      }
    }
    onClose()
  }

  return (
    <Sheet title="粘贴名单" onClose={onClose}>
      <div className="mb-3 space-y-2 text-sm">
        <p>每行一人，依次写：<b>姓名、电话、性别（男/女）、地址</b>。司机在最后多写一项：<b>可接几位学生（1–4）</b>。</p>
        <p className="text-muted">用中文逗号“，”分隔最方便（地址里的英文逗号不受影响）。也可以用“|”，或直接从表格复制。</p>
        <pre className="overflow-x-auto rounded-lg bg-paper p-2 text-xs leading-relaxed">{TEMPLATE}</pre>
      </div>
      <textarea
        className="h-48 w-full rounded-lg border border-line p-3 text-[15px]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="在这里粘贴或输入名单"
        aria-label="名单内容"
      />
      {errors.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-hard">
          {errors.map((e) => <li key={e.line}>{e.message}</li>)}
        </ul>
      )}
      <Button kind="primary" className="mt-3 w-full" disabled={!rows.length || !!progress} onClick={() => void importAll()}>
        {progress ?? `导入 ${rows.length} 人`}
      </Button>
    </Sheet>
  )
}
