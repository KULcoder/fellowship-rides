import type { Gender } from '../api/types'

export interface RosterRow {
  name: string
  phone: string
  gender: Gender
  address: string
  seats?: number
}

export interface RosterError {
  line: number
  message: string
}

const GENDERS: Record<string, Gender> = { 男: 'M', m: 'M', male: 'M', 女: 'F', f: 'F', female: 'F' }

function splitCsv(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (const ch of line) {
    if (ch === '"') quoted = !quoted
    else if (ch === ',' && !quoted) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

/**
 * Split one pasted line into 姓名, 电话, 性别, 地址[, 座位数].
 * Tab (from a spreadsheet), full-width "，" or "|" separate columns cleanly, because
 * English addresses only contain ASCII commas. With plain ASCII commas (and no quotes),
 * the address is everything after the third field, minus a trailing 1–4 seat count.
 */
function splitLine(raw: string): string[] {
  if (raw.includes('\t')) return raw.split('\t')
  if (raw.includes('，')) return raw.split('，')
  if (raw.includes('|')) return raw.split('|')
  if (raw.includes('"')) return splitCsv(raw)
  const parts = raw.split(',')
  if (parts.length <= 4) return parts
  const rest = parts.slice(3)
  const last = rest[rest.length - 1].trim()
  const seats = /^[1-4]$/.test(last) ? [last] : []
  const address = (seats.length ? rest.slice(0, -1) : rest).join(',')
  return [...parts.slice(0, 3), address, ...seats]
}

/** Parse pasted rows: 姓名, 电话, 性别(男/女/M/F), 地址[, 座位数]. A seats column marks a driver. */
export function parseRoster(text: string): { rows: RosterRow[]; errors: RosterError[] } {
  const rows: RosterRow[] = []
  const errors: RosterError[] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1
    if (!raw.trim()) return
    const cols = splitLine(raw).map((c) => c.trim())
    if (cols[0] === '姓名') return
    if (cols.length < 4 || !cols[3]) {
      errors.push({ line, message: `第 ${line} 行：至少需要 姓名、电话、性别、地址 四列` })
      return
    }
    const [name, phone, g, address, seatsRaw] = cols
    const gender = GENDERS[g.toLowerCase()]
    if (!gender) {
      errors.push({ line, message: `第 ${line} 行：性别只能是 男/女` })
      return
    }
    const row: RosterRow = { name, phone, gender, address }
    if (seatsRaw) {
      const seats = Number(seatsRaw)
      if (!Number.isInteger(seats) || seats < 1 || seats > 4) {
        errors.push({ line, message: `第 ${line} 行：座位数应为 1–4` })
        return
      }
      row.seats = seats
    }
    rows.push(row)
  })
  return { rows, errors }
}
