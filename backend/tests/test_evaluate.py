from datetime import timedelta

from app.domain.evaluate import evaluate
from app.domain.models import Route
from tests.conftest import STARTS, make_problem, matrix_for

NEAR = (32.8400, -117.1600)
NEAR2 = (32.8450, -117.1650)
NEAR3 = (32.8500, -117.1500)
NEAR4 = (32.8350, -117.1400)
HOME = (32.8600, -117.1700)
FAR = (33.2000, -117.3000)


def rules(plan, severity=None):
    return [v.rule for v in plan.violations if severity is None or v.severity == severity]


def test_mixed_back_row_is_hard_violation_but_plan_returned():
    p = make_problem(
        [("a", "M", NEAR), ("b", "F", NEAR2), ("c", "M", NEAR3), ("d", "F", NEAR4)],
        [("d1", "M", HOME, 4)],
    )
    plan = evaluate(p, [Route(driver_id="d1", request_ids=["a", "b", "c", "d"])], matrix_for(p))
    assert rules(plan, "hard") == ["row_mixed_gender"]
    assert plan.metrics.assigned == 4


def test_over_capacity():
    p = make_problem([(c, "M", NEAR) for c in "abcd"], [("d1", "M", HOME, 3)])
    plan = evaluate(p, [Route(driver_id="d1", request_ids=list("abcd"))], matrix_for(p))
    assert "capacity" in rules(plan, "hard")


def test_alone_with_opposite_gender_is_soft():
    p = make_problem([("a", "F", NEAR)], [("d1", "M", HOME, 4)])
    plan = evaluate(p, [Route(driver_id="d1", request_ids=["a"])], matrix_for(p))
    assert rules(plan) == ["alone_opposite_gender"]
    assert plan.violations[0].severity == "soft"
    assert plan.metrics.soft_violations == 1


def test_times_are_computed_backward_from_deadline():
    p = make_problem([("a", "M", NEAR), ("b", "M", NEAR2)], [("d1", "M", HOME, 4)])
    m = matrix_for(p)
    plan = evaluate(p, [Route(driver_id="d1", request_ids=["a", "b"])], m)
    r = plan.routes[0]
    assert r.arrive_at == STARTS - timedelta(minutes=5)
    drive = m.seconds("d1", "a") + m.seconds("a", "b") + m.seconds("b", "dest") + 2 * p.settings.stop_service_min * 60
    assert r.depart_at == r.arrive_at - timedelta(seconds=drive)
    assert r.etas["a"] == r.depart_at + timedelta(seconds=m.seconds("d1", "a"))
    assert abs(r.detour_min - (drive - m.seconds("d1", "dest")) / 60) < 1e-6


def test_same_address_counts_two_seats_one_stop():
    p = make_problem([("a", "M", NEAR), ("b", "M", NEAR)], [("d1", "M", HOME, 4)])
    m = matrix_for(p)
    plan = evaluate(p, [Route(driver_id="d1", request_ids=["a", "b"])], m)
    r = plan.routes[0]
    assert r.etas["a"] == r.etas["b"]
    drive = m.seconds("d1", "a") + m.seconds("a", "dest") + p.settings.stop_service_min * 60
    assert r.depart_at == r.arrive_at - timedelta(seconds=drive)
    assert plan.metrics.assigned == 2


def test_detour_over_limit_is_hard():
    p = make_problem([("a", "M", FAR)], [("d1", "M", HOME, 4)])
    plan = evaluate(p, [Route(driver_id="d1", request_ids=["a"])], matrix_for(p))
    assert "detour_ceiling" in rules(plan, "hard")  # beyond the 60-min ceiling


def test_no_drivers_everyone_unassigned():
    p = make_problem([("a", "M", NEAR), ("b", "F", NEAR2)], [])
    plan = evaluate(p, [], matrix_for(p))
    assert plan.metrics.assigned == 0 and plan.metrics.total == 2
    assert {u.request_id for u in plan.unassigned} == {"a", "b"}
    assert all(u.reason == "no_seats" for u in plan.unassigned)


def test_unassigned_hint_and_idle_driver_route():
    p = make_problem([("a", "M", NEAR)], [("d1", "M", HOME, 4), ("d2", "F", NEAR2, 4)])
    plan = evaluate(p, [], matrix_for(p), unassigned_hint={"a": "too_far"})
    assert plan.unassigned[0].reason == "too_far"
    assert [r.driver_id for r in plan.routes] == ["d1", "d2"]
    assert plan.metrics.drivers_used == 0


def test_reasons_computed_without_hint():
    # One 1-seat car already full: the near student has no seat, the far one is too far.
    p = make_problem([("a", "M", NEAR), ("b", "M", NEAR2), ("far", "M", FAR)], [("d1", "M", HOME, 1)])
    plan = evaluate(p, [Route(driver_id="d1", request_ids=["a"])], matrix_for(p))
    assert {u.request_id: u.reason for u in plan.unassigned} == {"b": "no_seats", "far": "too_far"}


def test_reason_when_seats_free_is_seat_rule():
    p = make_problem([("a", "M", NEAR)], [("d1", "M", HOME, 4)])
    plan = evaluate(p, [], matrix_for(p))
    assert plan.unassigned[0].reason == "seat_rule"


def test_bad_address_reason():
    p = make_problem([("a", "M", NEAR)], [("d1", "M", HOME, 4)])
    p.requests[0].pickup.status = "needs_review"
    plan = evaluate(p, [], matrix_for(p))
    assert plan.unassigned[0].reason == "bad_address"


def idle_reason(plan, driver_id):
    return next(r for r in plan.routes if r.driver_id == driver_id).idle_reason


def test_idle_driver_not_needed_explains_extra_detour():
    p = make_problem([("a", "M", NEAR)], [("d1", "M", HOME, 4), ("d2", "M", NEAR2, 4)])
    plan = evaluate(p, [Route(driver_id="d2", request_ids=["a"])], matrix_for(p))
    msg = idle_reason(plan, "d1")
    assert msg.startswith("其他车已经坐得下所有同学") and "分钟" in msg
    assert idle_reason(plan, "d2") is None


def test_idle_driver_too_far():
    # Detour is measured against the driver's own trip to church: a student on the way costs little,
    # so put the only student far south while this driver comes from far north.
    south = (32.6400, -117.0800)
    p = make_problem([("a", "M", south)], [("d1", "M", FAR, 4), ("d2", "M", (32.6450, -117.0850), 4)])
    plan = evaluate(p, [Route(driver_id="d2", request_ids=["a"])], matrix_for(p))
    assert idle_reason(plan, "d1").startswith("离所有同学都太远")


def test_idle_driver_bad_address():
    p = make_problem([("a", "M", NEAR)], [("d1", "M", HOME, 4), ("d2", "M", NEAR2, 4)])
    p.drivers[0].start.status = "needs_review"
    plan = evaluate(p, [Route(driver_id="d2", request_ids=["a"])], matrix_for(p))
    assert idle_reason(plan, "d1") == "出发地址未确认，先在名单里确认位置"


def test_idle_driver_while_students_left_over():
    p = make_problem([("a", "M", NEAR), ("b", "M", NEAR2)], [("d1", "M", HOME, 4), ("d2", "M", NEAR2, 1)])
    plan = evaluate(p, [Route(driver_id="d2", request_ids=["b"])], matrix_for(p))
    assert idle_reason(plan, "d1").startswith("剩下的同学加进他的车")
