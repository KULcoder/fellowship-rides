"""HTTP API. Everything except /api/health and /api/public/* needs the coordinator code."""

import json
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.api.auth import require_code
from app.config import Settings, get_settings
from app.domain.evaluate import evaluate
from app.domain.week import planning_week, roll_to, week_id_of

from app.domain.models import Draft, EventKind, Location, Plan, Problem, Route
from app.public import PublicPlan, to_public
from app.routing.google import GoogleProvider
from app.routing.matrix import TimeMatrix, build_matrix
from app.routing.provider import FakeProvider, ProviderError, TravelTimeProvider
from app.solver.solve import _best_insert, solve
from app.solver.week import solve_week
from app.signups import Signup, export_url, parse_signups
from app.store.db import Db

PUBLISH_KEEP = timedelta(days=2)


@lru_cache
def _provider(kind: str, key: str) -> TravelTimeProvider:
    return FakeProvider() if kind == "fake" else GoogleProvider(key)


def get_provider(settings: Settings = Depends(get_settings)) -> TravelTimeProvider:
    return _provider(settings.provider, settings.google_server_key)


@lru_cache
def _db(path: str) -> Db:
    return Db(path)


def get_db(settings: Settings = Depends(get_settings)) -> Db:
    return _db(settings.db_path)


async def get_sheet_text(settings: Settings = Depends(get_settings)) -> str:
    """CSV of the signup sheet. The link stays on the server; browsers never see it."""
    if not settings.signup_sheet_url:
        raise HTTPException(status_code=404, detail="还没有设置报名表链接")
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as c:
            r = await c.get(export_url(settings.signup_sheet_url))
            r.raise_for_status()
            return r.content.decode("utf-8-sig")
    except (httpx.HTTPError, ValueError) as e:
        raise HTTPException(status_code=502, detail="无法读取报名表，请确认表格仍然是“知道链接的人可查看”") from e


def get_now() -> datetime:
    """Injectable clock (tests move it across the weekly reset)."""
    return datetime.now(timezone.utc)


class GeocodeIn(BaseModel):
    address: str


class SolveIn(BaseModel):
    problem: Problem
    fixed_routes: list[Route] = []
    avoid_driver_ids: list[str] = []  # rest these drivers if others can cover


class EvaluateIn(BaseModel):
    problem: Problem
    routes: list[Route]


class MoveOptionsIn(EvaluateIn):
    request_id: str


class MoveOption(BaseModel):
    driver_id: str
    delta_detour_min: float
    new_hard_violations: int
    new_soft_violations: int
    request_ids: list[str]  # that car's pickup order with the student inserted at the best spot


class RoutePath(BaseModel):
    driver_id: str
    polyline: str | None


class PublishIn(BaseModel):
    problem: Problem
    plan: Plan


class PublishOut(BaseModel):
    token: str


private = APIRouter(prefix="/api", dependencies=[Depends(require_code)])
public = APIRouter(prefix="/api")


async def _matrix(problem: Problem, provider: TravelTimeProvider, db: Db) -> TimeMatrix:
    return await build_matrix(provider, problem, cache=db)


@private.post("/geocode", response_model=Location)
async def geocode(body: GeocodeIn, provider: TravelTimeProvider = Depends(get_provider)) -> Location:
    return await provider.geocode(body.address)


@private.post("/solve", response_model=Plan)
async def solve_plan(
    body: SolveIn,
    provider: TravelTimeProvider = Depends(get_provider),
    db: Db = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Plan:
    m = await _matrix(body.problem, provider, db)
    return await run_in_threadpool(
        solve, body.problem, m, body.fixed_routes, settings.solve_time_limit_s, set(body.avoid_driver_ids)
    )


class SolveWeekIn(BaseModel):
    bible_study: SolveIn
    sunday_service: SolveIn


class SolveWeekOut(BaseModel):
    bible_study: Plan
    sunday_service: Plan
    shared_drivers: int  # people driving on both days


@private.post("/solve-week", response_model=SolveWeekOut)
async def solve_both_days(
    body: SolveWeekIn,
    provider: TravelTimeProvider = Depends(get_provider),
    db: Db = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SolveWeekOut:
    """Both activities at once, resting drivers on the other day where possible."""
    sat, sun = body.bible_study, body.sunday_service
    m_sat = await _matrix(sat.problem, provider, db)
    m_sun = await _matrix(sun.problem, provider, db)
    week = await run_in_threadpool(
        solve_week, sat.problem, m_sat, sun.problem, m_sun, sat.fixed_routes, sun.fixed_routes,
        min(settings.solve_time_limit_s, 0.7),
    )
    return SolveWeekOut(bible_study=week.saturday, sunday_service=week.sunday, shared_drivers=week.shared_drivers)


@private.post("/evaluate", response_model=Plan)
async def evaluate_plan(
    body: EvaluateIn, provider: TravelTimeProvider = Depends(get_provider), db: Db = Depends(get_db)
) -> Plan:
    m = await _matrix(body.problem, provider, db)
    return evaluate(body.problem, body.routes, m)


@private.post("/move-options", response_model=list[MoveOption])
async def move_options(
    body: MoveOptionsIn, provider: TravelTimeProvider = Depends(get_provider), db: Db = Depends(get_db)
) -> list[MoveOption]:
    """For each other car: extra detour and that car's violations if the student moved there."""
    m = await _matrix(body.problem, provider, db)
    rid = body.request_id
    driver_ids = [d.id for d in body.problem.drivers]
    given = {r.driver_id: r for r in body.routes}
    base_routes = [given.get(d, Route(driver_id=d)) for d in driver_ids]
    stripped = [r.model_copy(update={"request_ids": [x for x in r.request_ids if x != rid]}) for r in base_routes]
    before = {r.driver_id: r for r in evaluate(body.problem, stripped, m).routes}
    out = []
    for r in stripped:
        if any(rid in b.request_ids for b in base_routes if b.driver_id == r.driver_id):
            continue  # already in this car
        if not m.has(r.driver_id) or not m.has(rid):
            continue
        ids = _best_insert(body.problem, m, r.driver_id, r.request_ids, rid)
        trial = [x.model_copy(update={"request_ids": ids}) if x.driver_id == r.driver_id else x for x in stripped]
        plan = evaluate(body.problem, trial, m)
        after = next(x for x in plan.routes if x.driver_id == r.driver_id)
        mine = [v for v in plan.violations if v.driver_id == r.driver_id]
        out.append(MoveOption(
            driver_id=r.driver_id,
            delta_detour_min=round(after.detour_min - before[r.driver_id].detour_min, 1),
            new_hard_violations=sum(v.severity == "hard" for v in mine),
            new_soft_violations=sum(v.severity == "soft" for v in mine),
            request_ids=ids,
        ))
    return out


@private.post("/publish", response_model=PublishOut)
async def publish(body: PublishIn, db: Db = Depends(get_db)) -> PublishOut:
    pub = to_public(body.problem, body.plan)
    token = db.upsert_published(
        body.problem.event.id, secrets.token_urlsafe(12), pub.model_dump_json(),
        body.problem.event.starts_at + PUBLISH_KEEP,
    )
    return PublishOut(token=token)


@public.get("/public/{token}", response_model=PublicPlan)
async def get_public(token: str, db: Db = Depends(get_db)) -> PublicPlan:
    raw = db.get_published(token)
    if raw is None:
        raise HTTPException(status_code=404, detail="方案不存在或已过期")
    return PublicPlan.model_validate_json(raw)


@private.get("/auth-check")
async def auth_check() -> dict[str, bool]:
    return {"ok": True}


@private.post("/route-paths", response_model=list[RoutePath])
async def route_paths(
    body: EvaluateIn, provider: TravelTimeProvider = Depends(get_provider), db: Db = Depends(get_db)
) -> list[RoutePath]:
    """Road geometry per used car (home → pickups → destination); cached by the exact point sequence."""
    p = body.problem
    req = {r.id: r for r in p.requests}
    drivers = {d.id: d for d in p.drivers}
    dest = p.event.destination
    out = []
    for r in body.routes:
        d = drivers.get(r.driver_id)
        if not d or not r.request_ids or not d.start.usable or not dest.usable:
            continue
        stops = [req[i].pickup for i in r.request_ids if i in req and req[i].pickup.usable]
        points = [(d.start.lat, d.start.lng), *[(s.lat, s.lng) for s in stops], (dest.lat, dest.lng)]
        key = "|".join(f"{a:.5f},{b:.5f}" for a, b in points)
        line = db.get_path(key)
        if line is None:
            try:
                line = await provider.route_path(points)
            except ProviderError:
                line = None
            if line:
                db.put_path(key, line)
        out.append(RoutePath(driver_id=r.driver_id, polyline=line))
    return out


class StoredDraft(BaseModel):
    version: int
    draft: Draft


class SaveDraftIn(BaseModel):
    base_version: int
    draft: Draft


class SaveDraftOut(BaseModel):
    version: int


class WeekOut(BaseModel):
    id: str
    saturday: str
    sunday: str
    resets_at: str


@private.get("/week", response_model=WeekOut)
async def get_week(now: datetime = Depends(get_now)) -> WeekOut:
    w = planning_week(now)
    return WeekOut(id=w.id, saturday=w.saturday.isoformat(), sunday=w.sunday.isoformat(), resets_at=w.resets_at.isoformat())


def _current_drafts(db: Db, now: datetime) -> dict[str, StoredDraft]:
    """Stored drafts, rolling any from a past week into the current one (bumps the version)."""
    week = planning_week(now)
    out: dict[str, StoredDraft] = {}
    for kind, (version, payload) in db.get_drafts().items():
        draft = Draft.model_validate_json(payload)
        if week_id_of(draft) != week.id:
            rolled = roll_to(draft, week)
            ok, new_version, _ = db.save_draft(kind, version, rolled.model_dump_json(), week.id)
            if ok:
                draft, version = rolled, new_version
            else:  # someone rolled it concurrently; read theirs
                version, payload = db.get_drafts()[kind]
                draft = Draft.model_validate_json(payload)
        out[kind] = StoredDraft(version=version, draft=draft)
    return out


@private.get("/drafts", response_model=dict[EventKind, StoredDraft])
async def get_drafts(db: Db = Depends(get_db), now: datetime = Depends(get_now)) -> dict[str, StoredDraft]:
    return _current_drafts(db, now)


@private.put("/drafts/{kind}", response_model=SaveDraftOut, responses={409: {"description": "Someone saved a newer version"}})
async def save_draft(kind: EventKind, body: SaveDraftIn, db: Db = Depends(get_db), now: datetime = Depends(get_now)) -> SaveDraftOut:
    current = _current_drafts(db, now)
    week = planning_week(now)
    if week_id_of(body.draft) != week.id:
        # A device still holding last week's draft: hand it this week's instead.
        cur = current.get(kind)
        raise HTTPException(status_code=409, detail={"version": cur.version if cur else 0, "draft": cur.draft.model_dump(mode="json") if cur else None})
    ok, version, stored = db.save_draft(kind, body.base_version, body.draft.model_dump_json(), week.id)
    if not ok:
        raise HTTPException(
            status_code=409,
            detail={"version": version, "draft": json.loads(stored) if stored else None},
        )
    return SaveDraftOut(version=version)


@private.get("/signups", response_model=list[Signup])
async def signups(sheet: str = Depends(get_sheet_text), now: datetime = Depends(get_now)) -> list[Signup]:
    """This week's ride signups from the form responses sheet (latest response per person)."""
    try:
        return parse_signups(sheet, now)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
