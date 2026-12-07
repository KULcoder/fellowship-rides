import secrets

from fastapi import Depends, Header, HTTPException

from app.config import Settings, get_settings


def require_code(
    x_coordinator_code: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> None:
    expected = settings.coordinator_code
    if not expected or not x_coordinator_code or not secrets.compare_digest(x_coordinator_code, expected):
        raise HTTPException(status_code=401, detail="访问码不正确")
