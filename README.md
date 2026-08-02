# SnapCal 📸🥗

A mobile-first calorie tracking app in the style of Cal AI. Open the app, the
camera pops up, snap your food, and AI (OpenAI vision) estimates the calories
and macros. A daily progress ring fills up as you eat toward your goal.

## Features

- **Camera-first**: the rear camera opens the moment you launch the app.
- **Snapchat-style captions**: after taking a photo, tap it to type extra
  details ("no dressing", "large portion") — the AI uses them to improve its
  estimate.
- **AI food recognition**: photos are analyzed by OpenAI (`gpt-4o-mini` vision)
  and turned into a dish name + calories, protein, carbs, and fat.
- **Daily progress ring**: set your calorie goal once; every day the ring
  resets and completes as you hit your goal. Shown right after you log a meal,
  along with everything you've eaten today.
- **No account needed**: your goal and food log are stored on your phone
  (browser localStorage) and reset daily.

## Deploy to Vercel

1. Push this repo to GitHub (already done if you're reading this there).
2. Go to [vercel.com/new](https://vercel.com/new) and import this repository.
   - If you're deploying from a branch instead of `main`, after the first
     deploy go to **Settings → Git** or just open the branch's deployment
     from the **Deployments** tab and hit **Promote to Production**.
3. In the import screen (or later under **Settings → Environment Variables**),
   add:
   - `OPENAI_API_KEY` = your OpenAI API key from
     [platform.openai.com/api-keys](https://platform.openai.com/api-keys)
4. Deploy. Open the URL on your phone.

**Tip:** on iPhone, open the site in Safari → Share → **Add to Home Screen**.
It launches full-screen like a native app, straight into the camera.

> The camera requires HTTPS — Vercel URLs are HTTPS by default, so it just
> works there. On first use your phone will ask for camera permission once.

## Run locally

```bash
npm install
cp .env.example .env.local   # then paste your real OpenAI key into .env.local
npm run dev
```

Open http://localhost:3000. (On a phone on your local network the camera won't
start over plain HTTP — deploy to Vercel to test the full camera flow.)

## How it works

- `app/page.js` — the whole mobile UI: goal setup → live camera → photo
  preview with tap-to-caption → daily dashboard (progress ring + today's food).
- `app/api/analyze/route.js` — Vercel serverless function that sends the photo
  and your caption to OpenAI and returns structured nutrition JSON. Your API
  key lives only on the server, never in the browser.
- Data storage: `localStorage`, keyed by date, so the log automatically
  resets each day while your goal is remembered forever.

---

# Chess Coach ♟️

A second app lives in this repo at **`/chess`**: a full chess game against an
adjustable engine that teaches you while you play. No accounts, no API keys, no
dependencies — the rules engine, the opponent and the coach are all plain
JavaScript running in your browser.

It assumes you already know how the pieces move, and focuses on the things that
actually cost club players games.

## What the coach does

- **Grades every move you play** — Brilliant, Best, Excellent, Good, Book,
  Inaccuracy, Mistake or Blunder — by searching the position before your move
  and comparing your choice against every alternative.
- **Explains mistakes in plain English**, not just an evaluation number:
  "Your knight on f7 can just be taken: Black plays Kxf7 and wins a piece",
  "You missed fxg4: there was free material on g4", "g4 allows mate in 1".
- **Blunder guard** (on by default): when a move loses material or walks into
  something, it stops the clock and offers to take it back so you can find a
  better one. Turn it off for an honest game.
- **Names your opening** and tells you the idea behind it while you are still
  in book.
- **Show threats** flags every piece of yours that can be captured right now —
  training wheels for the blunder-check habit.
- **Hints in two stages**: first which piece to look at, then the whole move.
- **Tells you when the opponent slips**, without saying what to play: "they
  just left something loose around e5".
- **End-of-game report**: accuracy, average centipawn loss, blunder/mistake
  counts, and one or two lessons picked from the mistakes you actually made.

## Progression

Finishing games earns XP (more for winning, playing accurately, avoiding
blunders and beating higher levels), which moves you through ten ranks, each
with a focus to work on. After three games the coach suggests moving up or
down a level based on your recent accuracy, results and blunder count.
Progress lives in `localStorage`, so it is per-browser and private.

Six opponent levels run from *Beginner* (searches one ply, hangs pieces often)
to *Merciless* (six plies, no deliberate errors).

## How it works

- `app/chess/lib/engine.js` — 0x88 board, full legal move generation including
  castling, en passant and promotion, SAN, FEN, Zobrist keys, and draw
  detection (stalemate, fifty-move, threefold repetition, insufficient
  material). Verified with perft against the six standard test positions.
- `app/chess/lib/evaluate.js` — material, piece-square tables, pawn structure,
  mobility, king safety, tapered for the endgame.
- `app/chess/lib/search.js` — alpha-beta with quiescence, transposition table,
  killer/history move ordering and static exchange evaluation. Written as a
  generator so the search can hand control back to the browser between root
  moves and never freeze the board.
- `app/chess/lib/coach.js` — grading thresholds, threat and fork detection, the
  explanation writer, lessons, ranks and XP.
- `app/chess/lib/openings.js` — a small book used only to name your opening.
- `app/chess/lib/useCoachGame.js` — game state, engine turns, blunder guard,
  hints, take-backs and progression.
- `app/chess/page.js` — the board and coaching panels.

Run it with `npm run dev` and open http://localhost:3000/chess.
