"""Plan both of a week's activities together so drivers rest on the other day when possible.

Approach: try both orders (Sat→Sun and Sun→Sat). In each, solve the first day, solve the
second day resting the first day's drivers, then re-solve the first day resting the
second day's drivers. Keep the pair that serves the most students, then has the lowest
week_cost (same scale as the single-day objective, plus a rest cost per shared driver).
"""

import re
from dataclasses import dataclass

from app.domain.evaluate import evaluate
from app.domain.models import DriverOffer, Plan, Problem, Route
from app.routing.matrix import TimeMatrix
from app.solver.solve import CAR_COST, OVER_COMFORT_WEIGHT, REST_COST, solve


@dataclass
class WeekPlan:
    saturday: Plan
    sunday: Plan
    shared_drivers: int


def _digits(phone: str) -> str:
    return re.sub(r"\D", "", phone)


def _same_person(a: DriverOffer, b: DriverOffer) -> bool:
    return a.person.id == b.person.id or (bool(_digits(a.person.phone)) and _digits(a.person.phone) == _digits(b.person.phone))


def _driving(plan: Plan) -> set[str]:
    return {r.driver_id for r in plan.routes if r.request_ids}


def _counterparts(src: Problem, src_ids: set[str], dst: Problem) -> set[str]:
    """Driver ids in dst that are the same people as src_ids in src."""
    busy = [d for d in src.drivers if d.id in src_ids]
    return {d.id for d in dst.drivers if any(_same_person(d, b) for b in busy)}


def overlap(p1: Problem, plan1: Plan, p2: Problem, plan2: Plan) -> int:
    """How many people drive on both days."""
    return len(_counterparts(p1, _driving(plan1), p2) & _driving(plan2))


def week_cost(p1: Problem, a: Plan, p2: Problem, b: Plan) -> float:
    """Minutes on the same scale as the single-day objective: detour, over-comfort extra,
    per-car cost, and a rest cost for each person driving both days."""
    total = 0.0
    for p, plan in ((p1, a), (p2, b)):
        comfort = p.settings.comfort_detour_min
        for r in plan.routes:
            if r.request_ids:
                total += r.detour_min + OVER_COMFORT_WEIGHT * max(0.0, r.detour_min - comfort) + CAR_COST / 60
    return total + REST_COST / 60 * overlap(p1, a, p2, b)


def _score(p1: Problem, a: Plan, p2: Problem, b: Plan) -> tuple[int, float]:
    return (-(a.metrics.assigned + b.metrics.assigned), week_cost(p1, a, p2, b))


def _without(problem: Problem, matrix: TimeMatrix, fixed: list[Route], driver_id: str, limit: float) -> Plan:
    """Solve with one driver taking the day off, reported against the full roster."""
    rest = problem.model_copy(update={"drivers": [d for d in problem.drivers if d.id != driver_id]})
    plan = solve(rest, matrix, [f for f in fixed if f.driver_id != driver_id], limit)
    return evaluate(problem, plan.routes, matrix, {u.request_id: u.reason for u in plan.unassigned})


def solve_week(
    sat: Problem,
    sat_matrix: TimeMatrix,
    sun: Problem,
    sun_matrix: TimeMatrix,
    sat_fixed: list[Route] | None = None,
    sun_fixed: list[Route] | None = None,
    time_limit_s: float = 0.7,
) -> WeekPlan:
    days = {
        "sat": (sat, sat_matrix, sat_fixed or []),
        "sun": (sun, sun_matrix, sun_fixed or []),
    }
    best: tuple[tuple, Plan, Plan] | None = None

    def consider(plans: dict[str, Plan]) -> None:
        nonlocal best
        score = _score(sat, plans["sat"], sun, plans["sun"])
        if best is None or score < best[0]:
            best = (score, plans["sat"], plans["sun"])

    for first, second in (("sat", "sun"), ("sun", "sat")):
        p1, m1, f1 = days[first]
        p2, m2, f2 = days[second]
        a = solve(p1, m1, f1, time_limit_s)
        b = solve(p2, m2, f2, time_limit_s, _counterparts(p1, _driving(a), p2))
        a2 = solve(p1, m1, f1, time_limit_s, _counterparts(p2, _driving(b), p1))
        consider({first: a, second: b})
        consider({first: a2, second: b})
        # If the first day spreads over every driver, the second day can't rest anyone. Try giving
        # each first-day driver that day off; the shared cost decides whether it's worth it.
        locked_first = {f.driver_id for f in f1}
        for d in sorted(_driving(a) - locked_first):
            a_rest = _without(p1, m1, f1, d, time_limit_s)
            b_rest = solve(p2, m2, f2, time_limit_s, _counterparts(p1, _driving(a_rest), p2))
            consider({first: a_rest, second: b_rest})
    assert best is not None
    _, s_plan, u_plan = best
    return WeekPlan(saturday=s_plan, sunday=u_plan, shared_drivers=overlap(sat, s_plan, sun, u_plan))
