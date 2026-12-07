"""Travel-time matrix between problem nodes (driver ids, request ids, "dest")."""

from datetime import timedelta
from typing import Protocol

from app.domain.models import Problem
from app.routing.provider import LatLng, TravelTimeProvider

DEST = "dest"


def loc_key(ll: LatLng) -> LatLng:
    """Points equal to 5 decimals (~1 m) are the same stop."""
    return (round(ll[0], 5), round(ll[1], 5))


class TimeCache(Protocol):
    def get_times(self, pairs: list[tuple[LatLng, LatLng]], bucket: str) -> dict[tuple[LatLng, LatLng], int]: ...

    def put_times(self, times: dict[tuple[LatLng, LatLng], int], bucket: str) -> None: ...


class TimeMatrix:
    def __init__(self, nodes: dict[str, LatLng], table: dict[tuple[LatLng, LatLng], int]):
        self.nodes = {k: loc_key(v) for k, v in nodes.items()}
        self.table = table

    def has(self, node: str) -> bool:
        return node in self.nodes

    def same_place(self, a: str, b: str) -> bool:
        return self.nodes[a] == self.nodes[b]

    def seconds(self, a: str, b: str) -> int:
        la, lb = self.nodes[a], self.nodes[b]
        if la == lb:
            return 0
        return self.table[(la, lb)]


def problem_nodes(problem: Problem) -> dict[str, LatLng]:
    nodes: dict[str, LatLng] = {}
    if problem.event.destination.usable:
        d = problem.event.destination
        nodes[DEST] = (d.lat, d.lng)
    for r in problem.requests:
        if r.pickup.usable:
            nodes[r.id] = (r.pickup.lat, r.pickup.lng)
    for d in problem.drivers:
        if d.start.usable:
            nodes[d.id] = (d.start.lat, d.start.lng)
    return nodes


async def build_matrix(
    provider: TravelTimeProvider, problem: Problem, cache: TimeCache | None = None
) -> TimeMatrix:
    """Query travel times between all usable points; cached pairs are not re-queried."""
    nodes = problem_nodes(problem)
    points = sorted({loc_key(v) for v in nodes.values()})
    pairs = [(a, b) for a in points for b in points if a != b]
    bucket = problem.event.kind
    table = cache.get_times(pairs, bucket) if cache else {}
    missing = [p for p in pairs if p not in table]
    if missing:
        depart = problem.event.starts_at - timedelta(minutes=45)
        fresh: dict[tuple[LatLng, LatLng], int] = {}
        for origins, dests in _batches(points, table, missing):
            rows = await provider.matrix(origins, dests, depart)
            fresh.update({
                (o, d): rows[i][j]
                for i, o in enumerate(origins)
                for j, d in enumerate(dests)
                if o != d
            })
        table.update(fresh)
        if cache:
            cache.put_times(fresh, bucket)
    return TimeMatrix(nodes, table)


def _batches(points, table, missing) -> list[tuple[list[LatLng], list[LatLng]]]:
    """Requests covering the missing pairs. Billing is per element, so when the gap is
    just a few new addresses, ask for their rows and columns rather than the whole grid."""
    known = {p for pair in table for p in pair}
    new = sorted(p for p in points if p not in known)
    old = sorted(p for p in points if p in known)
    if old and new and all(a in new or b in new for a, b in missing):
        return [(new, points), (old, new)]
    return [(sorted({a for a, _ in missing}), sorted({b for _, b in missing}))]
