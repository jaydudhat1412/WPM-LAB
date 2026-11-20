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
| `index.html` | The whole front end (HTML + Tailwind + JavaScript). No build step. |
| `main.py` | Python server (FastAPI): serves `index.html` and runs the live race rooms on `/ws`. |
| `words.py` | Word lists the server uses to make race passages. |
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

**Opening `index.html` directly** (double-click) works for everything except online races. For
those, start `python main.py` and, under *Online → Server settings*, make sure the address is
`ws://localhost:8000/ws`.

## Put it on the internet (so anyone can race)

Any host that can run a Python web process works. On Render (free tier):

1. Push this folder to a GitHub repository.
2. New → **Web Service**, connect the repository.
3. Build command: `pip install -r requirements.txt`
4. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`

Share the URL Render gives you. Notes:

- The free tier goes to sleep when idle; the first visit after a pause takes about 30 seconds.
- Rooms live in memory. If the server restarts, current rooms disappear (nothing else is lost,
  history and streaks are stored in each person's browser).
- Use `https` – the page then connects with `wss://` automatically.
- Optional: set the environment variable `ALLOWED_ORIGINS=https://your-site.example` to refuse
  connections from other websites.

## How online races stay fair

The server picks the passage, checks that each player's progress is humanly possible (about
340 WPM maximum), measures every finish time itself and decides the ranking. The browser
only reports what was typed.

## Tuning

At the top of `main.py`: `MAX_PLAYERS`, `LOBBY_AUTOSTART` (seconds before a public room starts),
`PASSAGE_WORDS`, `AFTER_FIRST_FINISH` (how long the others get once someone finishes).
