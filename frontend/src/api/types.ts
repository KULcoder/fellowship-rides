import type { components } from './schema'

type S = components['schemas']
export type Location = S['Location']
export type Person = S['Person']
export type RideRequest = S['RideRequest']
export type DriverOffer = S['DriverOffer']
export type Event = S['Event']
export type EventKind = Event['kind']
export type PlanSettings = S['PlanSettings']
export type Pin = S['Pin']
type ProblemFilled = 'requests' | 'drivers' | 'settings' | 'pins'
export type Problem = Omit<S['Problem'], ProblemFilled> & Required<Pick<S['Problem'], ProblemFilled>>
/** Routes in a plan always carry these fields (they only have defaults on input). */
type RouteFilled = 'request_ids' | 'locked' | 'etas' | 'drive_min' | 'detour_min'
export type Route = Omit<S['Route'], RouteFilled> & Required<Pick<S['Route'], RouteFilled>>
export type Plan = Omit<S['Plan'], 'routes'> & { routes: Route[] }
export type Violation = S['Violation']
export type Unassigned = S['Unassigned']
export type MoveOption = S['MoveOption']
export type PublicPlan = S['PublicPlan']
export type Gender = Person['gender']
