"""HTTP page and health routes."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse, JSONResponse

from config import STATIC_DIR
from race_manager import get_health_snapshot

router = APIRouter()


@router.get("/health")
async def health():
    """Return server health and active room/connection counts."""
    return JSONResponse(
        get_health_snapshot(),
        headers={"Access-Control-Allow-Origin": "*"},
    )


@router.get("/", response_class=HTMLResponse)
async def index():
    """Serve the single-page frontend with server-connected WebSocket flag enabled."""
    html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
    return html.replace('<meta name="tp-server" content="off">', '<meta name="tp-server" content="on">')
