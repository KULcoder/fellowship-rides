import { useState } from 'react'
import type { DriverOffer, RideRequest } from '../api/types'
import PasteImport from '../components/PasteImport'
import SignupImport from '../components/SignupImport'
import PersonForm, { type PersonKind } from '../components/PersonForm'
import { Button, Segmented } from '../components/ui'
import { GENDER_LABEL } from '../lib/colors'
import { DEMO_DRIVERS, DEMO_STUDENTS } from '../lib/demoData'
import { EVENT_LABEL } from '../lib/time'
import { usePlanStore } from '../store/plan'

type Editing = { kind: PersonKind; item?: RideRequest | DriverOffer } | null

export default function RosterPage() {
  const { active, requests, drivers, upsertRequest, upsertDriver, removeRequest, removeDriver, otherRosterSize, copyRosterFrom, replaceRoster } = usePlanStore()
  const other = active === 'bible_study' ? 'sunday_service' : 'bible_study'
  const [tab, setTab] = useState<PersonKind>('student')
  const [editing, setEditing] = useState<Editing>(null)
  const [pasting, setPasting] = useState(false)
  const [fromSheet, setFromSheet] = useState(false)
  const list: (RideRequest | DriverOffer)[] = tab === 'student' ? requests : drivers
  const seatTotal = drivers.reduce((n, d) => n + (d.seats ?? 4), 0)
  const review = [...requests.map((r) => r.pickup), ...drivers.map((d) => d.start)].filter((l) => l.status !== 'ok').length

  return (
    <main className="mx-auto max-w-xl px-4 pb-28 pt-6">
      <h1 className="text-2xl font-semibold">名单</h1>
      <p className="mt-1 text-sm text-muted tnum">
        {requests.length} 位学生 · {drivers.length} 位司机 · {seatTotal} 个座位
        {seatTotal < requests.length && <span className="text-hard">，座位不够 {requests.length - seatTotal} 个</span>}
      </p>
      {requests.length + drivers.length === 0 && otherRosterSize() > 0 && (
        <button
          type="button"
          className="mt-3 w-full rounded-lg border border-dashed border-ink px-3 py-3 text-[15px]"
          onClick={() => copyRosterFrom(other)}
        >
          从{EVENT_LABEL[other]}复制名单（{otherRosterSize()} 人）
        </button>
      )}
      {review > 0 && (
        <p className="mt-3 rounded-lg bg-soft-bg px-3 py-2 text-sm text-soft">有 {review} 个地址需要确认，点开带黄色标记的人。</p>
      )}
      <div className="mt-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[{ value: 'student', label: `学生 ${requests.length}` }, { value: 'driver', label: `司机 ${drivers.length}` }]}
        />
      </div>
      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
        {list.length === 0 && (
          <li className="px-4 py-6 text-center text-muted">
            还没有{tab === 'student' ? '学生' : '司机'}。点下面的按钮添加，或者直接粘贴整张名单。
          </li>
        )}
        {list.map((item) => {
          const loc = 'pickup' in item ? item.pickup : item.start
          return (
            <li key={item.id}>
              <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setEditing({ kind: tab, item })}>
                <span className="w-7 shrink-0 text-center text-sm text-muted">{GENDER_LABEL[item.person.gender]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{item.person.name}</span>
                  <span className="block truncate text-sm text-muted">{loc.address || '未填写地址'}</span>
                </span>
                {'seats' in item && <span className="text-sm text-muted tnum">{item.seats ?? 4} 座</span>}
                {loc.status !== 'ok' && <span className="rounded bg-soft-bg px-2 py-0.5 text-xs text-soft">待确认</span>}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="mt-4 flex gap-3">
        <Button kind="primary" className="flex-1" onClick={() => setEditing({ kind: tab })}>
          添加{tab === 'student' ? '学生' : '司机'}
        </Button>
        <Button onClick={() => setPasting(true)}>粘贴名单</Button>
      </div>
      {tab === 'student' && (
        <Button className="mt-3 w-full" onClick={() => setFromSheet(true)}>
          从报名表导入本周报名
        </Button>
      )}

      {requests.length + drivers.length > 0 && (
        <Button
          kind="danger"
          className="mt-6 w-full"
          onClick={() => {
            if (confirm(`清空${EVENT_LABEL[active]}本周的全部名单和方案？其他同工的设备也会同步清空。`)) replaceRoster([], [])
          }}
        >
          清空本周名单
        </Button>
      )}
      {import.meta.env.VITE_TEST_TOOLS === '1' && (
        <section className="mt-8 rounded-xl border border-dashed border-muted p-4">
          <h2 className="text-sm font-semibold text-muted">测试工具（临时，正式上线前移除）</h2>
          <Button
            className="mt-2 w-full"
            onClick={() => {
              if (requests.length + drivers.length === 0 || confirm(`用测试数据替换${EVENT_LABEL[active]}的当前名单？当前名单和方案会被清空。`))
                replaceRoster(DEMO_STUDENTS, DEMO_DRIVERS)
            }}
          >
            载入测试数据（15 位学生、5 位司机）
          </Button>
          <p className="mt-2 text-xs text-muted">学生在 UCSD 各学院和 UTC 周边，司机在 UTC、Mira Mesa、新大华附近。姓名为虚构。</p>
        </section>
      )}
      {editing && (
        <PersonForm
          kind={editing.kind}
          initial={editing.item}
          onClose={() => setEditing(null)}
          onSave={(x) => (editing.kind === 'student' ? upsertRequest(x as RideRequest) : upsertDriver(x as DriverOffer))}
          onDelete={editing.item ? () => (editing.kind === 'student' ? removeRequest(editing.item!.id) : removeDriver(editing.item!.id)) : undefined}
        />
      )}
      {pasting && <PasteImport onClose={() => setPasting(false)} />}
      {fromSheet && <SignupImport onClose={() => setFromSheet(false)} />}
    </main>
  )
}
