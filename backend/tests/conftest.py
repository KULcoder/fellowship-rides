import asyncio
from datetime import datetime
from zoneinfo import ZoneInfo

from app.domain.models import DriverOffer, Event, Location, Person, Problem, RideRequest
from app.routing.matrix import TimeMatrix, build_matrix
from app.routing.provider import FakeProvider

TZ = ZoneInfo("America/Los_Angeles")
DEST = (32.8323, -117.1530)  # 6601 Convoy Ct
STARTS = datetime(2026, 11, 28, 18, 30, tzinfo=TZ)


def loc(ll, status="ok"):
    return Location(address=f"{ll[0]:.5f},{ll[1]:.5f}", lat=ll[0], lng=ll[1], status=status)


def make_problem(students, drivers, pins=(), **settings):
    """students: [(id, gender, (lat, lng))]; drivers: [(id, gender, (lat, lng), seats)]."""
    reqs = [
        RideRequest(id=i, person=Person(id=f"p-{i}", name=f"学生{i}", phone=f"555-{i}", gender=g), pickup=loc(ll))
        for i, g, ll in students
    ]
    drs = [
        DriverOffer(id=i, person=Person(id=f"p-{i}", name=f"司机{i}", phone=f"555-{i}", gender=g), start=loc(ll), seats=s)
        for i, g, ll, s in drivers
    ]
    p = Problem(
        event=Event(id="e1", kind="bible_study", starts_at=STARTS, destination=loc(DEST)),
        requests=reqs, drivers=drs, pins=list(pins),
    )
    for k, v in settings.items():
        setattr(p.settings, k, v)
    return p


def matrix_for(problem) -> TimeMatrix:
    return asyncio.run(build_matrix(FakeProvider(), problem))
