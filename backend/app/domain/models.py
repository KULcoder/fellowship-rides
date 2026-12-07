"""Domain models shared by solver, evaluator, API and (via OpenAPI) the frontend."""

from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, model_validator

Gender = Literal["M", "F"]
EventKind = Literal["bible_study", "sunday_service"]
UnassignedReason = Literal["no_seats", "too_far", "seat_rule", "bad_address"]
RuleName = Literal["capacity", "row_mixed_gender", "late", "detour", "detour_ceiling", "alone_opposite_gender"]


class Location(BaseModel):
    address: str
    lat: float | None = None
    lng: float | None = None
    place_id: str | None = None
    status: Literal["ok", "needs_review"] = "needs_review"

    @property
    def usable(self) -> bool:
        return self.status == "ok" and self.lat is not None and self.lng is not None


class Person(BaseModel):
    id: str
    name: str
    phone: str = ""
    gender: Gender


class RideRequest(BaseModel):
    id: str
    person: Person
    pickup: Location
    note: str = ""


class DriverOffer(BaseModel):
    id: str
    person: Person
    start: Location
    seats: int = Field(default=4, ge=1)
    seat_layout: list[int] = Field(default_factory=lambda: [1, 3])

    @model_validator(mode="after")
    def _seats_fit_layout(self) -> "DriverOffer":
        if self.seats > sum(self.seat_layout):
            raise ValueError("座位数不能超过车型座位总数")
        return self


class Event(BaseModel):
    id: str
    kind: EventKind
    starts_at: AwareDatetime
    destination: Location
    arrive_buffer_min: int = 5


# Absolute limit on one driver's detour; plans never go beyond it.
DETOUR_CEILING_MIN = 60


class PlanSettings(BaseModel):
    # Detour up to this is "comfortable"; minutes beyond it are weighted heavier (see solver).
    comfort_detour_min: int = 20
    stop_service_min: int = 3  # wait per pickup stop


class Pin(BaseModel):
    request_id: str
    driver_id: str


class Route(BaseModel):
    driver_id: str
    request_ids: list[str] = Field(default_factory=list)
    locked: bool = False
    front_seat_request_id: str | None = None
    depart_at: datetime | None = None
    etas: dict[str, datetime] = Field(default_factory=dict)
    arrive_at: datetime | None = None
    drive_min: float = 0
    detour_min: float = 0
    idle_reason: str | None = None  # why a driver with no passengers wasn't used


class Unassigned(BaseModel):
    request_id: str
    reason: UnassignedReason


class Violation(BaseModel):
    driver_id: str
    rule: RuleName
    severity: Literal["hard", "soft"]
    message: str


class PlanMetrics(BaseModel):
    assigned: int
    total: int
    drivers_used: int
    total_detour_min: float
    hard_violations: int
    soft_violations: int


class Problem(BaseModel):
    event: Event
    requests: list[RideRequest] = Field(default_factory=list)
    drivers: list[DriverOffer] = Field(default_factory=list)
    settings: PlanSettings = Field(default_factory=PlanSettings)
    pins: list[Pin] = Field(default_factory=list)


class Plan(BaseModel):
    routes: list[Route]
    unassigned: list[Unassigned]
    violations: list[Violation]
    metrics: PlanMetrics


class Draft(BaseModel):
    """A coordinator's working copy for one activity, shared across devices."""

    event: Event
    requests: list[RideRequest] = Field(default_factory=list)
    drivers: list[DriverOffer] = Field(default_factory=list)
    settings: PlanSettings = Field(default_factory=PlanSettings)
    pins: list[Pin] = Field(default_factory=list)
    plan: Plan | None = None
