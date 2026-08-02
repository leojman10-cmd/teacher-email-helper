# GeoDash

A Geometry Dash style rhythm platformer in a single HTML file — no dependencies, no build step.

**Play:** just open `index.html` in a browser (double-click it, or serve the folder with any static server).

## Controls

| Key | Action |
| --- | --- |
| Space / W / ↑ / Click / Tap | Jump — hold to keep jumping, or to fly the ship |
| P | Toggle practice mode (auto checkpoints, respawn where you died) |
| R | Restart attempt |
| Esc | Pause |
| M | Mute music |
| B | Auto-bot showcase (a solver plays the level perfectly) |

## What's inside

- Fixed 60 Hz physics using Geometry Dash's real movement values (10.386 blocks/s speed, authentic jump arc, small hazard hitboxes) with raw keydown input sampling — no jump delay.
- Cube and ship game modes, gravity-flip portals, yellow/pink jump orbs, launch pads, spikes, block platforming, and a pit-of-void orb chain.
- A fully hand-designed ~30 second level across 7 sections, machine-verified to be beatable: the game ships with a BFS solver over the exact physics (`window.__solveLevel()`), and the `?auto=1` bot plays the solved input sequence in real time.
- Procedural WebAudio chiptune soundtrack, death/win sound effects, particles, screen shake, parallax background with section color shifting, progress bar, attempt counter, and best-percent saving via localStorage.
