"""The planning week: each weekend's 查经 (Sat) and 主日 (Sun) form one week, which
ends — and rolls over to the next weekend — every Sunday at RESET_TIME, San Diego time."""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.domain.models import Draft, EventKind

TZ = ZoneInfo("America/Los_Angeles")
RESET_TIME = time(18, 0)  # Sunday 18:00 local
DEFAULT_START: dict[str, time] = {"bible_study": time(18, 30), "sunday_service": time(9, 30)}


@dataclass(frozen=True)
class PlanningWeek:
    saturday: date
    sunday: date
    resets_at: datetime

    @property
    def id(self) -> str:
        return self.saturday.isoformat()

    def event_date(self, kind: EventKind) -> date:
        return self.saturday if kind == "bible_study" else self.sunday


def planning_week(now: datetime) -> PlanningWeek:
    local = now.astimezone(TZ)
    days_to_sunday = (6 - local.weekday()) % 7  # Monday=0 … Sunday=6
    sunday = local.date() + timedelta(days=days_to_sunday)
    if days_to_sunday == 0 and local.time() >= RESET_TIME:
        sunday += timedelta(days=7)
    return PlanningWeek(
        saturday=sunday - timedelta(days=1),
        sunday=sunday,
        resets_at=datetime.combine(sunday, RESET_TIME, tzinfo=TZ),
    )


def week_id_of(draft: Draft) -> str:
    """Which planning week a draft's event belongs to (its Saturday's date)."""
    d = draft.event.starts_at.astimezone(TZ).date()
    return (d if draft.event.kind == "bible_study" else d - timedelta(days=1)).isoformat()


def roll_to(draft: Draft, week: PlanningWeek) -> Draft:
    """Fresh week: settings and destination kept; empty roster; this week's date at the default time."""
    kind = draft.event.kind
    day = week.event_date(kind)
    event = draft.event.model_copy(update={
        "id": f"{kind}-{day.isoformat()}",
        "starts_at": datetime.combine(day, DEFAULT_START[kind], tzinfo=TZ),
    })
    return draft.model_copy(update={"event": event, "plan": None, "pins": [], "requests": [], "drivers": []})
