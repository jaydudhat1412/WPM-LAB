"""REST API routes for authentication (register/login/logout/me) and contact messages."""
import hashlib
import hmac
import re
import secrets
import sqlite3
import time
from pathlib import Path

from fastapi import APIRouter, Header, Request
from fastapi.responses import JSONResponse

import config

router = APIRouter(prefix="/api")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VALID_TOPICS = {"general", "bug", "feature", "feedback", "multiplayer"}


def _get_conn() -> sqlite3.Connection:
    db_path = Path(config.DB_PATH)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create SQLite tables if they do not exist."""
    with _get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                pw_salt TEXT NOT NULL,
                pw_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at INTEGER NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS contact_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                topic TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            """
        )


def _hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return salt.hex(), digest.hex()


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _clean_display_name(raw: str) -> str:
    return re.sub(r"[^A-Za-z0-9 _-]", "", str(raw or "")).strip()[:14]


def _extract_bearer(authorization: str | None) -> str:
    if not authorization:
        return ""
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return ""


def _create_session(conn: sqlite3.Connection, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute(
        "INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)",
        (_hash_token(token), user_id, int(time.time())),
    )
    return token


def _user_dict(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "created_at": row["created_at"],
    }


init_db()


@router.post("/auth/register")
async def register(request: Request):
    """Create a new user account and issue a session token."""
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse({"ok": False, "error": "Invalid JSON body."}, status_code=400)

    name = _clean_display_name(payload.get("name", ""))
    email = str(payload.get("email", "")).strip().lower()
    password = str(payload.get("password", ""))

    if len(name) < 2:
        return JSONResponse({"ok": False, "error": "Display name must be at least 2 characters."}, status_code=400)
    if not EMAIL_RE.match(email) or len(email) > 120:
        return JSONResponse({"ok": False, "error": "Please enter a valid email address."}, status_code=400)
    if len(password) < 6 or len(password) > 128:
        return JSONResponse({"ok": False, "error": "Password must be at least 6 characters."}, status_code=400)

    salt_hex, pw_hash = _hash_password(password)
    now = int(time.time())

    init_db()
    with _get_conn() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            return JSONResponse({"ok": False, "error": "An account with this email already exists."}, status_code=409)

        cur = conn.execute(
            "INSERT INTO users (name, email, pw_salt, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)",
            (name, email, salt_hex, pw_hash, now),
        )
        user_id = cur.lastrowid
        token = _create_session(conn, user_id)

    return JSONResponse(
        {
            "ok": True,
            "token": token,
            "user": {"id": user_id, "name": name, "email": email, "created_at": now},
        },
        status_code=201,
    )


@router.post("/auth/login")
async def login(request: Request):
    """Verify user credentials and issue a fresh session token."""
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse({"ok": False, "error": "Invalid JSON body."}, status_code=400)

    email = str(payload.get("email", "")).strip().lower()
    password = str(payload.get("password", ""))

    if not email or not password:
        return JSONResponse({"ok": False, "error": "Email and password are required."}, status_code=400)

    init_db()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not row:
            return JSONResponse({"ok": False, "error": "Incorrect email or password."}, status_code=401)

        _, expected_hash = _hash_password(password, row["pw_salt"])
        if not hmac.compare_digest(expected_hash, row["pw_hash"]):
            return JSONResponse({"ok": False, "error": "Incorrect email or password."}, status_code=401)

        token = _create_session(conn, row["id"])

    return JSONResponse({"ok": True, "token": token, "user": _user_dict(row)})


@router.get("/auth/me")
async def auth_me(authorization: str | None = Header(default=None)):
    """Return the authenticated user for the provided Bearer token."""
    token = _extract_bearer(authorization)
    if not token:
        return JSONResponse({"ok": False, "error": "Not signed in."}, status_code=401)

    init_db()
    with _get_conn() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.name, u.email, u.created_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ?
            """,
            (_hash_token(token),),
        ).fetchone()

    if not row:
        return JSONResponse({"ok": False, "error": "Session expired or invalid."}, status_code=401)

    return JSONResponse({"ok": True, "user": _user_dict(row)})


@router.post("/auth/logout")
async def logout(authorization: str | None = Header(default=None)):
    """Invalidate the current session token."""
    token = _extract_bearer(authorization)
    if token:
        init_db()
        with _get_conn() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_token(token),))
    return JSONResponse({"ok": True})


@router.post("/contact")
async def submit_contact(request: Request):
    """Validate and save a Contact Us submission."""
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse({"ok": False, "error": "Invalid JSON body."}, status_code=400)

    name = str(payload.get("name", "")).strip()[:80]
    email = str(payload.get("email", "")).strip().lower()
    topic = str(payload.get("topic", "general")).strip().lower()
    message = str(payload.get("message", "")).strip()[:2000]

    if len(name) < 2:
        return JSONResponse({"ok": False, "error": "Please enter your name."}, status_code=400)
    if not EMAIL_RE.match(email) or len(email) > 120:
        return JSONResponse({"ok": False, "error": "Please enter a valid email address."}, status_code=400)
    if topic not in VALID_TOPICS:
        topic = "general"
    if len(message) < 10:
        return JSONResponse({"ok": False, "error": "Message must be at least 10 characters long."}, status_code=400)

    now = int(time.time())
    init_db()
    with _get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO contact_messages (name, email, topic, message, created_at) VALUES (?, ?, ?, ?, ?)",
            (name, email, topic, message, now),
        )
        msg_id = cur.lastrowid

    return JSONResponse(
        {
            "ok": True,
            "id": msg_id,
            "message": "Thanks for reaching out! Your message has been saved.",
        },
        status_code=201,
    )
