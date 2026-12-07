import asyncio

from app.routing.matrix import build_matrix
from app.routing.provider import FakeProvider
from tests.conftest import make_problem


class CountingProvider(FakeProvider):
    def __init__(self):
        super().__init__()
        self.elements = 0

    async def matrix(self, origins, destinations, depart_at):
        self.elements += len(origins) * len(destinations)
        return await super().matrix(origins, destinations, depart_at)


class DictCache:
    def __init__(self):
        self.data = {}

    def get_times(self, pairs, bucket):
        return {p: self.data[p] for p in pairs if p in self.data}

    def put_times(self, times, bucket):
        self.data.update(times)


STUDENTS = [(f"s{i}", "M", (32.80 + i * 0.01, -117.15)) for i in range(15)]
DRIVERS = [(f"d{i}", "F", (32.90, -117.10 - i * 0.01), 4) for i in range(5)]


def test_adding_one_address_only_queries_its_row_and_column():
    cache, prov = DictCache(), CountingProvider()
    asyncio.run(build_matrix(prov, make_problem(STUDENTS, DRIVERS), cache))
    first = prov.elements
    assert first <= 21 * 21
    prov.elements = 0
    bigger = make_problem(STUDENTS + [("new", "F", (32.77, -117.2))], DRIVERS)
    m = asyncio.run(build_matrix(prov, bigger, cache))
    assert prov.elements <= 2 * 22  # new row + new column, not the whole 22×22 grid
    assert m.seconds("new", "dest") > 0 and m.seconds("s0", "new") > 0


def test_fully_cached_problem_queries_nothing():
    cache, prov = DictCache(), CountingProvider()
    p = make_problem(STUDENTS, DRIVERS)
    asyncio.run(build_matrix(prov, p, cache))
    prov.elements = 0
    asyncio.run(build_matrix(prov, p, cache))
    assert prov.elements == 0
