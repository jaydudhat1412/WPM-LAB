# WPM LAB

A typing site with:

- **Practice** – timed tests (15 / 30 / 60 / 120 s), live WPM and accuracy, results graph, personal-best badge
- **Daily goal + streak** – pick 5 / 10 / 15 / 30 minutes a day; the streak counts days you hit it
- **Text add-ons** – optional capitals, numbers and punctuation (off by default = lowercase words only)
- **Sound toggle** – small synthesized key clicks and chimes (off by default, nothing to download)
- **Race the bots** – climb a cliff against four bots tuned to your recent average speed
- **Online races** – up to 5 real people at once: quick race, or a private room with a 4-letter code
- **History** – everything saved in your browser

## Files

| File | What it is |
| --- | --- |
| `main.py` | Python FastAPI entry point: mounts `/static`, serves routes, and runs uvicorn. |
| `config.py` | Central configuration and race tuning constants. |
| `race_manager.py` | Live multiplayer race rooms and WebSocket handler (`/ws`). |
| `routes/pages.py` | HTTP routes for `/` and `/health`. |
| `words.py` | Word lists the server uses to make race passages. |
| `static/` | Modular frontend (`index.html`, `css/styles.css`, and ES modules in `js/`). |
| `build_static.py` | Builds standalone `./dist` static site with injected backend WebSocket URL. |
| `tests/test_server.py` | Smoke and integration tests for routes, WebSocket rooms, and static build. |
| `requirements.txt` | Python packages. |

## Run it on your laptop

You need Python 3.9 or newer.

```bash
pip install -r requirements.txt
python main.py
```

*(On Windows, you can also just double-click `run.bat` to launch the server and open your browser automatically).*

Open <http://localhost:8000>. Practice, bot races, streaks and sounds work right away.
Online races work too, because the page is being served by the same server.

To try online mode alone, open the site in two browser windows, make a private room in one
and join it with the code in the other. To play with friends on the same Wi-Fi, give them
`http://<your-laptop-ip>:8000`.

To test the standalone static build locally (`dist/`), run `python build_static.py --backend localhost:8000`
and serve `dist/` over HTTP (ES modules require an HTTP server rather than `file://`).

## Put it on the internet (instant load + online races)

`render.yaml` deploys WPM LAB as **two Render services** so visitors never see Render's 30-second cold-start wake-up screen when opening the website:

1. **`wpm-lab` (Render Static Site, free, always on)**: built with `python build_static.py` into `dist/` so Practice, Bot Races, and History open instantaneously.
2. **`wpm-lab-api` (Python Web Service, free)**: runs `uvicorn main:app --host 0.0.0.0 --port $PORT` solely for live **Online** multiplayer rooms (`/ws`) and `/health` background wakeup.

To deploy with Render Blueprints:

1. Push this repository to GitHub.
2. On Render, click **New → Blueprint** and connect the repository (Render reads `render.yaml` and links `wpm-lab` to `wpm-lab-api` automatically).
3. Share the **`wpm-lab` Static Site URL** (not the `-api` URL).

Notes:

- If you instead configure a Render **Static Site** manually in the dashboard, set Build Command to `python build_static.py` with env var `BACKEND_HOST=<your-api-service>.onrender.com` and Publish Directory to `dist`.
- When someone opens the Static Site, the browser silently pings `wpm-lab-api/health` in the background so the multiplayer server starts waking up while they practice.
- Rooms live in memory. If the API server sleeps or restarts, active rooms reset (history and streaks are stored in each person's browser).
- Optional: set `ALLOWED_ORIGINS=https://your-static-site.onrender.com` on `wpm-lab-api` to restrict WebSocket connections to your frontend origin.

## How online races stay fair

The server picks the passage, checks that each player's progress is humanly possible (about
340 WPM maximum), measures every finish time itself and decides the ranking. The browser
only reports what was typed.

## Tuning

At the top of `config.py`: `MAX_PLAYERS`, `LOBBY_AUTOSTART` (seconds before a public room starts),
`PASSAGE_WORDS`, `AFTER_FIRST_FINISH` (how long the others get once someone finishes).
