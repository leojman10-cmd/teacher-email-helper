# Email My Teacher

A tiny tool that turns "I don't know how to phrase this" into a natural-sounding
email a student can send to their teacher. Generation is powered by a free Groq
API key, so there's no card needed to get it running.

## Setup

1. Get a free API key at https://console.groq.com (no credit card required).
2. Copy `.env.example` to `.env` and fill in:
   - `GROQ_API_KEY` — your Groq key
   - `ADMIN_SECRET` — pick your own password, used to issue access codes
3. Install dependencies:
   ```
   npm install
   ```
4. Run it:
   ```
   npm start
   ```
5. Open http://localhost:3000

## How credits/codes work

`codes.json` maps an access code to how many emails it can still generate.
There's a `FREEBIE-TRY-IT` code with 3 free credits for testing.

When someone pays you (e.g. via Venmo), issue them a code:
```
curl -X POST http://localhost:3000/api/admin/add-code \
  -H "Content-Type: application/json" \
  -d '{"secret": "YOUR_ADMIN_SECRET", "code": "ASH-7K2", "credits": 10}'
```
Pick a unique code per buyer (or per batch of friends), tell them the code,
they type it into the form. Each generation uses 1 credit.

## Deploying so people outside your house can use it

Right now this only runs on your own laptop (`localhost`). To actually sell it
at school, deploy it somewhere free like Render or Railway (or Vercel with a
small adjustment for serverless functions), set the same environment
variables there, and share the live URL instead of localhost.

## A note on using this honestly

This tool helps with *how* to say something, not *what actually happened*.
It works best — and keeps the person using it out of trouble — when the facts
they enter are true.
