"""SQLite: travel-time cache and published (already de-identified) plans."""

import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.routing.provider import LatLng

CACHE_DAYS = 30


class Db:
    def __init__(self, path: str):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(path, check_same_thread=False)
        self.lock = threading.Lock()
        with self.lock, self.conn:
            self.conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS travel_times (
                  o_lat REAL, o_lng REAL, d_lat REAL, d_lng REAL, bucket TEXT,
                  seconds INTEGER, fetched_at TEXT,
                  PRIMARY KEY (o_lat, o_lng, d_lat, d_lng, bucket));
                CREATE TABLE IF NOT EXISTS route_paths (
                  key TEXT PRIMARY KEY, polyline TEXT, fetched_at TEXT);
                CREATE TABLE IF NOT EXISTS drafts (
                  kind TEXT PRIMARY KEY, version INTEGER, payload TEXT, updated_at TEXT);
                CREATE TABLE IF NOT EXISTS published (
                  token TEXT PRIMARY KEY, event_id TEXT UNIQUE, payload TEXT, expires_at TEXT);
                """
            )
            cols = [r[1] for r in self.conn.execute("PRAGMA table_info(drafts)")]
            if "week" not in cols:  # added 2026-11-26
                self.conn.execute("ALTER TABLE drafts ADD COLUMN week TEXT")

    def get_times(self, pairs: list[tuple[LatLng, LatLng]], bucket: str) -> dict[tuple[LatLng, LatLng], int]:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=CACHE_DAYS)).isoformat()
        with self.lock:
            rows = self.conn.execute(
                "SELECT o_lat, o_lng, d_lat, d_lng, seconds FROM travel_times WHERE bucket = ? AND fetched_at > ?",
                (bucket, cutoff),
            ).fetchall()
        have = {((a, b), (c, d)): s for a, b, c, d, s in rows}
        return {p: have[p] for p in pairs if p in have}

    def put_times(self, times: dict[tuple[LatLng, LatLng], int], bucket: str) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self.lock, self.conn:
            self.conn.executemany(
                "INSERT OR REPLACE INTO travel_times VALUES (?, ?, ?, ?, ?, ?, ?)",
                [(o[0], o[1], d[0], d[1], bucket, s, now) for (o, d), s in times.items()],
            )

    def get_path(self, key: str) -> str | None:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=CACHE_DAYS)).isoformat()
        with self.lock:
            row = self.conn.execute(
                "SELECT polyline FROM route_paths WHERE key = ? AND fetched_at > ?", (key, cutoff)
            ).fetchone()
        return row[0] if row else None

    def put_path(self, key: str, polyline: str) -> None:
        with self.lock, self.conn:
            self.conn.execute(
                "INSERT OR REPLACE INTO route_paths VALUES (?, ?, ?)",
                (key, polyline, datetime.now(timezone.utc).isoformat()),
            )

    def get_drafts(self) -> dict[str, tuple[int, str]]:
        with self.lock:
            rows = self.conn.execute("SELECT kind, version, payload FROM drafts").fetchall()
        return {k: (v, p) for k, v, p in rows}

    def save_draft(self, kind: str, base_version: int, payload: str, week: str | None = None) -> tuple[bool, int, str | None]:
        """Optimistic save: succeeds only if the stored version still equals base_version.
        Returns (saved, version, current payload when rejected)."""
        with self.lock, self.conn:
            row = self.conn.execute("SELECT version, payload FROM drafts WHERE kind = ?", (kind,)).fetchone()
            current = row[0] if row else 0
            if current != base_version:
                return False, current, row[1] if row else None
            self.conn.execute(
                "INSERT OR REPLACE INTO drafts (kind, version, payload, updated_at, week) VALUES (?, ?, ?, ?, ?)",
                (kind, current + 1, payload, datetime.now(timezone.utc).isoformat(), week),
            )
            return True, current + 1, None

    def upsert_published(self, event_id: str, token: str, payload: str, expires_at: datetime) -> str:
        """Store a public plan; an event keeps its first token across re-publishes."""
        with self.lock, self.conn:
            row = self.conn.execute("SELECT token FROM published WHERE event_id = ?", (event_id,)).fetchone()
            if row:
                token = row[0]
            self.conn.execute(
                "INSERT OR REPLACE INTO published VALUES (?, ?, ?, ?)",
                (token, event_id, payload, expires_at.astimezone(timezone.utc).isoformat()),
            )
        return token

    def get_published(self, token: str, now: datetime | None = None) -> str | None:
        now = now or datetime.now(timezone.utc)
        with self.lock:
            row = self.conn.execute(
                "SELECT payload FROM published WHERE token = ? AND expires_at > ?",
                (token, now.astimezone(timezone.utc).isoformat()),
            ).fetchone()
        return row[0] if row else None

    def purge_expired(self, now: datetime | None = None) -> None:
        now = now or datetime.now(timezone.utc)
        with self.lock, self.conn:
            self.conn.execute("DELETE FROM published WHERE expires_at <= ?", (now.astimezone(timezone.utc).isoformat(),))
