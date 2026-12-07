"""Recommend a pickup plan with OR-Tools, then polish soft rules with local search."""

from dataclasses import dataclass, field

from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from app.domain.evaluate import evaluate, route_drive_seconds
from app.domain.models import DETOUR_CEILING_MIN, Plan, Problem, Route, UnassignedReason
from app.routing.matrix import DEST, TimeMatrix

SKIP_PENALTY = 1_000_000  # per person; dominates any travel-time cost
MAX_SOFT_EXTRA_DETOUR_MIN = 10
# Fixed cost for using a driver who already drives the other activity this week:
# worth up to an hour of extra driving elsewhere, but far below leaving a student behind.
REST_COST = 3600
# Each car sent out costs as much as 10 minutes of extra detour: fewer cars unless a second saves more.
CAR_COST = 600
# Every second of a driver's detour beyond the comfort line counts this many times.
OVER_COMFORT_WEIGHT = 4


@dataclass
class _Stop:
    rep: str  # request id whose location stands for the stop
    request_ids: list[str]
    males: int
    females: int
    allowed_driver: str | None = None

    @property
    def demand(self) -> int:
        return len(self.request_ids)


@dataclass
class _Model:
    stops: list[_Stop] = field(default_factory=list)
    vehicles: list[str] = field(default_factory=list)  # driver ids


def _build_stops(problem: Problem, matrix: TimeMatrix, request_ids: list[str], drivers: list[str]) -> list[_Stop]:
    req = {r.id: r for r in problem.requests}
    pin = {p.request_id: p.driver_id for p in problem.pins if p.driver_id in drivers}
    stops: list[_Stop] = []
    by_place: dict[tuple, _Stop] = {}
    for rid in request_ids:
        g = req[rid].person.gender
        if rid not in pin:
            key = matrix.nodes[rid]
            if key in by_place:
                s = by_place[key]
                s.request_ids.append(rid)
                s.males += g == "M"
                s.females += g == "F"
                continue
        s = _Stop(rep=rid, request_ids=[rid], males=int(g == "M"), females=int(g == "F"), allowed_driver=pin.get(rid))
        stops.append(s)
        if rid not in pin:
            by_place[matrix.nodes[rid]] = s
    return stops


def _or_tools(problem: Problem, matrix: TimeMatrix, m: _Model, time_limit_s: float, avoid: set[str]) -> list[Route]:
    n_stops, n_veh = len(m.stops), len(m.vehicles)
    starts = [n_stops + 2 * v for v in range(n_veh)]
    ends = [n_stops + 2 * v + 1 for v in range(n_veh)]
    manager = pywrapcp.RoutingIndexManager(n_stops + 2 * n_veh, n_veh, starts, ends)
    routing = pywrapcp.RoutingModel(manager)
    service = problem.settings.stop_service_min * 60
    drivers = {d.id: d for d in problem.drivers}

    def key(node: int) -> str:
        if node < n_stops:
            return m.stops[node].rep
        v, is_end = divmod(node - n_stops, 2)
        return DEST if is_end else m.vehicles[v]

    def transit(i: int, j: int) -> int:
        a, b = manager.IndexToNode(i), manager.IndexToNode(j)
        if a >= n_stops and (a - n_stops) % 2 == 1:  # from an end node
            return 0
        if b >= n_stops and (b - n_stops) % 2 == 0:  # into a start node
            return 0
        return matrix.seconds(key(a), key(b)) + (service if a < n_stops else 0)

    cb = routing.RegisterTransitCallback(transit)
    # Drivers come to church anyway, so only detour matters: every car is "used" even when empty
    # (its own home→church trip is counted for everyone, a constant), and leaving home towards a
    # pickup adds the per-car cost (plus the rest cost for drivers busy on the other day).
    for v, did in enumerate(m.vehicles):
        extra = CAR_COST + (REST_COST if did in avoid else 0)

        def cost(i: int, j: int, _start=starts[v], _extra=extra) -> int:
            a, b = manager.IndexToNode(i), manager.IndexToNode(j)
            return transit(i, j) + (_extra if a == _start and b < n_stops else 0)

        routing.SetArcCostEvaluatorOfVehicle(routing.RegisterTransitCallback(cost), v)
        routing.SetVehicleUsedWhenEmpty(True, v)
    routing.AddDimension(cb, 0, 24 * 3600, True, "Time")
    time_dim = routing.GetDimensionOrDie("Time")
    comfort = problem.settings.comfort_detour_min * 60
    for v, did in enumerate(m.vehicles):
        direct = matrix.seconds(did, DEST)
        end = time_dim.CumulVar(routing.End(v))
        end.SetMax(direct + DETOUR_CEILING_MIN * 60)
        # Detour beyond the comfort line costs OVER_COMFORT_WEIGHT× on top of its normal cost.
        time_dim.SetCumulVarSoftUpperBound(routing.End(v), direct + comfort, OVER_COMFORT_WEIGHT)

    def unary(attr: str):
        def f(i: int) -> int:
            node = manager.IndexToNode(i)
            return getattr(m.stops[node], attr) if node < n_stops else 0
        return routing.RegisterUnaryTransitCallback(f)

    seats = [drivers[d].seats for d in m.vehicles]
    routing.AddDimensionWithVehicleCapacity(unary("demand"), 0, seats, True, "Seats")
    routing.AddDimensionWithVehicleCapacity(unary("males"), 0, seats, True, "Males")
    routing.AddDimensionWithVehicleCapacity(unary("females"), 0, seats, True, "Females")
    males, females = routing.GetDimensionOrDie("Males"), routing.GetDimensionOrDie("Females")
    solver = routing.solver()
    for v, did in enumerate(m.vehicles):
        if drivers[did].seat_layout == [1, 3]:
            # Four passengers split 2:2 would put a mixed trio in the back row.
            mv, fv = males.CumulVar(routing.End(v)), females.CumulVar(routing.End(v))
            solver.Add((mv >= 2) + (fv >= 2) <= 1)

    for node, stop in enumerate(m.stops):
        idx = manager.NodeToIndex(node)
        routing.AddDisjunction([idx], SKIP_PENALTY * stop.demand)
        if stop.allowed_driver is not None:
            # -1 keeps the stop droppable; otherwise only the pinned car may take it.
            routing.VehicleVar(idx).SetValues([-1, m.vehicles.index(stop.allowed_driver)])

    params = pywrapcp.DefaultRoutingSearchParameters()
    params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    params.time_limit.FromMilliseconds(int(time_limit_s * 1000))
    solution = routing.SolveWithParameters(params)

    routes = []
    for v, did in enumerate(m.vehicles):
        ids: list[str] = []
        if solution:
            i = solution.Value(routing.NextVar(routing.Start(v)))
            while not routing.IsEnd(i):
                ids.extend(m.stops[manager.IndexToNode(i)].request_ids)
                i = solution.Value(routing.NextVar(i))
        routes.append(Route(driver_id=did, request_ids=ids))
    return routes


def _score(plan: Plan) -> tuple[int, int, float]:
    return plan.metrics.hard_violations, plan.metrics.soft_violations, plan.metrics.total_detour_min


def _best_insert(problem: Problem, matrix: TimeMatrix, driver_id: str, ids: list[str], rid: str) -> list[str]:
    options = [ids[:k] + [rid] + ids[k:] for k in range(len(ids) + 1)]
    return min(options, key=lambda o: route_drive_seconds(problem, matrix, driver_id, o))


def _improve_soft(problem: Problem, matrix: TimeMatrix, routes: list[Route], movable: set[str]) -> list[Route]:
    """Move or swap single passengers between unlocked cars to clear soft violations."""
    current = routes
    best = evaluate(problem, current, matrix)
    base_detour = best.metrics.total_detour_min
    for _ in range(50):
        if best.metrics.soft_violations == 0:
            break
        improved = False
        cars = [r for r in current if r.driver_id in movable]
        candidates: list[list[Route]] = []
        for a in cars:
            for rid in a.request_ids:
                for b in cars:
                    if b is a:
                        continue
                    na = [x for x in a.request_ids if x != rid]
                    nb = _best_insert(problem, matrix, b.driver_id, b.request_ids, rid)
                    candidates.append(_replace(current, {a.driver_id: na, b.driver_id: nb}))
                    for rid2 in b.request_ids:
                        sa = [rid2 if x == rid else x for x in a.request_ids]
                        sb = [rid if x == rid2 else x for x in b.request_ids]
                        candidates.append(_replace(current, {a.driver_id: sa, b.driver_id: sb}))
        for cand in candidates:
            plan = evaluate(problem, cand, matrix)
            hard, soft, detour = _score(plan)
            if (
                hard <= best.metrics.hard_violations
                and soft < best.metrics.soft_violations
                and detour - base_detour <= MAX_SOFT_EXTRA_DETOUR_MIN
            ):
                current, best, improved = cand, plan, True
                break
        if not improved:
            break
    return current


def _replace(routes: list[Route], changes: dict[str, list[str]]) -> list[Route]:
    return [r.model_copy(update={"request_ids": changes[r.driver_id]}) if r.driver_id in changes else r for r in routes]


def solve(
    problem: Problem,
    matrix: TimeMatrix,
    fixed_routes: list[Route] | None = None,
    time_limit_s: float = 3.0,
    avoid_driver_ids: set[str] | None = None,
) -> Plan:
    """avoid_driver_ids: drivers to rest if possible (e.g. already driving the other activity this week)."""
    fixed = [r.model_copy(update={"locked": True}) for r in (fixed_routes or [])]
    fixed_drivers = {r.driver_id for r in fixed}
    fixed_requests = {rid for r in fixed for rid in r.request_ids}
    hint: dict[str, UnassignedReason] = {}

    if not matrix.has(DEST):
        return evaluate(problem, fixed, matrix, {r.id: "bad_address" for r in problem.requests})

    vehicles = [d.id for d in problem.drivers if d.id not in fixed_drivers and matrix.has(d.id)]
    request_ids = []
    for r in problem.requests:
        if r.id in fixed_requests:
            continue
        if not matrix.has(r.id):
            hint[r.id] = "bad_address"
        else:
            request_ids.append(r.id)

    free_routes: list[Route] = []
    if vehicles:
        model = _Model(stops=_build_stops(problem, matrix, request_ids, vehicles), vehicles=vehicles)
        free_routes = _or_tools(problem, matrix, model, time_limit_s, avoid_driver_ids or set()) if model.stops else [
            Route(driver_id=d) for d in vehicles
        ]
        free_routes = _improve_soft(problem, matrix, fixed + free_routes, set(vehicles))
        free_routes = [r for r in free_routes if r.driver_id not in fixed_drivers]

    return evaluate(problem, fixed + free_routes, matrix, hint)
