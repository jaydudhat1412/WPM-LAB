"""Build the standalone static frontend into ./dist for instant static hosting."""
import argparse
import os
import shutil
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DIST_DIR = BASE_DIR / "dist"


def normalize_ws_url(raw: str) -> str:
    """Convert a host or http(s)/ws(s) URL into a normalized WebSocket /ws endpoint."""
    u = raw.strip()
    if not u:
        return ""
    if u.startswith("https://"):
        u = "wss://" + u[len("https://"):]
    elif u.startswith("http://"):
        u = "ws://" + u[len("http://"):]
    elif not u.startswith(("ws://", "wss://")):
        scheme = "ws://" if u.startswith(("localhost", "127.0.0.1")) else "wss://"
        u = scheme + u
    scheme, rest = u.split("://", 1)
    host_part, *tail = rest.split("/", 1)
    host_only = host_part.split(":", 1)[0]
    if "." not in host_only and host_only not in ("localhost", "127.0.0.1"):
        host_part = f"{host_only}.onrender.com" + (f":{host_part.split(':', 1)[1]}" if ":" in host_part else "")
        rest = host_part + (f"/{tail[0]}" if tail else "")
        u = f"{scheme}://{rest}"
    u = u.rstrip("/")
    if not u.endswith("/ws"):
        u += "/ws"
    return u


def build_static(backend: str = "", out_dir: Path = DIST_DIR) -> Path:
    """Copy static assets into out_dir and inject the configured backend WebSocket URL."""
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    shutil.copytree(
        STATIC_DIR,
        out_dir / "static",
        ignore=shutil.ignore_patterns("index.html"),
    )

    html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
    ws_url = normalize_ws_url(backend)
    if ws_url:
        html = html.replace(
            '<meta name="tp-ws-url" content="">',
            f'<meta name="tp-ws-url" content="{ws_url}">',
        )
    (out_dir / "index.html").write_text(html, encoding="utf-8")
    return out_dir


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build static frontend into ./dist")
    parser.add_argument(
        "--backend",
        default=os.environ.get("BACKEND_URL") or os.environ.get("BACKEND_HOST") or "",
        help="Backend host or URL for online races (e.g. wpm-lab-api.onrender.com)",
    )
    args = parser.parse_args()
    dest = build_static(args.backend)
    print(f"Built static site in {dest}" + (f" (ws={normalize_ws_url(args.backend)})" if args.backend else ""))
