"""Rule evaluator: the single source of times, violations and metrics.

Used by the solver for its final answer and by the UI after every manual edit.
It never rejects a plan; it reports what is wrong with it.
"""

from datetime import timedelta

from app.domain.models import (
    DETOUR_CEILING_MIN,
    Plan, PlanMetrics, Problem, Route, Unassigned, UnassignedReason, Violation,
)
from app.domain.seating import seat_assignment
from app.routing.matrix import DEST, TimeMatrix


def route_drive_seconds(problem: Problem, matrix: TimeMatrix, driver_id: str, request_ids: list[str]) -> int:
    """Driving + stop time from the driver's home through the stops to the destination."""
    service = problem.settings.stop_service_min * 60
    ids = [r for r in request_ids if matrix.has(r)]
    total, prev = 0, driver_id
    for i, rid in enumerate(ids):
        if i > 0 and matrix.same_place(prev, rid):
            prev = rid
            continue
        total += matrix.seconds(prev, rid) + service
        prev = rid
    return total + matrix.seconds(prev, DEST)


def _timed_route(problem: Problem, matrix: TimeMatrix, route: Route) -> Route:
    driver = next(d for d in problem.drivers if d.id == route.driver_id)
    arrive_at = problem.event.starts_at - timedelta(minutes=problem.event.arrive_buffer_min)
    req_by_id = {r.id: r for r in problem.requests}
    passengers = [(rid, req_by_id[rid].person.gender) for rid in route.request_ids if rid in req_by_id]
    front, _ = seat_assignment(driver.person.gender, passengers, driver.seat_layout)
    out = route.model_copy(update={"front_seat_request_id": front, "etas": {}})
    if not matrix.has(driver.id) or not matrix.has(DEST):
        return out
    direct = matrix.seconds(driver.id, DEST)
    if not passengers:
        return out.model_copy(update={"depart_at": None, "arrive_at": None, "drive_min": direct / 60, "detour_min": 0})
    drive = route_drive_seconds(problem, matrix, driver.id, route.request_ids)
    depart = arrive_at - timedelta(seconds=drive)
    service = problem.settings.stop_service_min * 60
    etas, t, prev = {}, depart, driver.id
    for rid in route.request_ids:
        if not matrix.has(rid):
            continue
        if prev != driver.id and matrix.same_place(prev, rid):
            etas[rid] = etas[prev]
            prev = rid
            continue
        t = t + timedelta(seconds=matrix.seconds(prev, rid))
        etas[rid] = t
        t = t + timedelta(seconds=service)
        prev = rid
    return out.model_copy(update={
        "depart_at": depart, "arrive_at": arrive_at, "etas": etas,
        "drive_min": drive / 60, "detour_min": (drive - direct) / 60,
    })


def _violations(problem: Problem, route: Route) -> list[Violation]:
    driver = next(d for d in problem.drivers if d.id == route.driver_id)
    req_by_id = {r.id: r for r in problem.requests}
    passengers = [(rid, req_by_id[rid].person.gender) for rid in route.request_ids if rid in req_by_id]
    out: list[Violation] = []
    if len(passengers) > driver.seats:
        out.append(Violation(driver_id=driver.id, rule="capacity", severity="hard",
                             message=f"{driver.person.name}的车坐了 {len(passengers)} 人，超过 {driver.seats} 个座位"))
    _, rows_ok = seat_assignment(driver.person.gender, passengers, driver.seat_layout)
    if not rows_ok:
        out.append(Violation(driver_id=driver.id, rule="row_mixed_gender", severity="hard",
                             message=f"{driver.person.name}的车后排三人男女混坐"))
    comfort = problem.settings.comfort_detour_min
    if passengers and route.detour_min > DETOUR_CEILING_MIN:
        out.append(Violation(driver_id=driver.id, rule="detour_ceiling", severity="hard",
                             message=f"{driver.person.name}需要绕路 {round(route.detour_min)} 分钟，超过 {DETOUR_CEILING_MIN} 分钟底线"))
    elif passengers and route.detour_min > comfort:
        out.append(Violation(driver_id=driver.id, rule="detour", severity="soft",
                             message=f"{driver.person.name}绕路 {round(route.detour_min)} 分钟，超过舒适线 {comfort} 分钟"))
    if len(passengers) == 1 and passengers[0][1] != driver.person.gender:
        out.append(Violation(driver_id=driver.id, rule="alone_opposite_gender", severity="soft",
                             message=f"{driver.person.name}的车上只有一位异性乘客"))
    return out


def unassigned_reasons(
    problem: Problem, matrix: TimeMatrix, routes: list[Route], missing: list[str]
) -> dict[str, UnassignedReason]:
    """Why each student has no car: bad address, too far for every driver, no seats, or the current cars can't fit them."""
    drivers = [d for d in problem.drivers if matrix.has(d.id)]
    used = {r.driver_id: len(r.request_ids) for r in routes}
    free_seats = sum(max(d.seats - used.get(d.id, 0), 0) for d in drivers)
    max_detour = DETOUR_CEILING_MIN * 60
    out: dict[str, UnassignedReason] = {}
    for rid in missing:
        if not matrix.has(rid):
            out[rid] = "bad_address"
        elif drivers and not any(
            route_drive_seconds(problem, matrix, d.id, [rid]) - matrix.seconds(d.id, DEST) <= max_detour
            for d in drivers
        ):
            out[rid] = "too_far"
        elif free_seats < len(missing):
            out[rid] = "no_seats"
        else:
            out[rid] = "seat_rule"
    return out


def _idle_reason(problem: Problem, matrix: TimeMatrix, driver_id: str, left_over: bool) -> str:
    """Plain-language reason a driver has no passengers in this plan."""
    driver = next(d for d in problem.drivers if d.id == driver_id)
    ta = "他" if driver.person.gender == "M" else "她"
    if not matrix.has(driver_id) or not matrix.has(DEST):
        return "出发地址未确认，先在名单里确认位置"
    riders = [r.id for r in problem.requests if matrix.has(r.id)]
    if not riders:
        return "本周没有需要接的同学"
    direct = matrix.seconds(driver_id, DEST)
    solo = min(route_drive_seconds(problem, matrix, driver_id, [rid]) - direct for rid in riders) / 60
    cap = DETOUR_CEILING_MIN
    if solo > cap:
        return f"离所有同学都太远：接最近的一位也要绕 {round(solo)} 分钟（底线 {cap}）"
    if left_over:
        return f"剩下的同学加进{ta}的车会超出绕路底线或违反座位规则"
    return f"其他车已经坐得下所有同学；用{ta}接最近的同学要多绕 {round(solo)} 分钟"


def evaluate(
    problem: Problem,
    routes: list[Route],
    matrix: TimeMatrix,
    unassigned_hint: dict[str, UnassignedReason] | None = None,
) -> Plan:
    hint = unassigned_hint or {}
    driver_ids = [d.id for d in problem.drivers]
    by_driver = {r.driver_id: r for r in routes if r.driver_id in driver_ids}
    full = [by_driver.get(d, Route(driver_id=d)) for d in driver_ids]
    timed = [_timed_route(problem, matrix, r) for r in full]
    violations = [v for r in timed for v in _violations(problem, r)]

    assigned = {rid for r in timed for rid in r.request_ids}
    missing = [req.id for req in problem.requests if req.id not in assigned]
    reasons = unassigned_reasons(problem, matrix, timed, missing)
    unassigned = [Unassigned(request_id=rid, reason=hint.get(rid) or reasons[rid]) for rid in missing]

    left_over = any(matrix.has(u.request_id) for u in unassigned)
    timed = [r if r.request_ids else r.model_copy(update={"idle_reason": _idle_reason(problem, matrix, r.driver_id, left_over)}) for r in timed]
    used = [r for r in timed if r.request_ids]
    metrics = PlanMetrics(
        assigned=len(assigned & {r.id for r in problem.requests}),
        total=len(problem.requests),
        drivers_used=len(used),
        total_detour_min=round(sum(r.detour_min for r in used), 1),
        hard_violations=sum(v.severity == "hard" for v in violations),
        soft_violations=sum(v.severity == "soft" for v in violations),
    )
    return Plan(routes=timed, unassigned=unassigned, violations=violations, metrics=metrics)
