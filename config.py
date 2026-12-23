"""Central configuration and tuning constants for WPM LAB."""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

# Load local .env if present (ignored in Git; Render uses dashboard env vars)
load_dotenv(BASE_DIR / ".env")

# MySQL settings: use MYSQL_URL (or DATABASE_URL) OR the individual MYSQL_* values
MYSQL_URL = (os.environ.get("MYSQL_URL") or os.environ.get("DATABASE_URL") or "").strip()
MYSQL_HOST = os.environ.get("MYSQL_HOST", "localhost").strip()
MYSQL_PORT = int(os.environ.get("MYSQL_PORT", "3306"))
MYSQL_USER = os.environ.get("MYSQL_USER", "root").strip()
MYSQL_PASSWORD = os.environ.get("MYSQL_PASSWORD", "")
MYSQL_DATABASE = os.environ.get("MYSQL_DATABASE", "wpm_lab").strip()
MYSQL_SSL = os.environ.get("MYSQL_SSL", "").strip().lower() in ("1", "true", "yes", "required")

MAX_PLAYERS = 5
COUNTDOWN = 1.8              # seconds between "start" and GO
LOBBY_AUTOSTART = 10.0       # public rooms: seconds after the 2nd player joins
FULL_AUTOSTART = 3.0         # public rooms: seconds once the room is full
AFTER_FIRST_FINISH = 25.0    # others get this long once somebody has finished
RACE_MAX = 240.0             # hard cap for a race
MAX_CPS = 28.0               # max believable characters per second (~340 wpm)
PASSAGE_WORDS = 25
MAX_ROOMS = 300
MAX_CONNECTIONS = 1000
MSG_LIMIT = 4000             # bytes per message
RATE_PER_SEC = 40            # messages per second per connection
CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"
ALLOWED_ORIGINS = {o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()}
PORT = int(os.environ.get("PORT", "8000"))
