from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    google_server_key: str = ""
    coordinator_code: str = ""
    db_path: str = "data/rides.db"
    provider: Literal["google", "fake"] = "google"
    tz: str = "America/Los_Angeles"
    default_destination: str = "6601 Convoy Ct, San Diego, CA 92111"
    default_start_bible_study: str = "18:30"
    default_start_sunday: str = "09:30"
    frontend_dist: str = "../frontend/dist"
    solve_time_limit_s: float = 3.0
    signup_sheet_url: str = ""  # Google Sheet of form responses ("anyone with link can view"); server-side only


@lru_cache
def get_settings() -> Settings:
    return Settings()
