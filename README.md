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
