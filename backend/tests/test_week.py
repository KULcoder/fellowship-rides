from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.domain.week import planning_week

LA = ZoneInfo("America/Los_Angeles")


def at(y, m, d, hh, mm=0):
    return datetime(y, m, d, hh, mm, tzinfo=LA)


def test_midweek_targets_the_coming_weekend():
    w = planning_week(at(2026, 11, 25, 10))  # Wednesday
    assert (w.saturday, w.sunday) == (date(2026, 11, 28), date(2026, 11, 29))
    assert w.id == "2026-11-28"
    assert w.resets_at == at(2026, 11, 29, 18)


def test_saturday_and_sunday_before_reset_stay_on_this_weekend():
    assert planning_week(at(2026, 11, 28, 20)).id == "2026-11-28"
    assert planning_week(at(2026, 11, 29, 17, 59)).id == "2026-11-28"


def test_sunday_at_reset_moves_to_next_weekend():
    w = planning_week(at(2026, 11, 29, 18))
    assert (w.saturday, w.sunday) == (date(2026, 12, 5), date(2026, 12, 6))


def test_dst_change_week():
    # US DST ends 2026-11-01; reset is still 18:00 local time.
    assert planning_week(at(2026, 11, 1, 17, 59)).id == "2026-10-31"
    assert planning_week(at(2026, 11, 1, 18)).id == "2026-11-07"
