import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.routing.google import GoogleProvider
from app.routing.provider import ProviderError

FUTURE = datetime.now(timezone.utc) + timedelta(days=2)


def pts(n):
    return [(32.8 + i * 0.001, -117.15) for i in range(n)]


def matrix_handler(calls):
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        calls.append(body)
        assert request.headers["X-Goog-Api-Key"] == "k"
        assert body["routingPreference"] == "TRAFFIC_AWARE"
        out = [
            {"originIndex": i, "destinationIndex": j, "duration": f"{i * 100 + j}s", "condition": "ROUTE_EXISTS"}
            for i in range(len(body["origins"])) for j in range(len(body["destinations"]))
        ]
        return httpx.Response(200, json=out)
    return handler


async def test_625_elements_is_one_request():
    calls = []
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(matrix_handler(calls))))
    rows = await gp.matrix(pts(25), pts(25), FUTURE)
    assert len(calls) == 1
    assert rows[3][4] == 304
    assert "departureTime" in calls[0]


async def test_900_elements_split_and_reassembled():
    calls = []
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(matrix_handler(calls))))
    rows = await gp.matrix(pts(30), pts(30), FUTURE)
    assert len(calls) == 2
    assert all(len(c["origins"]) * len(c["destinations"]) <= 625 for c in calls)
    assert len(rows) == 30 and all(len(r) == 30 for r in rows)
    assert rows[25][7] == (25 - 20) * 100 + 7  # second batch starts at origin 20


async def test_past_departure_omits_departure_time():
    calls = []
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(matrix_handler(calls))))
    await gp.matrix(pts(2), pts(2), datetime(2020, 1, 1, tzinfo=timezone.utc))
    assert "departureTime" not in calls[0]


async def test_server_error_raises_provider_error():
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(500))))
    with pytest.raises(ProviderError):
        await gp.matrix(pts(2), pts(2), FUTURE)


def geo(location_type, status="OK"):
    return lambda r: httpx.Response(200, json={
        "status": status,
        "results": [] if status != "OK" else [{
            "formatted_address": "6601 Convoy Ct, San Diego, CA 92111, USA",
            "place_id": "pid",
            "geometry": {"location": {"lat": 32.83, "lng": -117.15}, "location_type": location_type},
        }],
    })


async def test_geocode_rooftop_ok():
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(geo("ROOFTOP"))))
    loc = await gp.geocode("6601 Convoy Ct")
    assert loc.status == "ok" and loc.lat == 32.83 and loc.place_id == "pid"


async def test_geocode_approximate_needs_review():
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(geo("APPROXIMATE"))))
    assert (await gp.geocode("Convoy")).status == "needs_review"


async def test_geocode_zero_results_needs_review():
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(geo("", "ZERO_RESULTS"))))
    loc = await gp.geocode("nowhere")
    assert loc.status == "needs_review" and loc.lat is None


async def test_geocode_denied_raises():
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(geo("", "REQUEST_DENIED"))))
    with pytest.raises(ProviderError):
        await gp.geocode("x")


async def test_route_path_sends_waypoints_and_returns_polyline():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), request.headers, json.loads(request.content)))
        return httpx.Response(200, json={"routes": [{"polyline": {"encodedPolyline": "abc@"}}]})

    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    line = await gp.route_path(pts(4))
    assert line == "abc@"
    url, headers, body = seen[0]
    assert url.endswith("/directions/v2:computeRoutes")
    assert headers["X-Goog-FieldMask"] == "routes.polyline.encodedPolyline"
    assert len(body["intermediates"]) == 2
    assert body["routingPreference"] == "TRAFFIC_UNAWARE"  # geometry only: stays on the cheaper SKU


async def test_route_path_no_route_is_none():
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(200, json={}))))
    assert await gp.route_path(pts(2)) is None


async def test_route_path_error_raises():
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(403))))
    with pytest.raises(ProviderError):
        await gp.route_path(pts(2))


async def test_geocode_asks_for_english():
    seen = []

    def handler(r):
        seen.append(r.url.params)
        return geo("ROOFTOP")(r)
    gp = GoogleProvider("k", httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    await gp.geocode("6601 Convoy Ct")
    assert seen[0]["language"] == "en"
