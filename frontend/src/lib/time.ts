import type { EventKind } from '../api/types'

export const TZ = 'America/Los_Angeles'
export const DEFAULT_START: Record<EventKind, string> = { bible_study: '18:30', sunday_service: '09:30' }
export const EVENT_LABEL: Record<EventKind, string> = { bible_study: '周六查经', sunday_service: '周日主日' }

function laParts(d: Date): { date: string; weekday: number; offset: string } {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', timeZoneName: 'longOffset',
  })
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]))
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday)
  const offset = (p.timeZoneName as string).replace('GMT', '') || '+00:00'
  return { date: `${p.year}-${p.month}-${p.day}`, weekday, offset }
}

/** "2026-11-28" + "18:30" → "2026-11-28T18:30:00-08:00" (LA offset for that day). */
export function laIso(date: string, hhmm: string): string {
  const noonUtc = new Date(`${date}T20:00:00Z`) // midday in LA, safely inside the same DST state
  return `${date}T${hhmm}:00${laParts(noonUtc).offset}`
}

/** Weekly reset: Sunday 18:00 San Diego time (keep in sync with backend app/domain/week.py). */
export const RESET_HOUR = 18

export interface PlanningWeek {
  id: string
  saturday: string
  sunday: string
  resetsAt: string
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The weekend being planned: until Sunday 18:00 LA it is this weekend, then the next one. */
export function planningWeek(now: Date = new Date()): PlanningWeek {
  const { date, weekday } = laParts(now)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now))
  let daysToSunday = (7 - weekday) % 7
  if (daysToSunday === 0 && hour >= RESET_HOUR) daysToSunday = 7
  const sunday = addDays(date, daysToSunday)
  return { id: addDays(sunday, -1), saturday: addDays(sunday, -1), sunday, resetsAt: laIso(sunday, `${RESET_HOUR}:00`) }
}

/** This planning week's date for an activity. */
export function nextEventDate(kind: EventKind, now: Date = new Date()): string {
  const w = planningWeek(now)
  return kind === 'bible_study' ? w.saturday : w.sunday
}

/** Which planning week an event belongs to (its Saturday). */
export function weekIdOf(kind: EventKind, startsAt: string): string {
  const date = laParts(new Date(startsAt)).date
  return kind === 'bible_study' ? date : addDays(date, -1)
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
}
