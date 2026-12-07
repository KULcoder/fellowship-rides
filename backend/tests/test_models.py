from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from pydantic import ValidationError

from app.domain.models import (
    DriverOffer, Event, Location, Person, Problem, RideRequest,
)

TZ = ZoneInfo("America/Los_Angeles")
LOC = Location(address="6601 Convoy Ct, San Diego, CA 92111", lat=32.83, lng=-117.15, status="ok")


def person(i="p1", g="M"):
    return Person(id=i, name="张三", phone="858-000-0000", gender=g)


def test_driver_seats_cannot_exceed_layout():
    with pytest.raises(ValidationError):
        DriverOffer(id="d1", person=person(), start=LOC, seats=5)


def test_driver_defaults():
    d = DriverOffer(id="d1", person=person(), start=LOC)
    assert d.seats == 4 and d.seat_layout == [1, 3]


def test_event_requires_timezone():
    with pytest.raises(ValidationError):
        Event(id="e1", kind="bible_study", starts_at=datetime(2026, 11, 28, 18, 30), destination=LOC)


def test_problem_json_roundtrip():
    ev = Event(id="e1", kind="bible_study", starts_at=datetime(2026, 11, 28, 18, 30, tzinfo=TZ), destination=LOC)
    p = Problem(
        event=ev,
        requests=[RideRequest(id="r1", person=person("p2", "F"), pickup=LOC)],
        drivers=[DriverOffer(id="d1", person=person(), start=LOC)],
    )
    assert Problem.model_validate_json(p.model_dump_json()) == p
    assert p.settings.comfort_detour_min == 20 and p.settings.stop_service_min == 3
    assert ev.arrive_buffer_min == 5
