"""Manual check against the real Google APIs.

Usage: uv run python -m app.scripts.smoke "6601 Convoy Ct, San Diego, CA 92111" "9500 Gilman Dr, La Jolla, CA 92093"
Prints each geocoded point and the driving minutes from the first to the others.
"""

import asyncio
import sys
from datetime import datetime, timedelta, timezone

from app.config import get_settings
from app.routing.google import GoogleProvider


async def main(addresses: list[str]) -> None:
    key = get_settings().google_server_key
    if not key:
        sys.exit("GOOGLE_SERVER_KEY 未设置（backend/.env）")
    gp = GoogleProvider(key)
    locs = [await gp.geocode(a) for a in addresses]
    for loc in locs:
        print(f"{loc.status:13} {loc.lat}, {loc.lng}  {loc.address}")
    pts = [(loc.lat, loc.lng) for loc in locs if loc.lat is not None]
    if len(pts) >= 2:
        depart = datetime.now(timezone.utc) + timedelta(days=1)
        rows = await gp.matrix(pts[:1], pts[1:], depart)
        for loc, sec in zip(locs[1:], rows[0]):
            print(f"{locs[0].address} → {loc.address}: {sec / 60:.1f} 分钟")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:] or ["6601 Convoy Ct, San Diego, CA 92111", "9500 Gilman Dr, La Jolla, CA 92093"]))
