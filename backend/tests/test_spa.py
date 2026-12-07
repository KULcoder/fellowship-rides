from fastapi.testclient import TestClient

from app.main import create_app


def make(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>app</html>")
    (tmp_path / "assets" / "x.js").write_text("console.log(1)")
    return TestClient(create_app(frontend_dist=str(tmp_path)))


def test_spa_routes_return_index(tmp_path):
    c = make(tmp_path)
    for path in ["/", "/plan", "/p/abc123"]:
        r = c.get(path)
        assert r.status_code == 200 and "app" in r.text


def test_static_asset_served(tmp_path):
    r = make(tmp_path).get("/assets/x.js")
    assert r.status_code == 200 and "console.log" in r.text


def test_unknown_api_is_json_404(tmp_path):
    r = make(tmp_path).get("/api/nope")
    assert r.status_code == 404 and r.headers["content-type"].startswith("application/json")


def test_no_dist_means_api_only(tmp_path):
    c = TestClient(create_app(frontend_dist=str(tmp_path / "missing")))
    assert c.get("/api/health").json() == {"ok": True}
    assert c.get("/plan").status_code == 404
