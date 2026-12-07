import AddressInput from '../components/AddressInput'
import { EVENT_COLOR } from '../components/EventBar'
import { Field, inputCls } from '../components/ui'
import { DEFAULT_START, EVENT_LABEL, laIso, planningWeek, TZ } from '../lib/time'
import { usePlanStore } from '../store/plan'

export default function SetupPage() {
  const { event, settings, requests, drivers, setEvent, setSettings } = usePlanStore()
  const week = planningWeek()
  const date = event.starts_at.slice(0, 10)
  const time = event.starts_at.slice(11, 16)

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 pb-28 pt-6">
      <h1 className="text-2xl font-semibold" style={{ color: EVENT_COLOR[event.kind] }}>{EVENT_LABEL[event.kind]}设置</h1>
      <div className="grid grid-cols-2 gap-3">
        <Field label="日期">
          <div className={`${inputCls} bg-paper tnum text-muted`} aria-readonly="true">
            {new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(event.starts_at))}
          </div>
        </Field>
        <Field label="开始时间" hint={`默认 ${DEFAULT_START[event.kind]}`}>
          <input
            type="time"
            className={`${inputCls} tnum`}
            value={time}
            onChange={(e) => e.target.value && setEvent({ starts_at: laIso(date, e.target.value) })}
          />
        </Field>
      </div>
      <Field label="目的地">
        <AddressInput value={event.destination} onChange={(destination) => setEvent({ destination })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="提前到达（分钟）">
          <input
            type="number" min={0} max={30} className={`${inputCls} tnum`}
            value={event.arrive_buffer_min}
            onChange={(e) => setEvent({ arrive_buffer_min: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="每站等候（分钟）" hint="同一地址几位同学只算一站">
          <input
            type="number" min={0} max={15} className={`${inputCls} tnum`}
            value={settings.stop_service_min}
            onChange={(e) => setSettings({ stop_service_min: Math.max(0, Number(e.target.value) || 0) })}
          />
        </Field>
        <Field label="舒适绕路时间（分钟）" hint="超过会尽量避免；单人绕路不会超过 60 分钟">
          <input
            type="number" min={5} max={60} className={`${inputCls} tnum`}
            value={settings.comfort_detour_min}
            onChange={(e) => setSettings({ comfort_detour_min: Math.min(60, Number(e.target.value) || 20) })}
          />
        </Field>
      </div>

      <section className="rounded-xl border border-line bg-card p-4">
        <p className="text-[15px]">
          名单里有 <b className="tnum">{requests.length}</b> 位学生、<b className="tnum">{drivers.length}</b> 位司机。
        </p>
        <p className="mt-1 text-sm text-muted">
          本周安排在{' '}
          <b className="text-ink tnum">
            {new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(week.resetsAt))}
          </b>{' '}
          自动结束，之后自动换到下一周：名单和方案都会清空。查经和主日各有自己的名单和方案，用顶部切换。
        </p>
      </section>
    </main>
  )
}
