from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import _db, private, public
from app.config import get_settings
from app.routing.provider import ProviderError


@asynccontextmanager
async def lifespan(_: FastAPI):
    _db(get_settings().db_path).purge_expired()
    yield


def create_app(frontend_dist: str | None = None) -> FastAPI:
    app = FastAPI(title="团契接送协调", lifespan=lifespan)

    @app.exception_handler(ProviderError)
    async def provider_error(_: Request, exc: ProviderError) -> JSONResponse:
        return JSONResponse(status_code=502, content={"detail": "地图服务暂时不可用"})

    @app.get("/api/health")
    def health() -> dict[str, bool]:
        return {"ok": True}

    app.include_router(private)
    app.include_router(public)

    dist = Path(frontend_dist if frontend_dist is not None else get_settings().frontend_dist)
    if (dist / "index.html").is_file():
        if (dist / "assets").is_dir():
            app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")
        index = dist / "index.html"

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str) -> FileResponse:
            # Unknown API paths stay JSON 404s; everything else is a client-side route.
            if path.startswith("api/"):
                raise HTTPException(status_code=404, detail="Not Found")
            file = (dist / path).resolve()
            if path and file.is_file() and dist.resolve() in file.parents:
                return FileResponse(file)
            return FileResponse(index)

    return app


app = create_app()
