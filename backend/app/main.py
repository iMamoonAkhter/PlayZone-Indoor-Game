import logging
import threading

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi.errors import RateLimitExceeded

from .config import get_settings
from .limiter import limiter
from .routers import admin, public
from .services.kb import kb_index

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
settings = get_settings()

app = FastAPI(title="Play Zone API", version="1.0.0")
app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
def rate_limited(request: Request, exc: RateLimitExceeded):
    return JSONResponse({"detail": "Too many requests - please wait a minute and try again."}, status_code=429)


app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(public.router)
app.include_router(admin.router)
# Only public images (hero / gallery) are served statically. Payment screenshots are admin-only.
app.mount("/uploads/public", StaticFiles(directory=settings.upload_dir / "public"), name="uploads")


@app.on_event("startup")
def warm_index():
    def _load():
        try:
            if not kb_index.load():
                kb_index.rebuild()
        except Exception as e:  # noqa: BLE001
            logging.getLogger("playzone").warning("knowledge index not ready yet: %s", e)
    threading.Thread(target=_load, daemon=True).start()
