"""De-identified view of a plan for the public read-only link.

Only names, times and ~300 m-rounded positions leave the server here; phone
numbers, addresses and exact coordinates are never included.
"""

from datetime import datetime

from pydantic import BaseModel

from app.domain.models import EventKind, Plan, Problem

GRID = 0.003  # degrees, roughly 300 m


def fuzz(x: float | None) -> float | None:
    return None if x is None else round(round(x / GRID) * GRID, 3)


class PublicStop(BaseModel):
    name: str
    eta: datetime | None
    lat: float | None
    lng: float | None


class PublicRoute(BaseModel):
    driver_name: str
    depart_at: datetime | None
    arrive_at: datetime | None
    stops: list[PublicStop]


class PublicPlan(BaseModel):
    event_kind: EventKind
    starts_at: datetime
    destination_name: str
    destination_lat: float | None
    destination_lng: float | None
    routes: list[PublicRoute]
    unassigned_names: list[str]


def to_public(problem: Problem, plan: Plan) -> PublicPlan:
    req = {r.id: r for r in problem.requests}
    drivers = {d.id: d for d in problem.drivers}
    routes = []
    for r in plan.routes:
        if not r.request_ids or r.driver_id not in drivers:
            continue
        stops = [
            PublicStop(name=req[i].person.name, eta=r.etas.get(i), lat=fuzz(req[i].pickup.lat), lng=fuzz(req[i].pickup.lng))
            for i in r.request_ids if i in req
        ]
        routes.append(PublicRoute(driver_name=drivers[r.driver_id].person.name, depart_at=r.depart_at,
                                  arrive_at=r.arrive_at, stops=stops))
    dest = problem.event.destination
    return PublicPlan(
        event_kind=problem.event.kind,
        starts_at=problem.event.starts_at,
        destination_name="教会",
        destination_lat=dest.lat,
        destination_lng=dest.lng,
        routes=routes,
        unassigned_names=[req[u.request_id].person.name for u in plan.unassigned if u.request_id in req],
    )
