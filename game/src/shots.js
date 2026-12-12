// shots.js — deterministic screenshot states (?shot=cover|atlas|boss|win).
//
// Each state is a real run of the game's own code, auto-walked along
// real routes (keys fetched, gates opened, seals gathered) with the
// same update loop a player drives, then frozen for the camera. The
// four shots show the four things the game is: a chart mid-run with
// its map filling in, the atlas of worlds and modes, a boss gate with
// its Warden enraged, and a finished chart with its star rating.

import { newRun, planClickPath, updateRun } from "./state.js";

const DT = 1 / 60;

/**
 * Walk the run with click-to-move until `done(run)` or the cap hits.
 * `goal(run)` may name a nearer target (a gem worth the detour);
 * otherwise the walker heads for the exit, fetching keys and seals
 * whenever a gate bars the way.
 */
function autoWalk(run, done, maxSeconds = 240, goal = null) {
  run.player.invuln = 9999; // wardens menace the shot, never reset it
  let elapsed = 0;
  while (!done(run) && run.status === "playing" && elapsed < maxSeconds) {
    if (run.player.t >= 1 && !run.clickPath.length) {
      const target = goal ? goal(run) : run.maze.exit;
      const planned = target ? planClickPath(run, target) : false;
      if (!planned) {
        // Barred by a gate or seal: fetch the nearest thing that opens it.
        const targets = [
          ...run.keys.filter((k) => !k.taken),
          ...run.seals.filter((s) => !s.taken),
        ].sort((a, b) =>
          Math.abs(a.x - run.player.cell.x) + Math.abs(a.y - run.player.cell.y) -
          (Math.abs(b.x - run.player.cell.x) + Math.abs(b.y - run.player.cell.y)));
        let moved = false;
        for (const target of targets) {
          if (planClickPath(run, target)) { moved = true; break; }
        }
        if (!moved) break;
      }
    }
    updateRun(run, DT, null);
    elapsed += DT;
  }
  run.player.invuln = 0;
  // A human pace, not the simulator's: about half a second a step.
  run.time = Math.max(run.time, run.steps * 0.52);
  run.messageUntil = 0;
  run.message = "";
  run.particles = [];
  return run;
}

/** Park a warden a few cells ahead of the player, facing them. */
function stageWarden(run, ahead = 4) {
  const warden = run.wardens[0];
  if (!warden) return;
  const cell = run.trail[Math.max(0, run.trail.length - 1 - ahead)] || run.player.cell;
  // Prefer a cell just beyond the player on the trail's far side.
  const beyond = {
    x: Math.min(run.maze.w - 1, Math.max(0, run.player.cell.x + ahead)),
    y: run.player.cell.y,
  };
  const spot = run.explored.has(`${beyond.x},${beyond.y}`) ? beyond : cell;
  warden.cell = { ...spot };
  warden.from = { ...spot };
  warden.to = { ...spot };
  warden.px = spot.x;
  warden.py = spot.y;
  warden.t = 1;
  warden.facing = { dx: Math.sign(run.player.cell.x - spot.x) || -1, dy: 0 };
}

export function applyShot(app, name) {
  if (name === "atlas") {
    app.screen = "atlas";
    app.worldIndex = 1;
    app.levelIndex = 2;
    app.modeId = "expedition";
    app.progress = {
      unlocked: 17,
      stars: {
        "0-0": 3, "0-1": 3, "0-2": 2, "0-3": 3, "0-4": 2, "0-5": 2,
        "1-0": 3, "1-1": 2, "1-2": 2, "1-3": 1,
      },
      best: {},
      endlessBest: 7,
    };
    return true;
  }
  if (name === "cover" || name === "play") {
    // Coral Sunken chart 3: detour for gems first, as a player would,
    // then push on toward the exit with a warden closing in.
    const run = newRun({ world: 1, level: 2 }, "expedition");
    const nearestGem = (r) => r.gems
      .filter((g) => !g.taken)
      .sort((a, b) =>
        Math.abs(a.x - r.player.cell.x) + Math.abs(a.y - r.player.cell.y) -
        (Math.abs(b.x - r.player.cell.x) + Math.abs(b.y - r.player.cell.y)))[0];
    autoWalk(run, (r) => r.gemsGot >= 3 || r.steps >= 34, 240, nearestGem);
    // Push toward the exit but stop well short of finishing: the
    // cover is a run in progress, warden closing, gate still ahead.
    autoWalk(run, (r) => r.steps >= 42);
    stageWarden(run, 4);
    app.run = run;
    app.screen = "play";
    return true;
  }
  if (name === "boss") {
    // Coral Sunken boss gate: two seals taken, Warden enraged, and
    // cells large enough that every actor reads at a glance.
    const run = newRun({ world: 1, level: 5 }, "expedition");
    autoWalk(run, (r) => r.sealsGot >= 2 && r.steps > 30);
    if (run.boss) {
      // Stage the Warden inside the board, bearing down on the player.
      const spot = {
        x: Math.max(1, Math.min(run.maze.w - 2, run.player.cell.x - 3)),
        y: Math.max(1, Math.min(run.maze.h - 2, run.player.cell.y - 1)),
      };
      run.boss.cell = { ...spot };
      run.boss.from = { ...spot };
      run.boss.to = { ...spot };
      run.boss.px = spot.x;
      run.boss.py = spot.y;
      run.boss.t = 1;
      run.boss.facing = { dx: -1, dy: 1 };
    }
    run.hearts = 2;
    app.run = run;
    app.screen = "play";
    return true;
  }
  if (name === "win" || name === "end") {
    const run = newRun({ world: 0, level: 3 }, "expedition");
    autoWalk(run, (r) => r.status !== "playing", 400);
    app.run = run;
    app.screen = "play";
    return true;
  }
  if (name === "fog") {
    const run = newRun({ world: 4, level: 3 }, "fog");
    autoWalk(run, (r) => r.steps >= Math.floor(r.maze.solutionLength * 0.5));
    app.run = run;
    app.screen = "play";
    return true;
  }
  return false;
}
