"""Live multiplayer race rooms and WebSocket handler."""
import asyncio
import json
import os
import random
import re
import time

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from config import (
    AFTER_FIRST_FINISH,
    ALLOWED_ORIGINS,
    CODE_LETTERS,
    COUNTDOWN,
    FULL_AUTOSTART,
    LOBBY_AUTOSTART,
    MAX_CONNECTIONS,
    MAX_CPS,
    MAX_PLAYERS,
    MAX_ROOMS,
    MSG_LIMIT,
    PASSAGE_WORDS,
    RACE_MAX,
    RATE_PER_SEC,
)
from words import make_text

router = APIRouter()
rooms: dict[str, "Room"] = {}
connections = 0


def get_health_snapshot() -> dict:
    """Return live server room and connection counts."""
    return {"ok": True, "rooms": len(rooms), "connections": connections}


def clean_name(raw) -> str:
    """Sanitize a player display name to safe characters and max length."""
    name = re.sub(r"[^A-Za-z0-9 _-]", "", str(raw or "")).strip()[:14]
    return name or f"Player{random.randint(100, 999)}"


class Player:
    """Represents a connected WebSocket player and their current race state."""

    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.id = os.urandom(4).hex()
        self.name = f"Player{random.randint(100, 999)}"
        self.room: "Room | None" = None
        self.reset_race()
        self.tokens = float(RATE_PER_SEC)
        self.token_time = time.monotonic()

    def reset_race(self):
        self.pos = 0
        self.finished = False
        self.finish_time = 0.0
        self.wpm = 0
        self.accuracy = 100
        self.place = 0

    def allow(self) -> bool:
        now = time.monotonic()
        self.tokens = min(RATE_PER_SEC, self.tokens + (now - self.token_time) * RATE_PER_SEC)
        self.token_time = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True

    async def send(self, msg: dict):
        try:
            await asyncio.wait_for(self.ws.send_text(json.dumps(msg)), timeout=3)
        except Exception:
            pass  # a dead or slow connection is cleaned up by its own receive loop


class Room:
    """Manages lobby, countdown, active racing, anti-cheat checks, and standings."""

    def __init__(self, code: str, public: bool):
        self.code = code
        self.public = public
        self.players: dict[str, Player] = {}
        self.host_id = ""
        self.state = "lobby"           # lobby | countdown | racing | finished
        self.text = ""
        self.t0 = 0.0                  # monotonic time of GO
        self.start_task: asyncio.Task | None = None
        self.race_task: asyncio.Task | None = None
        self.starts_at: float | None = None
        self.dirty = False
        self.finish_count = 0

    def snapshot(self) -> list[dict]:
        return [
            {"id": p.id, "name": p.name, "pos": p.pos, "finished": p.finished, "place": p.place, "wpm": p.wpm}
            for p in self.players.values()
        ]

    async def broadcast(self, msg: dict):
        await asyncio.gather(*(p.send(msg) for p in list(self.players.values())), return_exceptions=True)

    async def send_room(self):
        starts_in = None
        if self.starts_at is not None:
            starts_in = max(0, int((self.starts_at - time.monotonic()) * 1000))
        await self.broadcast({
            "type": "room", "code": self.code, "public": self.public, "host": self.host_id,
            "state": self.state, "max": MAX_PLAYERS, "starts_in": starts_in, "players": self.snapshot(),
        })

    async def add(self, p: Player):
        self.players[p.id] = p
        p.room = self
        p.reset_race()
        if not self.host_id:
            self.host_id = p.id
        self.check_autostart()
        await self.send_room()

    async def remove(self, p: Player):
        self.players.pop(p.id, None)
        p.room = None
        if not self.players:
            self.cancel_tasks()
            rooms.pop(self.code, None)
            return
        if self.host_id == p.id:
            self.host_id = next(iter(self.players))
        if self.state == "lobby":
            self.check_autostart()
        await self.send_room()
        if self.state == "racing":
            self.dirty = True
            await self.maybe_end()

    def cancel_tasks(self):
        for t in (self.start_task, self.race_task):
            if t and not t.done() and t is not asyncio.current_task():
                t.cancel()
        self.start_task = None
        self.race_task = None

    def check_autostart(self):
        """Public rooms start by themselves once there are two or more players."""
        if self.state != "lobby" or not self.public:
            return
        n = len(self.players)
        if n < 2:
            if self.start_task and not self.start_task.done():
                self.start_task.cancel()
            self.start_task = None
            self.starts_at = None
            return
        delay = FULL_AUTOSTART if n >= MAX_PLAYERS else LOBBY_AUTOSTART
        deadline = time.monotonic() + delay
        if self.start_task and not self.start_task.done():
            if self.starts_at is not None and deadline < self.starts_at:
                self.start_task.cancel()
            else:
                return
        self.starts_at = deadline
        self.start_task = asyncio.create_task(self._autostart(delay))

    async def _autostart(self, delay: float):
        try:
            await asyncio.sleep(delay)
        except asyncio.CancelledError:
            return
        self.start_task = None
        self.starts_at = None
        if self.state == "lobby" and len(self.players) >= 2:
            await self.start_race()

    async def start_race(self):
        if self.state != "lobby" or len(self.players) < 2:
            return
        if self.start_task and not self.start_task.done() and self.start_task is not asyncio.current_task():
            self.start_task.cancel()
        self.start_task = None
        self.starts_at = None
        self.state = "countdown"
        self.finish_count = 0
        self.text = make_text(PASSAGE_WORDS)
        for p in self.players.values():
            p.reset_race()
        self.t0 = time.monotonic() + COUNTDOWN
        await self.broadcast({
            "type": "start", "text": self.text, "countdown_ms": int(COUNTDOWN * 1000),
            "players": self.snapshot(),
        })
        self.race_task = asyncio.create_task(self._run_race())

    async def _run_race(self):
        try:
            await asyncio.sleep(COUNTDOWN)
            self.state = "racing"
            first_finish_at: float | None = None
            while self.state == "racing":
                await asyncio.sleep(0.04)
                if self.dirty:
                    self.dirty = False
                    await self.broadcast({
                        "type": "progress",
                        "p": [[p.id, p.pos, p.finished] for p in self.players.values()],
                    })
                now = time.monotonic()
                elapsed = now - self.t0
                if first_finish_at is None and self.finish_count > 0:
                    first_finish_at = now
                if elapsed >= RACE_MAX or (first_finish_at is not None and now - first_finish_at >= AFTER_FIRST_FINISH):
                    await self.end_race()
                    return
        except asyncio.CancelledError:
            return

    async def maybe_end(self):
        if self.state == "racing" and all(p.finished for p in self.players.values()):
            await self.end_race()

    async def end_race(self):
        if self.state != "racing":
            return
        self.state = "finished"
        ranked = sorted(
            self.players.values(),
            key=lambda p: (not p.finished, p.finish_time if p.finished else 0, -p.pos),
        )
        for i, p in enumerate(ranked, start=1):
            p.place = i
        total = max(1, len(self.text))
        standings = [
            {"id": p.id, "name": p.name, "place": p.place, "wpm": p.wpm, "finished": p.finished,
             "pct": round(p.pos / total * 100)}
            for p in ranked
        ]
        await self.broadcast({"type": "results", "standings": standings})

    async def rematch(self):
        if self.state != "finished":
            return
        self.cancel_tasks()
        self.state = "lobby"
        self.text = ""
        self.dirty = False
        for p in self.players.values():
            p.reset_race()
        self.check_autostart()
        await self.send_room()

    def on_progress(self, p: Player, pos) -> None:
        if self.state != "racing" or p.finished or not isinstance(pos, int) or isinstance(pos, bool):
            return
        elapsed = time.monotonic() - self.t0
        if elapsed < 0:
            return
        limit = min(len(self.text), int(elapsed * MAX_CPS) + 6)
        pos = max(0, min(pos, limit))
        if pos != p.pos:
            p.pos = pos
            self.dirty = True

    async def on_finish(self, p: Player, typed, accuracy):
        if self.state != "racing" or p.finished:
            return
        elapsed = time.monotonic() - self.t0
        if typed != self.text:
            await p.send({"type": "error", "message": "Finish rejected: text did not match."})
            return
        if elapsed < len(self.text) / MAX_CPS:
            await p.send({"type": "error", "message": "Finish rejected: too fast to be real."})
            return
        p.finished = True
        p.finish_time = elapsed
        p.pos = len(self.text)
        p.wpm = round((len(self.text) / 5) / (elapsed / 60))
        p.accuracy = accuracy if isinstance(accuracy, int) and not isinstance(accuracy, bool) and 0 <= accuracy <= 100 else 100
        self.finish_count += 1
        p.place = self.finish_count
        self.dirty = True
        await self.broadcast({"type": "finished", "id": p.id, "place": p.place, "wpm": p.wpm})
        await self.maybe_end()


def new_code() -> str:
    for _ in range(50):
        code = "".join(random.choice(CODE_LETTERS) for _ in range(4))
        if code not in rooms:
            return code
    raise RuntimeError("no free room code")


def find_public_room() -> "Room | None":
    best = None
    for r in rooms.values():
        if r.public and r.state == "lobby" and len(r.players) < MAX_PLAYERS:
            if best is None or len(r.players) > len(best.players):
                best = r
    return best


async def leave_room(p: Player):
    if p.room:
        await p.room.remove(p)


async def handle(p: Player, msg: dict):
    kind = msg.get("type")
    if kind == "ping":
        await p.send({"type": "pong"})
    elif kind == "hello":
        p.name = clean_name(msg.get("name"))
    elif kind in ("quick", "create", "join"):
        if p.room:
            return
        if kind == "quick":
            room = find_public_room()
            if room is None:
                if len(rooms) >= MAX_ROOMS:
                    await p.send({"type": "error", "message": "Server is busy. Try again in a moment."})
                    return
                room = Room(new_code(), public=True)
                rooms[room.code] = room
        elif kind == "create":
            if len(rooms) >= MAX_ROOMS:
                await p.send({"type": "error", "message": "Server is busy. Try again in a moment."})
                return
            room = Room(new_code(), public=False)
            rooms[room.code] = room
        else:
            code = str(msg.get("code") or "").strip().upper()[:4]
            room = rooms.get(code)
            if room is None:
                await p.send({"type": "error", "message": f"No room with code {code or '????'}."})
                return
            if room.state != "lobby":
                await p.send({"type": "error", "message": "That race has already started."})
                return
            if len(room.players) >= MAX_PLAYERS:
                await p.send({"type": "error", "message": "That room is full."})
                return
        await room.add(p)
    elif kind == "leave":
        await leave_room(p)
        await p.send({"type": "left"})
    elif p.room is None:
        return
    elif kind == "start":
        if p.room.host_id == p.id and p.room.state == "lobby":
            if len(p.room.players) < 2:
                await p.send({"type": "error", "message": "Need at least two players to start."})
            else:
                await p.room.start_race()
    elif kind == "progress":
        p.room.on_progress(p, msg.get("pos"))
    elif kind == "finish":
        await p.room.on_finish(p, msg.get("typed"), msg.get("accuracy"))
    elif kind == "again":
        await p.room.rematch()


@router.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    global connections
    origin = ws.headers.get("origin")
    if ALLOWED_ORIGINS and origin not in ALLOWED_ORIGINS:
        await ws.close(code=1008)
        return
    if connections >= MAX_CONNECTIONS:
        await ws.close(code=1013)
        return
    await ws.accept()
    connections += 1
    player = Player(ws)
    await player.send({"type": "welcome", "id": player.id})
    try:
        while True:
            raw = await ws.receive_text()
            if len(raw) > MSG_LIMIT or not player.allow():
                continue
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if isinstance(msg, dict):
                try:
                    await handle(player, msg)
                except Exception as exc:
                    print("handler error:", repr(exc))
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print("socket error:", repr(exc))
    finally:
        connections -= 1
        await leave_room(player)
