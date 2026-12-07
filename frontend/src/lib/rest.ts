import type { DriverOffer, Plan } from '../api/types'

const digits = (phone: string) => phone.replace(/\D/g, '')

/** Drivers in this activity who already drive in the other activity's plan this week
 *  (same person record, or the same phone number). */
export function driversBusyInOther(mine: DriverOffer[], theirs: DriverOffer[], otherPlan: Plan | null | undefined): Set<string> {
  if (!otherPlan) return new Set()
  const driving = new Set(otherPlan.routes.filter((r) => r.request_ids.length).map((r) => r.driver_id))
  const busy = theirs.filter((d) => driving.has(d.id))
  const people = new Set(busy.map((d) => d.person.id))
  const phones = new Set(busy.map((d) => digits(d.person.phone)).filter(Boolean))
  return new Set(mine.filter((d) => people.has(d.person.id) || (digits(d.person.phone) && phones.has(digits(d.person.phone)))).map((d) => d.id))
}
