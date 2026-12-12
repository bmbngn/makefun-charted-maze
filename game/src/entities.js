// entities.js — everything that lives inside a maze besides the walls:
// gems, keys and their locked gates, seals, power-ups, thorn traps,
// portal pairs, patrolling wardens and the boss Warden of each world.
//
// Placement is part of the game design, not decoration: treasure hides
// in dead ends and far from the solution path, keys sit before the
// gates they open (the route to a key never crosses its own gate), and
// wardens spawn far from the start so the first seconds are safe.

import { DIRS, canStep, deadEnds, distances, edgeKey, makeRng, shortestPath } from "./maze.js";

const keyOf = (c) => `${c.x},${c.y}`;

/**
 * Choose spread-out cells: shuffle candidates, then greedily keep the
 * ones at least `gap` apart (Manhattan) until we have `count`.
 */
function pickSpread(rng, candidates, count, gap, taken) {
  const pool = candidates.filter((c) => !taken.has(keyOf(c)));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = [];
  for (const cell of pool) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= gap)) {
      picked.push(cell);
      taken.add(keyOf(cell));
    }
  }
  // If the gap was too strict, top up with whatever remains.
  for (const cell of pool) {
    if (picked.length >= count) break;
    if (!taken.has(keyOf(cell))) {
      picked.push(cell);
      taken.add(keyOf(cell));
    }
  }
  return picked;
}

/**
 * Place locked gates on the solution path and their keys in reachable
 * dead ends before them. Gates are added one at a time and each key is
 * verified reachable with the gates placed so far locked, so a level
 * can never be unsolvable.
 */
function placeKeysAndGates(maze, rng, count, taken) {
  const gates = [];
  const keys = [];
  if (!count) return { gates, keys };
  const solution = shortestPath(maze, maze.start, maze.exit) || [];
  const locked = new Set();
  const ends = deadEnds(maze).filter(
    (c) => keyOf(c) !== keyOf(maze.start) && keyOf(c) !== keyOf(maze.exit),
  );
  for (let i = 0; i < count; i++) {
    // A gate roughly (i+1)/(count+1) along the solution.
    const at = Math.floor(((i + 1) / (count + 1)) * (solution.length - 2)) + 1;
    let placed = false;
    for (let probe = 0; probe < solution.length - 1 && !placed; probe++) {
      const a = solution[(at + probe) % (solution.length - 1)];
      const b = solution[(at + probe) % (solution.length - 1) + 1];
      const edge = edgeKey(a.x, a.y, b.x, b.y);
      if (locked.has(edge)) continue;
      // The key must be reachable from the start without this gate,
      // and ideally tucked in a dead end off the solution.
      const trial = new Set([...locked, edge]);
      const reach = distances(maze, maze.start, trial);
      const spots = ends.filter(
        (c) => reach[c.y * maze.w + c.x] > 2 && !taken.has(keyOf(c)),
      );
      const anySpot = [];
      for (let y = 0; y < maze.h; y++) {
        for (let x = 0; x < maze.w; x++) {
          if (reach[y * maze.w + x] > 3 && !taken.has(`${x},${y}`)) anySpot.push({ x, y });
        }
      }
      const pool = spots.length ? spots : anySpot;
      if (!pool.length) continue;
      const keyCell = pool[Math.floor(rng() * pool.length)];
      locked.add(edge);
      gates.push({ a: { ...a }, b: { ...b }, edge, open: false, color: i });
      keys.push({ ...keyCell, color: i, taken: false });
      taken.add(keyOf(keyCell));
      placed = true;
    }
    if (!placed) break;
  }
  return { gates, keys };
}

/** A warden: patrols waypoints, hunts by BFS when the player is near. */
export function makeWarden(cell, speed, boss = false) {
  return {
    cell: { ...cell },
    px: cell.x, py: cell.y, // smooth pixel-space position, in cells
    from: { ...cell }, to: { ...cell }, t: 1,
    speed, boss, phase: 0, stun: 0, waypoint: null, path: [],
    facing: { dx: 0, dy: 1 },
  };
}

/**
 * Populate one generated maze from its recipe and mode. Returns the
 * full entity set the state machine and renderer share.
 */
export function populate(maze, recipe, modeId, seed) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const taken = new Set([keyOf(maze.start), keyOf(maze.exit)]);
  const distFromStart = distances(maze, maze.start);
  const solution = shortestPath(maze, maze.start, maze.exit) || [];
  const onSolution = new Set(solution.map(keyOf));
  const all = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) all.push({ x, y });
  }
  const far = all.filter((c) => distFromStart[c.y * maze.w + c.x] >= 5);
  const ends = deadEnds(maze);

  const keyCount = recipe.keys + (modeId === "keys" ? 2 : 0);
  const { gates, keys } = placeKeysAndGates(maze, rng, keyCount, taken);

  // Seals: the three farthest dead ends, so a boss level is a tour.
  let seals = [];
  if (recipe.seals) {
    const sorted = ends
      .filter((c) => !taken.has(keyOf(c)))
      .sort((a, b) => distFromStart[b.y * maze.w + b.x] - distFromStart[a.y * maze.w + a.x]);
    seals = pickSpread(rng, sorted.slice(0, 12), recipe.seals, 5, taken)
      .map((c) => ({ ...c, taken: false }));
  }

  // Gems reward detours: prefer dead ends and off-solution cells.
  const gemPool = [
    ...ends.filter((c) => !onSolution.has(keyOf(c))),
    ...far.filter((c) => !onSolution.has(keyOf(c))),
    ...far,
  ];
  const gems = pickSpread(rng, gemPool, recipe.gems, 3, taken)
    .map((c, i) => ({ ...c, taken: false, hue: i % 4 }));

  // Power-ups: one compass, one pair of boots, one shield, and in
  // time-trial or fog mode the tool that mode revolves around.
  const powerKinds = ["compass", "boots", "shield"];
  if (modeId === "timetrial") powerKinds.push("hourglass", "hourglass");
  if (modeId === "fog") powerKinds.push("glowstone", "glowstone");
  if (recipe.boss) powerKinds.push("heart");
  const powerups = pickSpread(rng, far, powerKinds.length, 4, taken)
    .map((c, i) => ({ ...c, kind: powerKinds[i], taken: false }));

  // Thorn traps sit on the solution often enough to matter, never on
  // the start or exit, and never two in a row.
  const trapPool = solution.slice(3, -2).filter((c) => !taken.has(keyOf(c)));
  const traps = pickSpread(rng, trapPool, recipe.traps, 4, taken)
    .map((c) => ({ ...c, sprung: 0 }));

  // One portal pair links two distant dead ends.
  let portals = [];
  if (recipe.portals) {
    const pair = pickSpread(rng, ends, 2, Math.floor(maze.w / 2), taken);
    if (pair.length === 2) portals = pair.map((c) => ({ ...c }));
  }

  // Wardens spawn far away; chase mode adds more and quickens them.
  const wardenCount = recipe.wardens + (modeId === "chase" ? 2 : 0);
  const spawnPool = far.filter((c) => distFromStart[c.y * maze.w + c.x] >= maze.w * 0.7);
  const spawns = pickSpread(rng, spawnPool.length ? spawnPool : far, wardenCount, 6, taken);
  const baseSpeed = modeId === "chase" ? 2.5 : 2.05;
  const wardens = spawns.map((c) => makeWarden(c, baseSpeed + rng() * 0.35));

  // The boss Warden guards the exit quarter of its gate level.
  let boss = null;
  if (recipe.boss) {
    const guardPool = all.filter((c) => {
      const dExit = Math.abs(c.x - maze.exit.x) + Math.abs(c.y - maze.exit.y);
      return dExit >= 2 && dExit <= 6 && distFromStart[c.y * maze.w + c.x] >= maze.w;
    });
    const cell = guardPool[Math.floor(rng() * guardPool.length)] || maze.exit;
    boss = makeWarden(cell, 2.35, true);
  }

  return { gates, keys, seals, gems, powerups, traps, portals, wardens, boss };
}

/**
 * One warden step of AI: pick the next cell. Hunters pathfind to the
 * player when close (BFS through open gates); otherwise they amble
 * between random far waypoints so corridors feel patrolled.
 */
export function wardenNextCell(maze, warden, playerCell, lockedEdges, rng, huntRadius) {
  const dist = distances(maze, warden.cell, lockedEdges);
  const toPlayer = dist[playerCell.y * maze.w + playerCell.x];
  if (toPlayer !== -1 && toPlayer <= huntRadius) {
    const path = shortestPath(maze, warden.cell, playerCell, lockedEdges);
    if (path && path.length > 1) return path[1];
  }
  if (!warden.waypoint || keyOf(warden.waypoint) === keyOf(warden.cell)) {
    for (let tries = 0; tries < 12; tries++) {
      const cell = {
        x: Math.floor(rng() * maze.w),
        y: Math.floor(rng() * maze.h),
      };
      if (dist[cell.y * maze.w + cell.x] >= 6) {
        warden.waypoint = cell;
        break;
      }
    }
  }
  if (warden.waypoint) {
    const path = shortestPath(maze, warden.cell, warden.waypoint, lockedEdges);
    if (path && path.length > 1) return path[1];
    warden.waypoint = null;
  }
  const options = DIRS.filter((d) => canStep(maze, warden.cell.x, warden.cell.y, d, lockedEdges));
  if (!options.length) return warden.cell;
  const dir = options[Math.floor(rng() * options.length)];
  return { x: warden.cell.x + dir.dx, y: warden.cell.y + dir.dy };
}
