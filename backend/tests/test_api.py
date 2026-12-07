from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.api import routes as api_routes
from app.config import Settings, get_settings
from app.main import app
from app.routing.provider import FakeProvider, ProviderError
from app.store.db import Db
from tests.conftest import make_problem

H = {"X-Coordinator-Code": "secret"}


@pytest.fixture
def env(tmp_path):
    fake = FakeProvider()
    db = Db(str(tmp_path / "t.db"))
    app.dependency_overrides[get_settings] = lambda: Settings(coordinator_code="secret", solve_time_limit_s=0.3)
    app.dependency_overrides[api_routes.get_provider] = lambda: fake
    app.dependency_overrides[api_routes.get_db] = lambda: db
    # Fixed mid-week clock so drafts dated 2026-11-28/29 stay in the current planning week.
    app.dependency_overrides[api_routes.get_now] = lambda: datetime(2026, 11, 26, 20, tzinfo=timezone.utc)
    yield TestClient(app), fake, db
    app.dependency_overrides.clear()


def problem_json(**kw):
    p = make_problem(
        [("a", "M", (32.8401, -117.1602)), ("b", "F", (32.8452, -117.1651)), ("c", "M", (32.8503, -117.1498))],
        [("d1", "M", (32.8600, -117.1700), 4), ("d2", "F", (32.8200, -117.1400), 4)],
    )
    for k, v in kw.items():
        setattr(p.event, k, v)
    return p.model_dump(mode="json")


def test_requires_code(env):
    client, _, _ = env
    assert client.post("/api/solve", json={"problem": problem_json()}).status_code == 401
    assert client.post("/api/solve", json={"problem": problem_json()}, headers={"X-Coordinator-Code": "x"}).status_code == 401
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/auth-check").status_code == 401
    assert client.get("/api/auth-check", headers=H).json() == {"ok": True}
    assert client.get("/api/public/nope").status_code == 404


def test_solve_and_cache(env):
    client, fake, _ = env
    r = client.post("/api/solve", json={"problem": problem_json()}, headers=H)
    assert r.status_code == 200
    assert r.json()["metrics"]["assigned"] == 3
    client.post("/api/solve", json={"problem": problem_json()}, headers=H)
    assert fake.matrix_calls == 1


def test_evaluate(env):
    client, _, _ = env
    r = client.post("/api/evaluate", json={"problem": problem_json(), "routes": [{"driver_id": "d1", "request_ids": ["b"]}]}, headers=H)
    assert r.status_code == 200
    assert [v["rule"] for v in r.json()["violations"]] == ["alone_opposite_gender"]


def test_move_options(env):
    client, _, _ = env
    routes = [{"driver_id": "d1", "request_ids": ["a", "c"]}, {"driver_id": "d2", "request_ids": ["b"]}]
    r = client.post("/api/move-options", json={"problem": problem_json(), "routes": routes, "request_id": "a"}, headers=H)
    opts = r.json()
    assert [o["driver_id"] for o in opts] == ["d2"]
    assert opts[0]["new_soft_violations"] == 0  # d2 would carry b + a: two passengers, no soft rule
    assert opts[0]["new_hard_violations"] == 0
    assert isinstance(opts[0]["delta_detour_min"], float)
    assert sorted(opts[0]["request_ids"]) == ["a", "b"]


def test_provider_error_is_502(env):
    client, fake, _ = env

    async def boom(*a, **k):
        raise ProviderError("quota")
    fake.matrix = boom
    r = client.post("/api/solve", json={"problem": problem_json()}, headers=H)
    assert r.status_code == 502
    assert r.json()["detail"] == "地图服务暂时不可用"


def test_geocode(env):
    client, _, _ = env
    r = client.post("/api/geocode", json={"address": "1 Main St"}, headers=H)
    assert r.json()["status"] == "ok"


def test_publish_republish_and_expiry(env):
    client, _, db = env
    soon = datetime.now(timezone.utc) + timedelta(days=1)
    pj = problem_json(starts_at=soon)
    plan = client.post("/api/solve", json={"problem": pj}, headers=H).json()
    t1 = client.post("/api/publish", json={"problem": pj, "plan": plan}, headers=H).json()["token"]
    plan2 = client.post("/api/evaluate", json={"problem": pj, "routes": [{"driver_id": "d1", "request_ids": ["a"]}]}, headers=H).json()
    t2 = client.post("/api/publish", json={"problem": pj, "plan": plan2}, headers=H).json()["token"]
    assert t1 == t2
    pub = client.get(f"/api/public/{t1}").json()
    assert sum(len(r["stops"]) for r in pub["routes"]) == 1
    db.purge_expired(datetime.now(timezone.utc) + timedelta(days=4))
    assert client.get(f"/api/public/{t1}").status_code == 404


def test_expired_plan_not_served(env):
    client, _, _ = env
    past = datetime.now(timezone.utc) - timedelta(days=3)
    pj = problem_json(starts_at=past)
    plan = client.post("/api/solve", json={"problem": pj}, headers=H).json()
    token = client.post("/api/publish", json={"problem": pj, "plan": plan}, headers=H).json()["token"]
    assert client.get(f"/api/public/{token}").status_code == 404


def test_route_paths_cached(env):
    client, fake, _ = env
    calls = []

    async def route_path(points):
        calls.append(points)
        return f"line{len(points)}"
    fake.route_path = route_path
    routes = [{"driver_id": "d1", "request_ids": ["a", "c"]}, {"driver_id": "d2", "request_ids": []}]
    body = {"problem": problem_json(), "routes": routes}
    r = client.post("/api/route-paths", json=body, headers=H)
    assert r.status_code == 200
    assert r.json() == [{"driver_id": "d1", "polyline": "line4"}]  # home, a, c, church; idle car skipped
    client.post("/api/route-paths", json=body, headers=H)
    assert len(calls) == 1  # second request served from cache


def test_route_paths_provider_failure_gives_null(env):
    client, fake, _ = env

    async def boom(points):
        raise ProviderError("x")
    fake.route_path = boom
    body = {"problem": problem_json(), "routes": [{"driver_id": "d1", "request_ids": ["a"]}]}
    assert client.post("/api/route-paths", json=body, headers=H).json() == [{"driver_id": "d1", "polyline": None}]


def test_solve_accepts_avoid_list(env):
    client, _, _ = env
    r = client.post("/api/solve", json={"problem": problem_json(), "avoid_driver_ids": ["d1"]}, headers=H)
    assert r.status_code == 200


def test_solve_week_endpoint(env):
    client, _, _ = env
    sat = problem_json()
    sun = problem_json()
    sun["event"]["kind"] = "sunday_service"
    sun["event"]["id"] = "sun"
    r = client.post("/api/solve-week", json={"bible_study": {"problem": sat}, "sunday_service": {"problem": sun}}, headers=H)
    assert r.status_code == 200
    body = r.json()
    assert body["bible_study"]["metrics"]["assigned"] == 3 and body["sunday_service"]["metrics"]["assigned"] == 3
    assert body["shared_drivers"] == 0


def test_signups_endpoint(env, monkeypatch):
    client, _, _ = env
    from app.config import Settings
    from tests.test_signups import CSV

    app.dependency_overrides[get_settings] = lambda: Settings(coordinator_code="secret", signup_sheet_url="https://docs.google.com/spreadsheets/d/X/edit")
    app.dependency_overrides[api_routes.get_sheet_text] = lambda: CSV
    app.dependency_overrides[api_routes.get_now] = lambda: datetime(2026, 12, 3, 20, tzinfo=timezone.utc)
    r = client.get("/api/signups", headers=H)
    assert r.status_code == 200
    assert [s["name"] for s in r.json()] == ["林二", "黄三", "陈一"]
    assert client.get("/api/signups").status_code == 401


def test_signups_not_configured(env):
    client, _, _ = env
    r = client.get("/api/signups", headers=H)
    assert r.status_code == 404 and r.json()["detail"] == "还没有设置报名表链接"
