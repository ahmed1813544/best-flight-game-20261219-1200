# best-flight-game-20261219-1200

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/ahmed1813544/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/ahmed1813544/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Karakoram Courier: a chase-view bush-plane flight game — thread glowing rings through a mountain valley, mind the fuel, and land gently on the far airstrip. Three missions, real stall and landing physics, and a full instrument HUD.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — no build step, no network, plain static files under `game/`.

## How to fly

- **↑ / ↓** — climb / descend
- **← / →** — bank and turn
- **W / S** — throttle up / down
- **1 / 2 / 3** — pick a mission on the title screen, **Enter** to fly
- **R** — restart · **P** — pause · **M** — mute

Fly through every ring in order, watch the fuel gauge, and put her down gently on the far strip: a gentle, centred touchdown scores best.

## Layout

- `game/index.html` — the page; `game/src/` holds the game, one job per file: `config.js` (tuning and missions), `rng.js` (seeded randomness), `input.js` (keyboard and mouse), `world.js` (valley, river, strips, rings), `physics.js` (flight model and sortie rules), `render.js` (projection, terrain, plane, HUD), `sound.js` (engine hum), `shots.js` (screenshot scenes), `main.js` (screens and the game loop).
- `screenshots/` — four real renders of the game in a browser: title, mid-flight, final approach, landed.
- `main.ts` — the entrypoint: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
