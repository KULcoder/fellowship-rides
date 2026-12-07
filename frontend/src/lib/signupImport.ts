import type { EventKind, RideRequest } from '../api/types'
import type { components } from '../api/schema'

export type Signup = components['schemas']['Signup']

export interface ImportItem {
  signup: Signup
  address: string
  status: 'new' | 'existing'
  problems: string[]
}

const key = (contact: string, name: string) => {
  const d = contact.replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : (contact.trim() || name.trim()).toLowerCase()
}

/** Which of this week's signups belong to `kind`, and whether each is already on the roster. */
export function planImport(signups: Signup[], kind: EventKind, roster: RideRequest[]): ImportItem[] {
  const onRoster = new Set(roster.map((r) => key(r.person.phone, r.person.name)))
  return signups.flatMap((s) => {
    const address = kind === 'bible_study' ? s.bible_study : s.sunday_service
    if (address === null || address === undefined) return []
    const problems = [...(address.trim() ? [] : ['地址没填']), ...(s.gender ? [] : ['性别没填'])]
    return [{ signup: s, address: address.trim(), status: onRoster.has(key(s.contact, s.name)) ? 'existing' : 'new', problems }]
  })
}

/** Campus/place names without a city get San Diego appended so geocoding lands locally. */
export function geocodeQuery(address: string): string {
  return /\d{5}|,\s*(ca|california)\b|san diego|la jolla/i.test(address) ? address : `${address}, San Diego, CA`
}
