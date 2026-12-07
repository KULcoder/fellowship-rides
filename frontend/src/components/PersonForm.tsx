import { useState } from 'react'
import type { DriverOffer, Gender, Location, RideRequest } from '../api/types'
import AddressInput from './AddressInput'
import PinConfirm from './PinConfirm'
import { Button, Field, Segmented, Sheet, inputCls } from './ui'

export type PersonKind = 'student' | 'driver'

const emptyLoc: Location = { address: '', lat: null, lng: null, place_id: null, status: 'needs_review' }

export function newId(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
}

interface Props {
  kind: PersonKind
  initial?: RideRequest | DriverOffer
  onSave: (item: RideRequest | DriverOffer) => void
  onDelete?: () => void
  onClose: () => void
}

export default function PersonForm({ kind, initial, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(initial?.person.name ?? '')
  const [phone, setPhone] = useState(initial?.person.phone ?? '')
  const [gender, setGender] = useState<Gender>(initial?.person.gender ?? 'M')
  const [loc, setLoc] = useState<Location>(
    initial ? ('pickup' in initial ? initial.pickup : initial.start) : emptyLoc,
  )
  const [seats, setSeats] = useState(initial && 'seats' in initial ? (initial.seats ?? 4) : 4)
  const [showPin, setShowPin] = useState(false)

  const save = () => {
    const id = initial?.id ?? newId(kind === 'student' ? 's' : 'd')
    const person = { id: initial?.person.id ?? newId('p'), name: name.trim(), phone: phone.trim(), gender }
    onSave(
      kind === 'student'
        ? { id, person, pickup: loc, note: (initial as RideRequest | undefined)?.note ?? '' }
        : { id, person, start: loc, seats, seat_layout: [1, 3] },
    )
    onClose()
  }

  return (
    <Sheet title={`${initial ? '编辑' : '添加'}${kind === 'student' ? '学生' : '司机'}`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="姓名">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="电话">
          <input className={inputCls} value={phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="性别">
          <Segmented value={gender} onChange={setGender} options={[{ value: 'M', label: '男' }, { value: 'F', label: '女' }]} />
        </Field>
        <Field label={kind === 'student' ? '上车地址' : '出发地址'}>
          <AddressInput value={loc} onChange={(l) => setLoc(l)} />
        </Field>
        {loc.address && (
          <div>
            {loc.status === 'needs_review' && (
              <p className="mb-2 rounded-lg bg-soft-bg px-3 py-2 text-sm text-soft">这个地址不够精确，请在地图上确认上车地点。</p>
            )}
            {showPin || loc.status === 'needs_review' ? (
              <PinConfirm value={loc} onChange={setLoc} />
            ) : (
              <button type="button" className="text-sm text-muted underline" onClick={() => setShowPin(true)}>
                在地图上调整位置
              </button>
            )}
          </div>
        )}
        {kind === 'driver' && (
          <Field label="可以接几位学生" hint="5 座车最多 4 位（副驾 1 + 后排 3）">
            <Segmented
              value={String(seats)}
              onChange={(v) => setSeats(Number(v))}
              options={['1', '2', '3', '4'].map((v) => ({ value: v, label: v }))}
            />
          </Field>
        )}
        <div className="flex gap-3 pt-2">
          {onDelete && (
            <Button kind="danger" onClick={() => { if (confirm(`删除 ${name}？`)) { onDelete(); onClose() } }}>
              删除
            </Button>
          )}
          <Button kind="primary" className="flex-1" disabled={!name.trim() || !loc.address} onClick={save}>
            保存
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
