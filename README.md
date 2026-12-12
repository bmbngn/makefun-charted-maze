# makefun-charted-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/bmbngn/makefun-charted-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/bmbngn/makefun-charted-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**CHARTED — Atlas of the Shifting Maze**: a complete maze game for the
desktop browser. **36 seeded charts across 6 worlds** (Verdant Hedge, Coral
Sunken, Amber Dunes, Ember Vault, Aurora Frost, Amethyst Deep), each world
ending at a **boss Warden's gate** barred by three seals, and **6 modes**
that re-rule the same atlas: Expedition, Time Trial, Fog of War, Keys &
Gates, Warden Chase and Endless Atlas.

Every run is **timed and step-counted** against par, and your **charted map
fills in as you explore** — the minimap lights up corridor by corridor with
your dotted trail, the percentage climbing as you go. The glowing **EXIT**
arch is marked from anywhere, a compass arrow orbits you toward it, and the
route there is a decision: gems hide in dead ends (+100), colour-matched
keys open locked gates, compasses reveal the true route, swift boots and
aegis shields change what a wrong turn costs, portals link distant corners,
thorn traps slow you, and hooded **wardens patrol and hunt by pathfinding**
— break their pursuit in the loops the braided maze gives you. Boss Wardens
enrage with every seal you take, ringed in red, faster each time.

Four maze generators rotate through the atlas (recursive backtracker, Prim,
Kruskal, Eller), each braided so dead ends become escape routes. Progress,
stars and best times persist in localStorage. Sound is synthesized live with
WebAudio — no audio files, no libraries, no network requests.

## Play it

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` in desktop Chrome. Move with arrows / WASD, click
any cell to pathfind and walk there, swipe on touch. `P` pause, `R` restart,
`M` sound. On the atlas screen, arrows pick world and chart, `Tab` cycles
the mode, `Enter` embarks.

## Hand in / check

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22.18+, standard library only. Copies `game/` and `screenshots/` to
`out/` and writes `out/dossier.json` with the vendored make.fun library.
Screenshots are real 1280×800 renders of `?shot=cover|atlas|boss|win`
(see `shots.json`), each a staged state of the game's own code.

## Source layout

- `game/src/maze.js` — four seeded generators, braiding, BFS pathfinding
- `game/src/worlds.js` — six worlds, thirty-six level recipes, six modes
- `game/src/entities.js` — keys/gates, seals, gems, traps, portals, wardens
- `game/src/state.js` — run rules: clock, steps, hearts, score, stars, map
- `game/src/render.js` — atlas-style canvas: board, minimap, HUD, overlays
- `game/src/input.js` — keyboard, mouse click-to-walk, touch swipe
- `game/src/audio.js` — WebAudio synth sound effects
- `game/src/shots.js` — deterministic screenshot states
- `game/src/main.js` — screens, frame loop, progress saving

All art, names, text and code are original for this entry; the only vendored
file is make.fun's own `vendor/makefun-game.ts` dossier library. MIT licensed.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
