"""Google Geocoding + Routes (computeRouteMatrix) provider."""

from datetime import datetime, timedelta, timezone

import httpx

from app.domain.models import Location
from app.routing.provider import LatLng, ProviderError

GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix"
ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
MAX_ELEMENTS = 625  # Routes API limit per request for TRAFFIC_AWARE
NO_ROUTE_SECONDS = 24 * 3600
PRECISE = {"ROOFTOP", "RANGE_INTERPOLATED"}


def _waypoint(p: LatLng) -> dict:
    return {"waypoint": {"location": {"latLng": {"latitude": p[0], "longitude": p[1]}}}}


class GoogleProvider:
    def __init__(self, key: str, client: httpx.AsyncClient | None = None):
        self.key = key
        self.client = client or httpx.AsyncClient(timeout=20)

    async def geocode(self, address: str) -> Location:
        try:
            r = await self.client.get(GEOCODE_URL, params={"address": address, "key": self.key, "region": "us", "language": "en"})
            r.raise_for_status()
            data = r.json()
        except (httpx.HTTPError, ValueError) as e:
            raise ProviderError(str(e)) from e
        status = data.get("status")
        if status == "ZERO_RESULTS":
            return Location(address=address, status="needs_review")
        if status != "OK":
            raise ProviderError(f"geocode status {status}")
        top = data["results"][0]
        geom = top["geometry"]
        return Location(
            address=top.get("formatted_address", address),
            lat=geom["location"]["lat"],
            lng=geom["location"]["lng"],
            place_id=top.get("place_id"),
            status="ok" if geom.get("location_type") in PRECISE else "needs_review",
        )

    async def matrix(
        self, origins: list[LatLng], destinations: list[LatLng], depart_at: datetime
    ) -> list[list[int]]:
        rows = [[NO_ROUTE_SECONDS] * len(destinations) for _ in origins]
        d_step = min(len(destinations), MAX_ELEMENTS) or 1
        o_step = max(MAX_ELEMENTS // d_step, 1)
        future = depart_at > datetime.now(timezone.utc) + timedelta(minutes=1)
        for oi in range(0, len(origins), o_step):
            for di in range(0, len(destinations), d_step):
                os_, ds = origins[oi : oi + o_step], destinations[di : di + d_step]
                body = {
                    "origins": [_waypoint(p) for p in os_],
                    "destinations": [_waypoint(p) for p in ds],
                    "travelMode": "DRIVE",
                    "routingPreference": "TRAFFIC_AWARE",
                }
                if future:
                    body["departureTime"] = depart_at.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
                for el in await self._post(body):
                    if el.get("condition") != "ROUTE_EXISTS" or "duration" not in el:
                        continue
                    i, j = el.get("originIndex", 0), el.get("destinationIndex", 0)
                    rows[oi + i][di + j] = int(el["duration"].rstrip("s"))
        return rows

    async def route_path(self, points: list[LatLng]) -> str | None:
        body = {
            "origin": _waypoint(points[0])["waypoint"],
            "destination": _waypoint(points[-1])["waypoint"],
            "intermediates": [_waypoint(p)["waypoint"] for p in points[1:-1]],
            "travelMode": "DRIVE",
            "routingPreference": "TRAFFIC_UNAWARE",
            "polylineQuality": "OVERVIEW",
        }
        headers = {"X-Goog-Api-Key": self.key, "X-Goog-FieldMask": "routes.polyline.encodedPolyline"}
        try:
            r = await self.client.post(ROUTES_URL, json=body, headers=headers)
            r.raise_for_status()
            routes = r.json().get("routes") or []
        except (httpx.HTTPError, ValueError) as e:
            raise ProviderError(str(e)) from e
        return routes[0].get("polyline", {}).get("encodedPolyline") if routes else None

    async def _post(self, body: dict) -> list[dict]:
        headers = {
            "X-Goog-Api-Key": self.key,
            "X-Goog-FieldMask": "originIndex,destinationIndex,duration,condition",
        }
        try:
            r = await self.client.post(MATRIX_URL, json=body, headers=headers)
            r.raise_for_status()
            return r.json()
        except (httpx.HTTPError, ValueError) as e:
            raise ProviderError(str(e)) from e
