"""Parse the fellowship's Google Form responses sheet (shared as "anyone with the link can view").

Columns are found by header keywords, so reordering or adding form questions doesn't break it.
Only this planning week's responses count (since the last Sunday 18:00 reset); if someone submits
more than once, their latest response wins.
"""

import csv
import io
import re
from dataclasses import dataclass
from datetime import datetime, timedelta

from pydantic import BaseModel

from app.domain.models import Gender
from app.domain.week import TZ, planning_week

NO_RIDE = ("否", "自己过去", "不需要", "暂不")


class Signup(BaseModel):
    name: str
    contact: str
    gender: Gender | None
    bible_study: str | None  # pickup address if they want a Saturday ride
    sunday_service: str | None  # pickup address if they want a Sunday ride
    submitted_at: datetime


def export_url(sheet_url: str) -> str:
    m = re.search(r"/spreadsheets/d/([A-Za-z0-9_-]+)", sheet_url)
    if not m:
        raise ValueError("报名表链接不是 Google Sheets 链接")
    g = re.search(r"[#&?]gid=(\d+)", sheet_url)
    return f"https://docs.google.com/spreadsheets/d/{m.group(1)}/export?format=csv" + (f"&gid={g.group(1)}" if g else "")


@dataclass
class _Cols:
    ts: int
    name: int
    contact: int
    gender: int | None
    sat: int | None
    sat_addr: int | None
    sun: int | None
    sun_addr: int | None


def _columns(head: list[str]) -> _Cols:
    def find(*words: str) -> int | None:
        return next((i for i, h in enumerate(head) if all(w.lower() in h.lower() for w in words)), None)

    def address_after(i: int | None) -> int | None:
        if i is None:
            return None
        return next((j for j in range(i + 1, len(head)) if "地址" in head[j]), None)

    required = {"Timestamp": find("timestamp"), "名字": find("名字") or find("姓名"), "联系方式": find("联系方式")}
    missing = [k for k, v in required.items() if v is None]
    if missing:
        raise ValueError(f"报名表缺少这些列：{'、'.join(missing)}")
    sat, sun = find("周六", "carpool"), find("周日", "carpool")
    return _Cols(required["Timestamp"], required["名字"], required["联系方式"], find("性别"),
                 sat, address_after(sat), sun, address_after(sun))


def _wants_ride(v: str) -> bool:
    v = v.strip()
    return bool(v) and not any(n in v for n in NO_RIDE)


def _gender(v: str) -> Gender | None:
    v = v.strip().lower()
    if v.startswith("男") or v in ("m", "male"):
        return "M"
    if v.startswith("女") or v in ("f", "female"):
        return "F"
    return None


def _key(contact: str, name: str) -> str:
    digits = re.sub(r"\D", "", contact)
    if len(digits) >= 10:
        return digits[-10:]
    return (contact.strip() or name.strip()).lower()


def parse_signups(csv_text: str, now: datetime) -> list[Signup]:
    rows = list(csv.reader(io.StringIO(csv_text)))
    if not rows:
        return []
    cols = _columns(rows[0])
    week = planning_week(now)
    start = week.resets_at - timedelta(days=7)
    cell = lambda r, i: r[i].strip() if i is not None and i < len(r) else ""  # noqa: E731
    latest: dict[str, Signup] = {}
    for r in rows[1:]:
        try:
            ts = datetime.strptime(cell(r, cols.ts), "%m/%d/%Y %H:%M:%S").replace(tzinfo=TZ)
        except ValueError:
            continue
        if not (start <= ts < week.resets_at) or not cell(r, cols.name):
            continue
        s = Signup(
            name=cell(r, cols.name),
            contact=cell(r, cols.contact),
            gender=_gender(cell(r, cols.gender)),
            # "" = wants a ride but left the address blank (kept so the coordinator can fill it in)
            bible_study=cell(r, cols.sat_addr) if _wants_ride(cell(r, cols.sat)) else None,
            sunday_service=cell(r, cols.sun_addr) if _wants_ride(cell(r, cols.sun)) else None,
            submitted_at=ts,
        )
        k = _key(s.contact, s.name)
        if k not in latest or latest[k].submitted_at <= ts:
            latest[k] = s
    return sorted(latest.values(), key=lambda s: s.submitted_at)
