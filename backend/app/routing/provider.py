"""Travel-time provider interface and a deterministic fake for tests / local dev."""

import hashlib
import math
from datetime import datetime
from typing import Protocol

from app.domain.models import Location

LatLng = tuple[float, float]


class ProviderError(Exception):
    """The map service failed (network, quota, bad response)."""


class TravelTimeProvider(Protocol):
    async def geocode(self, address: str) -> Location: ...

    async def matrix(
        self, origins: list[LatLng], destinations: list[LatLng], depart_at: datetime
    ) -> list[list[int]]:
        """Driving seconds, indexed [origin][destination]."""
        ...

    async def route_path(self, points: list[LatLng]) -> str | None:
        """Encoded polyline along roads through the points in order (None if no route)."""
        ...


def haversine_km(a: LatLng, b: LatLng) -> float:
    lat1, lng1, lat2, lng2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


class FakeProvider:
    """Straight-line distance × 1.4 at 40 km/h. Geocodes from a dict or a stable hash."""

    def __init__(self, places: dict[str, LatLng] | None = None, center: LatLng = (32.8323, -117.1530)):
        self.places = places or {}
        self.center = center
        self.matrix_calls = 0

    async def geocode(self, address: str) -> Location:
        if address in self.places:
            lat, lng = self.places[address]
            return Location(address=address, lat=lat, lng=lng, status="ok")
        if "?" in address:
            return Location(address=address, status="needs_review")
        digest = hashlib.sha256(address.encode()).digest()
        # Offset within roughly ±0.13° (~15 km) of the centre, deterministic per address.
        dlat = (digest[0] / 255 - 0.5) * 0.26
        dlng = (digest[1] / 255 - 0.5) * 0.26
        return Location(address=address, lat=self.center[0] + dlat, lng=self.center[1] + dlng, status="ok")

    async def matrix(
        self, origins: list[LatLng], destinations: list[LatLng], depart_at: datetime
    ) -> list[list[int]]:
        self.matrix_calls += 1
        return [[round(haversine_km(o, d) * 1.4 / 40 * 3600) for d in destinations] for o in origins]

    async def route_path(self, points: list[LatLng]) -> str | None:
        return None  # the map falls back to straight segments
