"""Smoke and integration tests for WPM LAB server, SQLite API layer, and static assets."""
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from build_static import build_static, normalize_ws_url  # noqa: E402
import config  # noqa: E402
from main import app  # noqa: E402

client = TestClient(app)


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


def test_auth_user_data_and_contact_api(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DB_PATH", tmp_path / "test_wpm.db")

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

    # Unauthenticated user-data routes rejected
    assert client.get("/api/user/data").status_code == 401
    assert client.post("/api/user/history", json={"entry": {"mode": "practice", "wpm": 50}}).status_code == 401
    assert client.delete("/api/user/history").status_code == 401

    # Save & load SQLite history, daily progress, and PB
    save_resp = client.post(
        "/api/user/history",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "entry": {
                "date": 1766643600000,
                "mode": "practice",
                "duration": 60,
                "difficulty": "medium",
                "addons": "",
                "wpm": 64,
                "rawWpm": 68,
                "accuracy": 96,
                "mistakes": 2,
                "consistency": 84,
                "elapsedSeconds": 60,
                "samples": [58, 62, 66],
            },
            "dayKey": "2026-12-27",
            "day": {"s": 60, "t": 1, "m": 0},
            "pbKey": "60|medium|plain",
            "pbWpm": 64,
        },
    )
    assert save_resp.status_code == 201

    # Upsert daily progress & PB with higher values
    save_resp2 = client.post(
        "/api/user/history",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "entry": {
                "date": 1766643900000,
                "mode": "practice",
                "duration": 60,
                "difficulty": "medium",
                "addons": "",
                "wpm": 72,
                "rawWpm": 75,
                "accuracy": 97,
                "mistakes": 1,
                "consistency": 88,
                "elapsedSeconds": 60,
                "samples": [66, 70, 76],
            },
            "dayKey": "2026-12-27",
            "day": {"s": 120, "t": 2, "m": 0},
            "pbKey": "60|medium|plain",
            "pbWpm": 72,
        },
    )
    assert save_resp2.status_code == 201

    data_resp = client.get("/api/user/data", headers={"Authorization": f"Bearer {token}"})
    assert data_resp.status_code == 200
    payload = data_resp.json()
    assert payload["ok"] is True
    assert len(payload["history"]) == 2
    assert payload["history"][-1]["wpm"] == 72
    assert payload["days"]["2026-12-27"]["s"] == 120
    assert payload["days"]["2026-12-27"]["t"] == 2
    assert payload["pbs"]["60|medium|plain"] == 72

    # Clear user history
    del_resp = client.delete("/api/user/history", headers={"Authorization": f"Bearer {token}"})
    assert del_resp.status_code == 200
    after_del = client.get("/api/user/data", headers={"Authorization": f"Bearer {token}"}).json()
    assert after_del["history"] == []
    assert after_del["pbs"]["60|medium|plain"] == 72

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
