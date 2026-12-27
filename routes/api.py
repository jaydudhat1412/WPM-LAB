"""REST API routes for authentication, user typing stats, and contact messages (SQLite)."""
import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time

from fastapi import APIRouter, Header, Request
from fastapi.responses import JSONResponse

import db

router = APIRouter(prefix="/api")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DAY_KEY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
VALID_TOPICS = {"general", "bug", "feature", "feedback", "multiplayer"}
VALID_MODES = {"practice", "race", "online"}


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


def _create_session(cur: sqlite3.Cursor, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    cur.execute(
        "INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)",
        (_hash_token(token), user_id, int(time.time())),
    )
    return token


def _user_dict(row: dict) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "created_at": row["created_at"],
    }


def _db_error_response() -> JSONResponse:
    return JSONResponse(
        {"ok": False, "error": "SQLite database error. Please try again."},
        status_code=500,
    )


def _require_user(cur: sqlite3.Cursor, authorization: str | None) -> dict | None:
    token = _extract_bearer(authorization)
    if not token:
        return None
    cur.execute(
        """
        SELECT u.id, u.name, u.email, u.created_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (_hash_token(token),),
    )
    return cur.fetchone()


def _clamp_int(val, lo: int = 0, hi: int = 1_000_000, default: int = 0) -> int:
    try:
        n = int(round(float(val)))
    except Exception:
        return default
    return max(lo, min(hi, n))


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

    try:
        db.init_db()
        with db.db_cursor() as cur:
            cur.execute("SELECT id FROM users WHERE email = ?", (email,))
            if cur.fetchone():
                return JSONResponse({"ok": False, "error": "An account with this email already exists."}, status_code=409)

            cur.execute(
                "INSERT INTO users (name, email, pw_salt, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                (name, email, salt_hex, pw_hash, now),
            )
            user_id = cur.lastrowid
            token = _create_session(cur, user_id)
    except sqlite3.IntegrityError:
        return JSONResponse({"ok": False, "error": "An account with this email already exists."}, status_code=409)
    except sqlite3.Error:
        return _db_error_response()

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

    try:
        db.init_db()
        with db.db_cursor() as cur:
            cur.execute("SELECT * FROM users WHERE email = ?", (email,))
            row = cur.fetchone()
            if not row:
                return JSONResponse({"ok": False, "error": "Incorrect email or password."}, status_code=401)

            _, expected_hash = _hash_password(password, row["pw_salt"])
            if not hmac.compare_digest(expected_hash, row["pw_hash"]):
                return JSONResponse({"ok": False, "error": "Incorrect email or password."}, status_code=401)

            token = _create_session(cur, row["id"])
    except sqlite3.Error:
        return _db_error_response()

    return JSONResponse({"ok": True, "token": token, "user": _user_dict(row)})


@router.get("/auth/me")
async def auth_me(authorization: str | None = Header(default=None)):
    """Return the authenticated user for the provided Bearer token."""
    if not _extract_bearer(authorization):
        return JSONResponse({"ok": False, "error": "Not signed in."}, status_code=401)

    try:
        db.init_db()
        with db.db_cursor() as cur:
            row = _require_user(cur, authorization)
    except sqlite3.Error:
        return _db_error_response()

    if not row:
        return JSONResponse({"ok": False, "error": "Session expired or invalid."}, status_code=401)

    return JSONResponse({"ok": True, "user": _user_dict(row)})


@router.post("/auth/logout")
async def logout(authorization: str | None = Header(default=None)):
    """Invalidate the current session token."""
    token = _extract_bearer(authorization)
    if token:
        try:
            db.init_db()
            with db.db_cursor() as cur:
                cur.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_token(token),))
        except sqlite3.Error:
            return _db_error_response()
    return JSONResponse({"ok": True})


@router.get("/user/data")
async def get_user_data(authorization: str | None = Header(default=None)):
    """Fetch history, daily progress, and personal bests for the authenticated SQLite user."""
    if not _extract_bearer(authorization):
        return JSONResponse({"ok": False, "error": "Not signed in."}, status_code=401)

    try:
        db.init_db()
        with db.db_cursor() as cur:
            user = _require_user(cur, authorization)
            if not user:
                return JSONResponse({"ok": False, "error": "Session expired or invalid."}, status_code=401)

            uid = user["id"]
            cur.execute(
                """
                SELECT mode, duration, difficulty, addons, wpm, raw_wpm, accuracy,
                       mistakes, consistency, elapsed_seconds, place, players,
                       samples_json, created_at
                FROM typing_history
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT 50
                """,
                (uid,),
            )
            hist_rows = list(cur.fetchall() or [])
            hist_rows.reverse()

            history = []
            for r in hist_rows:
                try:
                    samples = json.loads(r["samples_json"]) if r.get("samples_json") else []
                    if not isinstance(samples, list):
                        samples = []
                except Exception:
                    samples = []
                history.append(
                    {
                        "date": int(r["created_at"]),
                        "mode": r["mode"],
                        "duration": int(r["duration"]),
                        "difficulty": r["difficulty"],
                        "addons": r["addons"] or "",
                        "wpm": int(r["wpm"]),
                        "rawWpm": int(r["raw_wpm"]),
                        "accuracy": int(r["accuracy"]),
                        "mistakes": int(r["mistakes"]),
                        "consistency": int(r["consistency"]) if r.get("consistency") is not None else None,
                        "elapsedSeconds": int(r["elapsed_seconds"]),
                        "place": int(r["place"]) if r.get("place") is not None else None,
                        "players": int(r["players"]) if r.get("players") is not None else None,
                        "samples": samples,
                    }
                )

            cur.execute(
                "SELECT day_key, seconds, tests_count, goal_met FROM daily_progress WHERE user_id = ?",
                (uid,),
            )
            days = {
                r["day_key"]: {
                    "s": int(r["seconds"]),
                    "t": int(r["tests_count"]),
                    "m": 1 if r["goal_met"] else 0,
                }
                for r in (cur.fetchall() or [])
            }

            cur.execute("SELECT pb_key, wpm FROM personal_bests WHERE user_id = ?", (uid,))
            pbs = {r["pb_key"]: int(r["wpm"]) for r in (cur.fetchall() or [])}
    except sqlite3.Error:
        return _db_error_response()

    return JSONResponse({"ok": True, "history": history, "days": days, "pbs": pbs})


@router.post("/user/history")
async def save_user_history(request: Request, authorization: str | None = Header(default=None)):
    """Save a completed test/race entry plus updated daily goal & PB for the signed-in user."""
    if not _extract_bearer(authorization):
        return JSONResponse({"ok": False, "error": "Not signed in."}, status_code=401)

    try:
        payload = await request.json()
    except Exception:
        return JSONResponse({"ok": False, "error": "Invalid JSON body."}, status_code=400)

    entry = payload.get("entry") if isinstance(payload.get("entry"), dict) else {}
    mode = str(entry.get("mode", "practice")).strip().lower()
    if mode not in VALID_MODES:
        mode = "practice"

    difficulty = str(entry.get("difficulty", "medium")).strip().lower()[:16] or "medium"
    addons = re.sub(r"[^a-z]", "", str(entry.get("addons", "")).lower())[:8]
    duration = _clamp_int(entry.get("duration"), 0, 3600)
    wpm = _clamp_int(entry.get("wpm"), 0, 400)
    raw_wpm = _clamp_int(entry.get("rawWpm"), 0, 400)
    accuracy = _clamp_int(entry.get("accuracy"), 0, 100, 100)
    mistakes = _clamp_int(entry.get("mistakes"), 0, 10000)
    consistency = (
        _clamp_int(entry.get("consistency"), 0, 100)
        if entry.get("consistency") is not None
        else None
    )
    elapsed_seconds = _clamp_int(entry.get("elapsedSeconds", duration), 0, 3600)
    place = _clamp_int(entry.get("place"), 1, 20) if entry.get("place") is not None else None
    players = _clamp_int(entry.get("players"), 1, 20) if entry.get("players") is not None else None
    created_at = _clamp_int(entry.get("date"), 1_000_000_000_000, 9_999_999_999_999, int(time.time() * 1000))
    raw_samples = entry.get("samples") if isinstance(entry.get("samples"), list) else []
    clean_samples = [_clamp_int(v, 0, 400) for v in raw_samples[:240]]
    samples_json = json.dumps(clean_samples)

    day_key = str(payload.get("dayKey", "")).strip()
    day_data = payload.get("day") if isinstance(payload.get("day"), dict) else None
    pb_key = str(payload.get("pbKey", "")).strip()[:64]
    pb_wpm = _clamp_int(payload.get("pbWpm"), 0, 400)

    try:
        db.init_db()
        with db.db_cursor() as cur:
            user = _require_user(cur, authorization)
            if not user:
                return JSONResponse({"ok": False, "error": "Session expired or invalid."}, status_code=401)

            uid = user["id"]
            cur.execute(
                """
                INSERT INTO typing_history (
                    user_id, mode, duration, difficulty, addons, wpm, raw_wpm,
                    accuracy, mistakes, consistency, elapsed_seconds, place,
                    players, samples_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid, mode, duration, difficulty, addons, wpm, raw_wpm,
                    accuracy, mistakes, consistency, elapsed_seconds, place,
                    players, samples_json, created_at,
                ),
            )
            row_id = cur.lastrowid

            if DAY_KEY_RE.match(day_key) and day_data is not None:
                day_sec = _clamp_int(day_data.get("s"), 0, 86400)
                day_cnt = _clamp_int(day_data.get("t"), 0, 10000)
                day_met = 1 if day_data.get("m") else 0
                cur.execute(
                    """
                    INSERT INTO daily_progress (user_id, day_key, seconds, tests_count, goal_met)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(user_id, day_key) DO UPDATE SET
                        seconds = MAX(seconds, excluded.seconds),
                        tests_count = MAX(tests_count, excluded.tests_count),
                        goal_met = MAX(goal_met, excluded.goal_met)
                    """,
                    (uid, day_key, day_sec, day_cnt, day_met),
                )

            if pb_key and pb_wpm > 0:
                cur.execute(
                    """
                    INSERT INTO personal_bests (user_id, pb_key, wpm, updated_at)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(user_id, pb_key) DO UPDATE SET
                        wpm = MAX(wpm, excluded.wpm),
                        updated_at = CASE WHEN excluded.wpm >= wpm THEN excluded.updated_at ELSE updated_at END
                    """,
                    (uid, pb_key, pb_wpm, created_at),
                )
    except sqlite3.Error:
        return _db_error_response()

    return JSONResponse({"ok": True, "id": row_id}, status_code=201)


@router.delete("/user/history")
async def delete_user_history(authorization: str | None = Header(default=None)):
    """Delete saved typing history for the authenticated user."""
    if not _extract_bearer(authorization):
        return JSONResponse({"ok": False, "error": "Not signed in."}, status_code=401)

    try:
        db.init_db()
        with db.db_cursor() as cur:
            user = _require_user(cur, authorization)
            if not user:
                return JSONResponse({"ok": False, "error": "Session expired or invalid."}, status_code=401)
            cur.execute("DELETE FROM typing_history WHERE user_id = ?", (user["id"],))
    except sqlite3.Error:
        return _db_error_response()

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
    try:
        db.init_db()
        with db.db_cursor() as cur:
            cur.execute(
                "INSERT INTO contact_messages (name, email, topic, message, created_at) VALUES (?, ?, ?, ?, ?)",
                (name, email, topic, message, now),
            )
            msg_id = cur.lastrowid
    except sqlite3.Error:
        return _db_error_response()

    return JSONResponse(
        {
            "ok": True,
            "id": msg_id,
            "message": "Thanks for reaching out! Your message has been saved.",
        },
        status_code=201,
    )
