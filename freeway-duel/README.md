# SLIPSTREAM — Freeway Duel

A 3D lane-splitting duel built on Three.js. You and your partner cut through live traffic
for a two-minute round, door to door — whoever covers more road wins. **One crash and the round is over.**

**Play:** open `index.html` in a browser (keep `three.min.js` next to it). No build step, no server.

## Controls

| Key | Action |
| --- | --- |
| W | Gas — no rev limiter, it keeps pulling past 250 mph |
| Space | Brake (strong — you will need it before corners) |
| A / D | Steer |
| L-Shift + steer | Drift — more corner grip, bleeds speed, pays style cash |
| (lift off gas) | Regenerative/engine braking — gradual slow-down |
| S | Nitro |
| Esc | Quit round · M mute · B autopilot showcase |

## Courses

Pick your run from the map — every course is a fixed seed, so the roads are the same
every night and can be learned:

- **The Freeway** — four wide lanes, heavy traffic, long pulls. Payout ×1.
- **Harbor Loop** — container canyons, medium bends, night air. ×1.2
- **Downtown Ring** — corners keep coming, so does traffic. ×1.4
- **Canyon Run** — two lanes cut into rock, and the other lane has oncoming headlights
  in it. Passing there pays quadruple near-miss money. ×1.7

## The loop

- A ladder of 10 rivals, each faster, braver in corners, and less willing to wait.
- Wins pay a course-multiplied purse plus margin bonus; near misses and drifts pay cash
  and refill nitro. Upgrades: Power, Launch, Grip, Nitro — five levels each.
- Everything persists in localStorage.

## Under the hood

- Track-space physics: courses are curvature-defined ribbons; cars live in
  (distance-along-road, lateral-offset). Cornering is a grip budget — v²·curvature beyond
  grip washes the car toward the wall, and steering spends the same budget, so past the
  limit you brake or drift, there is no third option. Walls scrape below ~115 mph and
  wreck above it.
- No top-speed cap: acceleration = min(aMax, power/v) − drag·v² — the pull tapers but
  never stops.
- Extruded-silhouette car bodies with clearcoat paint, PMREM environment reflections,
  chrome rims, mirrors, plates, spoilers; sedan/SUV/semi traffic variants.
- Traffic AI (car-following, signalled merges that respect the racers), rival AI with
  stopping-distance braking, corner-speed planning, and rank-scaled rubber-banding.
- Headless-verified with Playwright: 8-round soak across all courses with zero unfair
  wrecks, flat-out-without-braking provably crashes, regen/brake curves measured.
  `window.__slip.tick(n)` is the deterministic fast-forward hook.
