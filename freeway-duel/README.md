# SLIPSTREAM — Freeway Duel

A 3D freeway lane-splitting duel built on Three.js. You and your partner cut through live traffic
for a two-minute round, door to door — whoever covers more road wins. **One crash and the round is over.**

**Play:** open `index.html` in a browser (keep `three.min.js` next to it). No build step, no server needed.

## The loop

- Beat your partner and a faster driver picks you up: a ladder of 10 named rivals (Rook up to
  The Meridian Ghost), each quicker, more aggressive, and willing to thread tighter gaps.
- Wins pay a purse plus a margin bonus; threading past traffic within a door's width pays
  near-miss cash and refills nitro.
- Spend it in the garage: Engine (top speed), Turbo (acceleration), Handling (lane-change
  response), Nitro (boost power and regen) — five levels each, plus paint. The mid-ladder is
  built to be unbeatable in a stock car; upgrades are how you climb.
- Everything persists in localStorage (bank, rank, record, upgrades).

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Throttle |
| S / ↓ | Brake |
| A · D / ← · → | Steer |
| Shift | Nitro |
| Esc | Quit round |
| M | Mute |
| B | Autopilot showcase bot |

Touch works too: hold a side of the screen to steer; throttle is automatic.

## Under the hood

- Real 3D: perspective chase camera with speed-based FOV, directional-light shadow mapping,
  dusk sky dome shader, fog, emissive city skyline, pooled/recycled world geometry for an
  endless freeway.
- Traffic AI: car-following, signalled lane changes, lane-speed discipline. Rival AI plans
  over a lookahead window, scores adjacent lanes, rubber-bands less the higher you climb.
- Procedural WebAudio: engine note tied to speed, wind, horns, near-miss whooshes, crash.
- Headless-verified with Playwright: full bot rounds terminate with correct win/loss/payout,
  the crash path lands on the wreck screen, and a 10-round ladder soak passes
  (`window.__slip.tick(n)` is the deterministic fast-forward hook).
