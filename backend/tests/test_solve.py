import time

from app.domain.models import Pin, Route
from app.solver.solve import solve
from tests.conftest import make_problem, matrix_for

# A spread of addresses around Kearny Mesa / Clairemont / UTC.
PTS = [
    (32.8401, -117.1602), (32.8452, -117.1651), (32.8503, -117.1498), (32.8351, -117.1399),
    (32.8602, -117.1703), (32.8255, -117.1752), (32.8701, -117.2102), (32.8653, -117.2201),
    (32.8104, -117.1503), (32.8205, -117.1304), (32.8751, -117.1801), (32.8552, -117.1998),
    (32.8803, -117.2253), (32.8156, -117.1653), (32.8459, -117.1309),
]
HOMES = [(32.8700, -117.2200), (32.8200, -117.1400), (32.8500, -117.1800), (32.8800, -117.2300), (32.8300, -117.1600)]
FAR = (33.2000, -117.3000)


def students(n, genders="MF"):
    return [(f"r{i}", genders[i % len(genders)], PTS[i]) for i in range(n)]


def drivers(n, seats=4):
    return [(f"d{i}", "MF"[i % 2], HOMES[i], seats) for i in range(n)]


def assigned(plan):
    return {rid for r in plan.routes for rid in r.request_ids}


def test_everyone_fits():
    p = make_problem(students(8), drivers(3))
    plan = solve(p, matrix_for(p))
    assert assigned(plan) == {f"r{i}" for i in range(8)}
    assert plan.metrics.hard_violations == 0


def test_not_enough_seats():
    p = make_problem(students(10), drivers(2))
    plan = solve(p, matrix_for(p))
    assert plan.metrics.assigned == 8
    assert len(plan.unassigned) == 2
    assert all(u.reason == "no_seats" for u in plan.unassigned)


def test_far_student_is_too_far():
    p = make_problem(students(3) + [("far", "M", FAR)], drivers(2))
    plan = solve(p, matrix_for(p))
    assert {u.request_id: u.reason for u in plan.unassigned} == {"far": "too_far"}


def test_never_two_and_two():
    near = [(32.8401, -117.1602), (32.8402, -117.1603), (32.8403, -117.1601), (32.8404, -117.1604)]
    p = make_problem(
        [("m1", "M", near[0]), ("f1", "F", near[1]), ("m2", "M", near[2]), ("f2", "F", near[3])],
        [("d0", "M", (32.8410, -117.1610), 4), ("d1", "F", (32.8600, -117.1700), 4)],
    )
    plan = solve(p, matrix_for(p))
    assert plan.metrics.assigned == 4
    assert plan.metrics.hard_violations == 0
    g = {"m1": "M", "m2": "M", "f1": "F", "f2": "F"}
    for r in plan.routes:
        if len(r.request_ids) == 4:
            assert len({g[x] for x in r.request_ids}) == 1 or sorted(g[x] for x in r.request_ids).count("M") in (1, 3)


def test_pin_respected():
    p = make_problem(students(6), drivers(3), pins=[Pin(request_id="r3", driver_id="d2")])
    plan = solve(p, matrix_for(p))
    route = next(r for r in plan.routes if r.driver_id == "d2")
    assert "r3" in route.request_ids


def test_fixed_route_untouched():
    p = make_problem(students(6), drivers(3))
    fixed = [Route(driver_id="d1", request_ids=["r1"], locked=True)]
    plan = solve(p, matrix_for(p), fixed_routes=fixed)
    d1 = next(r for r in plan.routes if r.driver_id == "d1")
    assert d1.request_ids == ["r1"] and d1.locked
    assert assigned(plan) == {f"r{i}" for i in range(6)}


def test_bad_address():
    p = make_problem(students(3), drivers(2))
    p.requests[0].pickup.status = "needs_review"
    plan = solve(p, matrix_for(p))
    assert {u.request_id: u.reason for u in plan.unassigned} == {"r0": "bad_address"}


def test_no_students():
    p = make_problem([], drivers(3))
    plan = solve(p, matrix_for(p))
    assert all(r.request_ids == [] for r in plan.routes)
    assert plan.metrics.total == 0


def test_no_drivers():
    p = make_problem(students(3), [])
    plan = solve(p, matrix_for(p))
    assert plan.metrics.assigned == 0 and len(plan.unassigned) == 3


def test_fifteen_by_five_is_fast():
    p = make_problem(students(15), drivers(5))
    t = time.monotonic()
    plan = solve(p, matrix_for(p))
    assert time.monotonic() - t < 5
    assert plan.metrics.assigned == 15
    assert plan.metrics.hard_violations == 0


def test_avoided_driver_rests_when_others_can_cover():
    # d0 picks the students up almost on its way; d1 comes from the east, a real (but < 60 min) detour.
    p = make_problem(students(3), [("d0", "M", (32.8600, -117.1650), 4), ("d1", "F", (32.8100, -117.0600), 4)])
    assert any(r.request_ids for r in solve(p, matrix_for(p)).routes if r.driver_id == "d0")
    plan = solve(p, matrix_for(p), avoid_driver_ids={"d0"})
    assert next(r for r in plan.routes if r.driver_id == "d0").request_ids == []
    assert plan.metrics.assigned == 3


def test_avoided_driver_still_used_when_needed():
    p = make_problem(students(6), [("d0", "M", (32.8405, -117.1605), 4), ("d1", "F", (32.8500, -117.1800), 4)])
    plan = solve(p, matrix_for(p), avoid_driver_ids={"d0"})
    assert plan.metrics.assigned == 6  # d1 alone has 4 seats, so d0 must drive


def test_far_living_driver_with_student_on_the_way_is_preferred():
    # dfar lives 30+ min from church but the student is right on dfar's way (tiny detour);
    # dnear lives by the church, so picking the student up is a real detour for dnear.
    # Church is at (32.8323, -117.1530). Student ~3 min north; dfar 25 km due north (student on the way:
    # detour = stop time only, but a ~38-min total drive); dnear at the church (~9-min total = all detour).
    # Old objective (total driving of used cars) picks dnear; detour-only picks dfar.
    p = make_problem(
        [("s", "M", (32.8452, -117.1530))],
        [("dfar", "M", (33.0573, -117.1530), 4), ("dnear", "M", (32.8320, -117.1530), 4)],
    )
    plan = solve(p, matrix_for(p), time_limit_s=1)
    assert next(r for r in plan.routes if r.driver_id == "dfar").request_ids == ["s"]


def test_one_car_preferred_when_a_second_car_saves_little():
    a, b = (32.8600, -117.1900), (32.8610, -117.1910)
    p = make_problem([("a", "M", a), ("b", "M", b)], [("d0", "M", (32.8650, -117.1950), 4), ("d1", "M", (32.8655, -117.1955), 4)])
    plan = solve(p, matrix_for(p), time_limit_s=1)
    assert plan.metrics.drivers_used == 1


def test_detour_over_comfort_allowed_but_flagged_and_ceiling_is_hard():
    # Student ~25 min out of the way: above the 20-min comfort line, below the 60-min ceiling.
    p = make_problem([("s", "M", (32.7200, -117.1600))], [("d0", "M", (32.9300, -117.1600), 4)])
    plan = solve(p, matrix_for(p), time_limit_s=1)
    assert plan.metrics.assigned == 1
    assert [v.rule for v in plan.violations] == ["detour"]
    assert plan.violations[0].severity == "soft"
