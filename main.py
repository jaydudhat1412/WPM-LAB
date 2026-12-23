"""
WPM LAB - application entry point.

Serves the static frontend, API routes, and live multiplayer WebSocket (/ws).
Run it with:   python main.py      then open http://localhost:8000
"""
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import pymysql
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

import db
from config import ALLOWED_ORIGINS, PORT, STATIC_DIR
from race_manager import router as race_router
from routes.api import router as api_router
from routes.pages import router as pages_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        db.init_db()
        print("[MySQL] Connected and schema ready.")
    except pymysql.MySQLError as exc:
        print(f"[MySQL] Warning: database not ready ({exc}). Practice & online races still work.")
    yield


app = FastAPI(title="WPM LAB", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(ALLOWED_ORIGINS) if ALLOWED_ORIGINS else ["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def disable_static_cache(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.include_router(pages_router)
app.include_router(api_router)
app.include_router(race_router)


if __name__ == "__main__":
    import uvicorn

    url = f"http://localhost:{PORT}"
    print("\n" + "=" * 54)
    print("  WPM LAB Server Ready!")
    print(f"  Open in your browser:  {url}")
    print("  (Note: Windows browsers cannot open 0.0.0.0)")
    print("=" * 54 + "\n")

    if not os.environ.get("RENDER") and not os.environ.get("PORT"):
        try:
            import threading
            import webbrowser

            threading.Timer(1.0, lambda: webbrowser.open(url)).start()
        except Exception:
            pass

    uvicorn.run(app, host="0.0.0.0", port=PORT)
