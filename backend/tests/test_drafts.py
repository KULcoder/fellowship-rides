from tests.test_api import H, env, problem_json  # noqa: F401  (fixture + helpers)


def draft(**over):
    p = problem_json()
    d = {"event": p["event"], "requests": p["requests"], "drivers": p["drivers"], "settings": p["settings"], "pins": [], "plan": None}
    d.update(over)
    return d


def test_drafts_need_code(env):
    client, _, _ = env
    assert client.get("/api/drafts").status_code == 401
    assert client.put("/api/drafts/bible_study", json={"base_version": 0, "draft": draft()}).status_code == 401


def test_empty_then_save_and_read_back(env):
    client, _, _ = env
    assert client.get("/api/drafts", headers=H).json() == {}
    r = client.put("/api/drafts/bible_study", json={"base_version": 0, "draft": draft()}, headers=H)
    assert r.status_code == 200 and r.json()["version"] == 1
    got = client.get("/api/drafts", headers=H).json()
    assert got["bible_study"]["version"] == 1
    assert [x["id"] for x in got["bible_study"]["draft"]["requests"]] == ["a", "b", "c"]
    assert "sunday_service" not in got


def test_stale_save_is_rejected_with_current(env):
    client, _, _ = env
    client.put("/api/drafts/bible_study", json={"base_version": 0, "draft": draft()}, headers=H)
    client.put("/api/drafts/bible_study", json={"base_version": 1, "draft": draft(pins=[{"request_id": "a", "driver_id": "d1"}])}, headers=H)
    r = client.put("/api/drafts/bible_study", json={"base_version": 1, "draft": draft()}, headers=H)
    assert r.status_code == 409
    body = r.json()["detail"]
    assert body["version"] == 2 and body["draft"]["pins"] == [{"request_id": "a", "driver_id": "d1"}]


def test_kinds_are_independent(env):
    client, _, _ = env
    client.put("/api/drafts/bible_study", json={"base_version": 0, "draft": draft()}, headers=H)
    r = client.put("/api/drafts/sunday_service", json={"base_version": 0, "draft": draft()}, headers=H)
    assert r.json()["version"] == 1


def test_bad_kind_rejected(env):
    client, _, _ = env
    assert client.put("/api/drafts/monday", json={"base_version": 0, "draft": draft()}, headers=H).status_code == 422


def test_drafts_roll_over_to_the_next_week(env):
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from app.api import routes as api_routes
    from app.main import app

    la = ZoneInfo("America/Los_Angeles")
    client, _, _ = env
    app.dependency_overrides[api_routes.get_now] = lambda: datetime(2026, 11, 26, 12, tzinfo=la)
    d = draft()
    d["event"]["starts_at"] = "2026-11-28T19:00:00-08:00"  # coordinator moved the time to 19:00
    d["plan"] = None
    d["pins"] = [{"request_id": "a", "driver_id": "d1"}]
    client.put("/api/drafts/bible_study", json={"base_version": 0, "draft": d}, headers=H)
    assert client.get("/api/drafts", headers=H).json()["bible_study"]["version"] == 1

    app.dependency_overrides[api_routes.get_now] = lambda: datetime(2026, 11, 29, 18, 0, tzinfo=la)
    got = client.get("/api/drafts", headers=H).json()["bible_study"]
    assert got["version"] == 2
    assert got["draft"]["event"]["starts_at"].startswith("2026-12-05T18:30")  # new week, default time
    assert got["draft"]["event"]["id"] == "bible_study-2026-12-05"
    assert got["draft"]["requests"] == [] and got["draft"]["drivers"] == []  # weekly reset clears the roster
    assert got["draft"]["plan"] is None and got["draft"]["pins"] == []
    # Rolling is idempotent within the week.
    assert client.get("/api/drafts", headers=H).json()["bible_study"]["version"] == 2


def test_week_endpoint(env):
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from app.api import routes as api_routes
    from app.main import app

    client, _, _ = env
    app.dependency_overrides[api_routes.get_now] = lambda: datetime(2026, 11, 26, 12, tzinfo=ZoneInfo("America/Los_Angeles"))
    assert client.get("/api/week", headers=H).json() == {
        "id": "2026-11-28", "saturday": "2026-11-28", "sunday": "2026-11-29", "resets_at": "2026-11-29T18:00:00-08:00",
    }


def test_future_dated_draft_is_brought_into_the_current_week(env):
    client, _, db = env
    d = draft()
    d["event"]["starts_at"] = "2026-12-12T18:30:00-08:00"  # left over from the old manual "next" button
    d["event"]["id"] = "bible_study-2026-12-12"
    db.save_draft("bible_study", 0, __import__("json").dumps(d), None)
    got = client.get("/api/drafts", headers=H).json()["bible_study"]
    assert got["draft"]["event"]["starts_at"].startswith("2026-11-28T18:30")
    assert got["version"] == 2
