from app.solver.solve import solve
from app.solver.week import overlap, solve_week, week_cost
from tests.conftest import make_problem, matrix_for
from tests.test_solve import HOMES, students

DRIVERS = [(f"d{i}", "MF"[i % 2], HOMES[i], 4) for i in range(5)]


def sunday(p):
    q = p.model_copy(deep=True)
    q.event.kind = "sunday_service"
    q.event.id = "sun"
    return q


def test_week_plan_serves_everyone_and_shares_drivers_minimally():
    sat = make_problem(students(15), DRIVERS)
    sun = sunday(sat)
    msat, msun = matrix_for(sat), matrix_for(sun)
    week = solve_week(sat, msat, sun, msun, time_limit_s=0.5)
    assert week.saturday.metrics.assigned == 15 and week.sunday.metrics.assigned == 15
    a, b = solve(sat, msat, time_limit_s=0.5), solve(sun, msun, time_limit_s=0.5)
    # Planning together is never worse than planning each day alone (same cost scale).
    assert week_cost(sat, week.saturday, sun, week.sunday) <= week_cost(sat, a, sun, b) + 1e-6
    assert week.shared_drivers == overlap(sat, week.saturday, sun, week.sunday)


def test_rest_is_taken_when_cheap():
    # Two drivers next to each other, each can take both nearby students alone: one per day.
    sat = make_problem(students(2), [("d0", "M", HOMES[2], 4), ("d1", "F", HOMES[2], 4)])
    sun = sunday(sat)
    week = solve_week(sat, matrix_for(sat), sun, matrix_for(sun), time_limit_s=0.5)
    assert week.shared_drivers == 0


def test_week_plan_keeps_locked_cars():
    from app.domain.models import Route

    sat = make_problem(students(6), DRIVERS)
    sun = sunday(sat)
    locked = [Route(driver_id="d0", request_ids=["r1"], locked=True)]
    week = solve_week(sat, matrix_for(sat), sun, matrix_for(sun), sat_fixed=locked, time_limit_s=0.5)
    d0 = next(r for r in week.saturday.routes if r.driver_id == "d0")
    assert d0.request_ids == ["r1"] and d0.locked


def test_people_matched_by_phone_across_days():
    sat = make_problem(students(3), DRIVERS[:2])
    sun = sunday(sat)
    for d in sun.drivers:
        d.person.id = "other-" + d.person.id  # separately typed roster, same phones
    week = solve_week(sat, matrix_for(sat), sun, matrix_for(sun), time_limit_s=0.5)
    assert overlap(sat, week.saturday, sun, week.sunday) == 0  # 2 drivers, 4 seats each: one per day
