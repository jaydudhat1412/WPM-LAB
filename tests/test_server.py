"""Smoke and integration tests for WPM LAB server, MySQL API layer, and static assets."""
import sys
from contextlib import contextmanager
from pathlib import Path

import pymysql
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from build_static import build_static, normalize_ws_url  # noqa: E402
import config  # noqa: E402
import db  # noqa: E402
from main import app  # noqa: E402

client = TestClient(app)


class FakeMySQLStore:
    """In-memory fake simulating PyMySQL DictCursor behavior for API unit tests."""

    def __init__(self):
        self.users = {}
        self.sessions = {}
        self.messages = []
        self._user_seq = 0
        self._msg_seq = 0

    def cursor(self):
        return FakeMySQLCursor(self)


class FakeMySQLCursor:
    def __init__(self, store: FakeMySQLStore):
        self.store = store
        self._row = None
        self.lastrowid = None

    def execute(self, sql: str, params=()):
        assert "?" not in sql, f"Found SQLite placeholder '?' in MySQL query: {sql}"
        norm = " ".join(sql.strip().split())
        if norm.startswith("SELECT id FROM users WHERE email = %s"):
            row = self.store.users.get(params[0])
            self._row = {"id": row["id"]} if row else None
        elif norm.startswith("INSERT INTO users"):
            name, email, pw_salt, pw_hash, created_at = params
            if email in self.store.users:
                raise pymysql.err.IntegrityError(1062, "Duplicate entry")
            self.store._user_seq += 1
            self.lastrowid = self.store._user_seq
            self.store.users[email] = {
                "id": self.lastrowid,
                "name": name,
                "email": email,
                "pw_salt": pw_salt,
                "pw_hash": pw_hash,
                "created_at": created_at,
            }
            self._row = None
        elif norm.startswith("SELECT * FROM users WHERE email = %s"):
            row = self.store.users.get(params[0])
            self._row = dict(row) if row else None
        elif norm.startswith("INSERT INTO sessions"):
            token_hash, user_id, created_at = params
            self.store.sessions[token_hash] = {"user_id": user_id, "created_at": created_at}
            self._row = None
        elif "FROM sessions s JOIN users u" in norm:
            sess = self.store.sessions.get(params[0])
            if not sess:
                self._row = None
            else:
                user = next((u for u in self.store.users.values() if u["id"] == sess["user_id"]), None)
                self._row = (
                    {k: user[k] for k in ("id", "name", "email", "created_at")} if user else None
                )
        elif norm.startswith("DELETE FROM sessions WHERE token_hash = %s"):
            self.store.sessions.pop(params[0], None)
            self._row = None
        elif norm.startswith("INSERT INTO contact_messages"):
            name, email, topic, message, created_at = params
            self.store._msg_seq += 1
            self.lastrowid = self.store._msg_seq
            self.store.messages.append(
                {
                    "id": self.lastrowid,
                    "name": name,
                    "email": email,
                    "topic": topic,
                    "message": message,
                    "created_at": created_at,
                }
            )
            self._row = None
        else:
            raise AssertionError(f"Unhandled SQL query in FakeMySQLCursor: {norm}")

    def fetchone(self):
        return self._row


def test_index_serves_html_with_server_flag():
    resp = client.get("/")
    assert resp.status_code == 200
    assert '<meta name="tp-server" content="on">' in resp.text
    assert "/static/css/styles.css" in resp.text
    assert "/static/js/main.js" in resp.text
    assert "bootstrap@5.3.3" in resp.text
    assert "tailwindcss" not in resp.text.lower()
    for view_id in ("view-home", "view-test", "view-race", "view-online", "view-history", "view-contact", "view-login"):
        assert f'id="{view_id}"' in resp.text


def test_health_endpoint():
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "*"
    data = resp.json()
    assert data["ok"] is True
    assert isinstance(data["rooms"], int)
    assert isinstance(data["connections"], int)


def test_static_assets_are_served():
    for path in (
        "/static/css/styles.css",
        "/static/js/main.js",
        "/static/js/api.js",
        "/static/js/home.js",
        "/static/js/contact.js",
        "/static/js/auth.js",
        "/static/js/utils.js",
        "/static/js/storage.js",
        "/static/js/sound.js",
        "/static/js/words.js",
        "/static/js/typer.js",
        "/static/js/cliff.js",
        "/static/js/charts.js",
        "/static/js/practice.js",
        "/static/js/botRace.js",
        "/static/js/onlineRace.js",
        "/static/js/historyView.js",
        "/static/images/hero-typing.svg",
        "/static/images/hero-typing.jpg",
        "/static/images/slide-bot-race.svg",
        "/static/images/slide-bot-race.jpg",
        "/static/images/slide-online.svg",
        "/static/images/slide-online.jpg",
        "/static/images/mode-practice.svg",
        "/static/images/mode-practice.jpg",
        "/static/images/mode-bot-race.svg",
        "/static/images/mode-bot-race.jpg",
        "/static/images/mode-online.svg",
        "/static/images/mode-online.jpg",
        "/static/images/contact-banner.jpg",
        "/static/images/login-art.jpg",
    ):
        resp = client.get(path)
        assert resp.status_code == 200, f"Expected 200 for {path}, got {resp.status_code}"


def test_mysql_config_parsing(monkeypatch):
    monkeypatch.setattr(config, "MYSQL_URL", "mysql://wpmuser:p%40ssword@db.example.com:3307/wpmdb?ssl-mode=REQUIRED")
    monkeypatch.setattr(config, "MYSQL_SSL", False)
    cfg = db.get_mysql_config()
    assert cfg["host"] == "db.example.com"
    assert cfg["port"] == 3307
    assert cfg["user"] == "wpmuser"
    assert cfg["password"] == "p@ssword"
    assert cfg["database"] == "wpmdb"
    assert "ssl" in cfg

    monkeypatch.setattr(config, "MYSQL_URL", "")
    monkeypatch.setattr(config, "MYSQL_HOST", "127.0.0.1")
    monkeypatch.setattr(config, "MYSQL_PORT", 3306)
    monkeypatch.setattr(config, "MYSQL_USER", "root")
    monkeypatch.setattr(config, "MYSQL_PASSWORD", "secret")
    monkeypatch.setattr(config, "MYSQL_DATABASE", "wpm_lab")
    cfg_local = db.get_mysql_config()
    assert cfg_local["host"] == "127.0.0.1"
    assert cfg_local["database"] == "wpm_lab"
    assert "ssl" not in cfg_local


def test_auth_and_contact_api(monkeypatch):
    store = FakeMySQLStore()

    @contextmanager
    def fake_cursor():
        yield store.cursor()

    monkeypatch.setattr(db, "init_db", lambda force=False: None)
    monkeypatch.setattr(db, "db_cursor", fake_cursor)

    # Register new account
    reg = client.post(
        "/api/auth/register",
        json={"name": "JayTest", "email": "jay@example.com", "password": "secretpassword"},
    )
    assert reg.status_code == 201
    reg_data = reg.json()
    assert reg_data["ok"] is True
    assert reg_data["user"]["name"] == "JayTest"
    token = reg_data["token"]

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/register",
        json={"name": "Other", "email": "jay@example.com", "password": "secretpassword"},
    )
    assert dup.status_code == 409

    # Authenticated /me succeeds
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "jay@example.com"

    # Bad password rejected
    bad = client.post("/api/auth/login", json={"email": "jay@example.com", "password": "wrong"})
    assert bad.status_code == 401

    # Valid login succeeds
    good = client.post("/api/auth/login", json={"email": "jay@example.com", "password": "secretpassword"})
    assert good.status_code == 200
    assert good.json()["ok"] is True

    # Logout invalidates token
    out = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out.status_code == 200
    me_after = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_after.status_code == 401

    # Contact validation & submission
    bad_msg = client.post(
        "/api/contact",
        json={"name": "Jay", "email": "jay@example.com", "topic": "feedback", "message": "short"},
    )
    assert bad_msg.status_code == 400
    ok_msg = client.post(
        "/api/contact",
        json={"name": "Jay", "email": "jay@example.com", "topic": "feedback", "message": "Awesome typing site and cartoon racers!"},
    )
    assert ok_msg.status_code == 201
    assert ok_msg.json()["ok"] is True
    assert len(store.messages) == 1


def test_mysql_unavailable_returns_503(monkeypatch):
    def fail_init(force=False):
        raise pymysql.err.OperationalError(2003, "Can't connect to MySQL server")

    monkeypatch.setattr(db, "init_db", fail_init)
    resp = client.post(
        "/api/contact",
        json={"name": "Jay", "email": "jay@example.com", "topic": "general", "message": "Testing DB down fallback message"},
    )
    assert resp.status_code == 503
    assert resp.json()["ok"] is False


def test_websocket_private_room_create_and_join():
    with client.websocket_connect("/ws") as ws1:
        welcome1 = ws1.receive_json()
        assert welcome1["type"] == "welcome"

        ws1.send_json({"type": "hello", "name": "HostUser"})
        ws1.send_json({"type": "create"})
        room1 = ws1.receive_json()
        assert room1["type"] == "room"
        assert room1["public"] is False
        assert len(room1["code"]) == 4
        assert len(room1["players"]) == 1

        with client.websocket_connect("/ws") as ws2:
            welcome2 = ws2.receive_json()
            assert welcome2["type"] == "welcome"
            ws2.send_json({"type": "hello", "name": "GuestUser"})
            ws2.send_json({"type": "join", "code": room1["code"]})

            room2 = ws2.receive_json()
            assert room2["type"] == "room"
            assert room2["code"] == room1["code"]
            assert len(room2["players"]) == 2


def test_build_static_injects_backend_ws_url(tmp_path):
    assert normalize_ws_url("wpm-lab-api") == "wss://wpm-lab-api.onrender.com/ws"
    assert normalize_ws_url("wpm-lab-api.onrender.com") == "wss://wpm-lab-api.onrender.com/ws"
    assert normalize_ws_url("https://api.example.com") == "wss://api.example.com/ws"
    assert normalize_ws_url("localhost:8000") == "ws://localhost:8000/ws"

    out = build_static("https://wpm-lab-api.onrender.com", out_dir=tmp_path / "dist")
    index_html = (out / "index.html").read_text(encoding="utf-8")
    assert '<meta name="tp-ws-url" content="wss://wpm-lab-api.onrender.com/ws">' in index_html
    assert 'id="on-server"' not in index_html
    assert (out / "static" / "css" / "styles.css").is_file()
    assert (out / "static" / "js" / "onlineRace.js").is_file()
