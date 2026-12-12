// state.js — one run of one chart: the player, the clock, the step
// counter, hearts, score, the charted map, and every rule that turns
// movement into consequences (pickups, gates, traps, portals, warden
// catches, the boss's phases, winning and losing).
//
// The run is timed and counted, as a chart should be: seconds and
// steps are always on the HUD, par comes from the solution length,
// and the star rating rewards a fast, short, gem-rich route.

import { DIRS, canStep, distances, generateMaze, hashSeed, makeRng, shortestPath } from "./maze.js";
import { populate, wardenNextCell } from "./entities.js";
import { endlessRecipe, levelRecipe, parFor } from "./worlds.js";

export const KEY_COLORS = ["#ffb703", "#2fd4c4", "#ff6b9d", "#c084fc"];
const SAVE_KEY = "charted-atlas-progress-v1";

/** Persistent progress: unlocked level, stars and best times per mode. */
export function loadProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* private mode: play without saving */ }
  return { unlocked: 0, stars: {}, best: {}, endlessBest: 0 };
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch { /* ignore */ }
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Build a fresh run. `where` is {world, level} for the campaign or
 * {chart} for endless; `modeId` re-rules it; `seedSalt` lets a player
 * reshuffle the same chart into a new maze.
 */
export function newRun(where, modeId, seedSalt = "") {
  const recipe = where.chart !== undefined
    ? endlessRecipe(where.chart)
    : levelRecipe(where.world, where.level);
  const seedText = where.chart !== undefined
    ? `endless-${where.chart}-${modeId}${seedSalt}`
    : `${recipe.world.id}-${where.level}-${modeId}${seedSalt}`;
  const seed = hashSeed(seedText);
  const maze = generateMaze({
    w: recipe.w, h: recipe.h, seed,
    algorithm: recipe.algorithm, braid: recipe.braid,
  });
  const entities = populate(maze, recipe, modeId, seed);
  const par = parFor(maze.solutionLength);
  if (recipe.seals) {
    // A boss chart is a tour of three far seals, not one straight run.
    par.steps = Math.round(par.steps * 2.4);
    par.seconds = Math.round(par.seconds * 2.4);
  }
  const run = {
    where, modeId, recipe, maze, seed, par,
    ...entities,
    player: {
      cell: { ...maze.start }, px: maze.start.x, py: maze.start.y,
      from: { ...maze.start }, to: { ...maze.start }, t: 1,
      facing: { dx: 1, dy: 0 }, invuln: 0, shield: false,
      speedBoost: 0, slow: 0,
    },
    hearts: recipe.hearts,
    score: 0, steps: 0, gemsGot: 0, keysHeld: [],
    sealsGot: 0, time: 0,
    timeLeft: modeId === "timetrial" ? par.seconds * 1.7 : Infinity,
    explored: new Set(), trail: [{ ...maze.start }],
    chartedPct: 0, sight: modeId === "fog" ? 3.1 : Infinity,
    hintUntil: 0, hintPath: null,
    status: "playing", // playing | won | lost
    message: "", messageUntil: 0,
    particles: [], shake: 0, hitFlash: 0,
    rng: makeRng(seed ^ 0x51ab),
    clickPath: [],
    startedAt: performance.now(),
  };
  revealAround(run, maze.start);
  return run;
}

/**
 * Chart the cells around the player. The board itself is always
 * visible outside fog mode, but the minimap only fills where the
 * cartographer has actually been: a generous radius in clear modes,
 * the glowstone's reach in fog. That filling map is the run's diary.
 */
export function revealAround(run, cell) {
  const { maze } = run;
  const radius = run.modeId === "fog" ? run.sight : 4.6;
  const r = Math.ceil(radius);
  for (let y = Math.max(0, cell.y - r); y <= Math.min(maze.h - 1, cell.y + r); y++) {
    for (let x = Math.max(0, cell.x - r); x <= Math.min(maze.w - 1, cell.x + r); x++) {
      if (Math.hypot(x - cell.x, y - cell.y) <= radius + 0.4) {
        run.explored.add(`${x},${y}`);
      }
    }
  }
  run.chartedPct = Math.round((run.explored.size / (maze.w * maze.h)) * 100);
}

/** Edges currently barred by locked gates. */
export function lockedEdges(run) {
  return new Set(run.gates.filter((g) => !g.open).map((g) => g.edge));
}

/**
 * Edges barred to the player right now: a gate whose key is already
 * in hand is passable (walking into it spends the key), so click-to-
 * move and the compass route straight through it.
 */
export function playerBlockedEdges(run) {
  return new Set(
    run.gates
      .filter((g) => !g.open && !run.keysHeld.includes(g.color))
      .map((g) => g.edge),
  );
}

/** Is the exit open? Seals for boss gates, nothing else bars it. */
export function exitOpen(run) {
  return run.sealsGot >= run.recipe.seals;
}

function say(run, text, seconds = 2.6) {
  run.message = text;
  run.messageUntil = run.time + seconds;
}

export function burst(run, x, y, color, count = 14) {
  for (let i = 0; i < count; i++) {
    const angle = run.rng() * Math.PI * 2;
    const speed = 0.8 + run.rng() * 2.2;
    run.particles.push({
      x: x + 0.5, y: y + 0.5,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.6,
      life: 0.7 + run.rng() * 0.5, age: 0, color,
      size: 0.05 + run.rng() * 0.09,
    });
  }
}

/**
 * Try to start a step in `dir`. Crossing a locked gate spends its key;
 * without one the gate rattles. Returns true when a step began.
 */
export function tryStep(run, dir) {
  const p = run.player;
  if (p.t < 1 || run.status !== "playing") return false;
  const nx = p.cell.x + dir.dx;
  const ny = p.cell.y + dir.dy;
  const gate = run.gates.find(
    (g) => !g.open &&
      ((g.a.x === p.cell.x && g.a.y === p.cell.y && g.b.x === nx && g.b.y === ny) ||
       (g.b.x === p.cell.x && g.b.y === p.cell.y && g.a.x === nx && g.a.y === ny)),
  );
  if (gate) {
    const held = run.keysHeld.indexOf(gate.color);
    if (held === -1) {
      say(run, "Locked gate — find its key first");
      return "locked";
    }
    run.keysHeld.splice(held, 1);
    gate.open = true;
    run.score += 150;
    say(run, "Gate unlocked! +150");
    burst(run, nx, ny, KEY_COLORS[gate.color], 18);
    return "gate";
  }
  if (!canStep(run.maze, p.cell.x, p.cell.y, dir)) return false;
  p.from = { ...p.cell };
  p.to = { x: nx, y: ny };
  p.t = 0;
  p.facing = { dx: dir.dx, dy: dir.dy };
  return true;
}

/** Everything that happens when the player arrives on a cell. */
function arrive(run, events) {
  const p = run.player;
  const cell = p.cell;
  run.steps++;
  run.trail.push({ ...cell });
  if (run.trail.length > 400) run.trail.shift();
  revealAround(run, cell);
  events.push("step");

  for (const gem of run.gems) {
    if (!gem.taken && gem.x === cell.x && gem.y === cell.y) {
      gem.taken = true;
      run.gemsGot++;
      run.score += 100;
      burst(run, cell.x, cell.y, ["#ff6b9d", "#2fd4c4", "#ffd166", "#c084fc"][gem.hue]);
      events.push("gem");
    }
  }
  for (const key of run.keys) {
    if (!key.taken && key.x === cell.x && key.y === cell.y) {
      key.taken = true;
      run.keysHeld.push(key.color);
      run.score += 200;
      say(run, "Key found — its gate will open");
      burst(run, cell.x, cell.y, KEY_COLORS[key.color], 16);
      events.push("key");
    }
  }
  for (const seal of run.seals) {
    if (!seal.taken && seal.x === cell.x && seal.y === cell.y) {
      seal.taken = true;
      run.sealsGot++;
      run.score += 400;
      say(run, exitOpen(run)
        ? "Final seal! The exit gate is open"
        : `Seal ${run.sealsGot} of ${run.recipe.seals} — the Warden quickens`);
      burst(run, cell.x, cell.y, "#7ef0c9", 26);
      if (run.boss) {
        run.boss.phase = run.sealsGot;
        run.boss.speed = 2.35 + run.sealsGot * 0.45;
      }
      events.push("seal");
    }
  }
  for (const item of run.powerups) {
    if (item.taken || item.x !== cell.x || item.y !== cell.y) continue;
    item.taken = true;
    run.score += 75;
    if (item.kind === "compass") {
      run.hintPath = shortestPath(run.maze, cell, run.maze.exit, playerBlockedEdges(run));
      run.hintUntil = run.time + 6;
      say(run, "Compass: the true route glitters for 6s");
    } else if (item.kind === "boots") {
      p.speedBoost = 8;
      say(run, "Swift boots! Faster for 8s");
    } else if (item.kind === "shield") {
      p.shield = true;
      say(run, "Aegis shield — one warden catch forgiven");
    } else if (item.kind === "hourglass") {
      run.timeLeft += 10;
      say(run, "+10 seconds");
    } else if (item.kind === "glowstone") {
      run.sight += 1.1;
      revealAround(run, cell);
      say(run, "Glowstone — your light reaches farther");
    } else if (item.kind === "heart") {
      run.hearts = Math.min(5, run.hearts + 1);
      say(run, "+1 heart");
    }
    burst(run, cell.x, cell.y, "#ffffff", 12);
    events.push("powerup");
  }
  for (const trap of run.traps) {
    if (trap.x === cell.x && trap.y === cell.y && p.invuln <= 0) {
      trap.sprung = 1;
      p.slow = 2.2;
      run.score = Math.max(0, run.score - 50);
      say(run, "Thorns! Slowed, −50");
      events.push("trap");
    }
  }
  const portal = run.portals.find((q) => q.x === cell.x && q.y === cell.y);
  if (portal && run.portals.length === 2) {
    const other = run.portals.find((q) => q !== portal);
    p.cell = { ...other };
    p.from = { ...other };
    p.to = { ...other };
    p.px = other.x;
    p.py = other.y;
    run.trail.push({ ...other });
    revealAround(run, other);
    say(run, "Portal!");
    burst(run, other.x, other.y, "#c084fc", 20);
    events.push("portal");
  }
  if (cell.x === run.maze.exit.x && cell.y === run.maze.exit.y) {
    if (exitOpen(run)) {
      winRun(run);
      events.push("win");
    } else {
      say(run, `The exit is sealed — ${run.recipe.seals - run.sealsGot} seal(s) remain`);
      events.push("locked");
    }
  }
}

function winRun(run) {
  run.status = "won";
  const timeBonus = Math.max(0, Math.round((run.par.seconds * 2 - run.time) * 10));
  const stepBonus = Math.max(0, (run.par.steps * 2 - run.steps) * 5);
  const heartBonus = run.hearts * 250;
  run.score += 500 + timeBonus + stepBonus + heartBonus;
  run.result = {
    timeBonus, stepBonus, heartBonus,
    stars: starRating(run),
    charted: run.chartedPct,
  };
  burst(run, run.maze.exit.x, run.maze.exit.y, "#ffd166", 60);
}

/** 1–3 stars: finishing, then par time, then par steps + gems. */
export function starRating(run) {
  let stars = 1;
  if (run.time <= run.par.seconds * 1.5) stars++;
  const gemShare = run.gems.length ? run.gemsGot / run.gems.length : 1;
  if (run.steps <= run.par.steps * 1.35 && gemShare >= 0.5) stars++;
  return stars;
}

function caught(run, events) {
  const p = run.player;
  if (p.invuln > 0 || run.status !== "playing") return;
  if (p.shield) {
    p.shield = false;
    p.invuln = 2.5;
    say(run, "Your shield shattered — you slip away!");
    events.push("shieldBreak");
    return;
  }
  run.hearts--;
  run.shake = 0.45;
  run.hitFlash = 0.5;
  run.score = Math.max(0, run.score - 300);
  events.push("hit");
  if (run.hearts <= 0) {
    run.status = "lost";
    run.loseReason = "The wardens caught you for the last time.";
    events.push("lose");
    return;
  }
  say(run, `Caught! ${run.hearts} heart(s) left — back to the start`);
  p.cell = { ...run.maze.start };
  p.from = { ...run.maze.start };
  p.to = { ...run.maze.start };
  p.px = run.maze.start.x;
  p.py = run.maze.start.y;
  p.t = 1;
  p.invuln = 3;
  run.clickPath = [];
}

/**
 * Advance the run by dt seconds. `wantDir` is the held direction (or
 * null); click-to-move paths are followed when no key is held.
 * Returns event names for sound and screen effects.
 */
export function updateRun(run, dt, wantDir) {
  const events = [];
  if (run.status !== "playing") {
    updateParticles(run, dt);
    return events;
  }
  run.time += dt;
  if (run.modeId === "timetrial") {
    run.timeLeft -= dt;
    if (run.timeLeft <= 0) {
      run.timeLeft = 0;
      run.status = "lost";
      run.loseReason = "The hourglass ran out.";
      events.push("lose");
      return events;
    }
  }
  const p = run.player;
  p.invuln = Math.max(0, p.invuln - dt);
  p.speedBoost = Math.max(0, p.speedBoost - dt);
  p.slow = Math.max(0, p.slow - dt);
  run.shake = Math.max(0, run.shake - dt);
  run.hitFlash = Math.max(0, run.hitFlash - dt);

  if (p.t >= 1) {
    let dir = wantDir;
    if (!dir && run.clickPath.length) {
      const next = run.clickPath[0];
      dir = DIRS.find((d) => p.cell.x + d.dx === next.x && p.cell.y + d.dy === next.y);
      if (dir) run.clickPath.shift();
      else run.clickPath = [];
    }
    if (dir) {
      const result = tryStep(run, dir);
      if (result === "locked") events.push("locked");
      if (result === "gate") events.push("gate");
      if (result === false && wantDir) events.push("bump");
    }
  }
  if (p.t < 1) {
    const speed = 6.2 * (p.speedBoost > 0 ? 1.45 : 1) * (p.slow > 0 ? 0.45 : 1);
    p.t = Math.min(1, p.t + dt * speed);
    p.px = p.from.x + (p.to.x - p.from.x) * p.t;
    p.py = p.from.y + (p.to.y - p.from.y) * p.t;
    if (p.t >= 1) {
      p.cell = { ...p.to };
      arrive(run, events);
    }
  }

  const locked = lockedEdges(run);
  const hunters = run.boss ? [...run.wardens, run.boss] : run.wardens;
  for (const warden of hunters) {
    warden.stun = Math.max(0, warden.stun - dt);
    if (warden.t >= 1 && warden.stun <= 0) {
      const hunt = warden.boss ? 9 + warden.phase * 2 : run.modeId === "chase" ? 8 : 6;
      const next = wardenNextCell(run.maze, warden, p.cell, locked, run.rng, hunt);
      if (next.x !== warden.cell.x || next.y !== warden.cell.y) {
        warden.from = { ...warden.cell };
        warden.to = next;
        warden.t = 0;
        warden.facing = { dx: next.x - warden.cell.x, dy: next.y - warden.cell.y };
      }
    }
    if (warden.t < 1) {
      warden.t = Math.min(1, warden.t + dt * warden.speed);
      warden.px = warden.from.x + (warden.to.x - warden.from.x) * warden.t;
      warden.py = warden.from.y + (warden.to.y - warden.from.y) * warden.t;
      if (warden.t >= 1) warden.cell = { ...warden.to };
    }
    if (Math.hypot(warden.px - p.px, warden.py - p.py) < 0.55) caught(run, events);
  }

  for (const trap of run.traps) trap.sprung = Math.max(0, trap.sprung - dt * 2);
  updateParticles(run, dt);
  return events;
}

function updateParticles(run, dt) {
  for (const particle of run.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 2.4 * dt;
  }
  run.particles = run.particles.filter((particle) => particle.age < particle.life);
}

/** Click-to-move: pathfind to a clicked cell, through gates you can open. */
export function planClickPath(run, cell) {
  const path = shortestPath(run.maze, run.player.cell, cell, playerBlockedEdges(run));
  run.clickPath = path ? path.slice(1) : [];
  return run.clickPath.length > 0;
}

/** Distance field helper re-exported for the renderer minimap. */
export { distances };
