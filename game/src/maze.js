// maze.js — seeded maze generation and pathfinding for CHARTED.
//
// Four different generators rotate through the campaign so no two worlds
// feel alike: recursive backtracker (long winding rivers of corridor),
// randomized Prim (many short branches), Kruskal (even, loopy once
// braided) and Eller (row-by-row, wide horizontal runs). Every maze is
// then "braided": a share of dead ends is knocked through so a wrong
// turn costs time instead of trapping the player, and chase routes stay
// interesting. All randomness comes from a seeded PRNG, so a level is
// the same maze every visit and a screenshot state can be replayed.
//
// Walls are a bitmask per cell: N=1, E=2, S=4, W=8.

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4, name: "north" },
  { dx: 1, dy: 0, bit: 2, opp: 8, name: "east" },
  { dx: 0, dy: 1, bit: 4, opp: 1, name: "south" },
  { dx: -1, dy: 0, bit: 8, opp: 2, name: "west" },
];

/** Deterministic PRNG (mulberry32) so levels replay identically. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a string seed ("coral-3-expedition") into a 32-bit integer. */
export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const idx = (maze, x, y) => y * maze.w + x;
export const inBounds = (maze, x, y) => x >= 0 && y >= 0 && x < maze.w && y < maze.h;

function blankMaze(w, h) {
  return { w, h, walls: new Uint8Array(w * h).fill(15) };
}

function carve(maze, x, y, dir) {
  maze.walls[idx(maze, x, y)] &= ~dir.bit;
  maze.walls[idx(maze, x + dir.dx, y + dir.dy)] &= ~dir.opp;
}

function shuffled(rng, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Recursive backtracker: deep, river-like corridors, few junctions. */
function genBacktracker(maze, rng) {
  const seen = new Uint8Array(maze.w * maze.h);
  const stack = [[0, 0]];
  seen[0] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter(
      (d) => inBounds(maze, x + d.dx, y + d.dy) && !seen[idx(maze, x + d.dx, y + d.dy)],
    );
    if (!options.length) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(rng() * options.length)];
    carve(maze, x, y, dir);
    seen[idx(maze, x + dir.dx, y + dir.dy)] = 1;
    stack.push([x + dir.dx, y + dir.dy]);
  }
}

/** Randomized Prim: bushy maze with many short dead-end twigs. */
function genPrim(maze, rng) {
  const inside = new Uint8Array(maze.w * maze.h);
  const frontier = [];
  const addFrontier = (x, y) => {
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (inBounds(maze, nx, ny) && !inside[idx(maze, nx, ny)]) frontier.push([nx, ny]);
    }
  };
  inside[0] = 1;
  addFrontier(0, 0);
  while (frontier.length) {
    const pick = Math.floor(rng() * frontier.length);
    const [x, y] = frontier.splice(pick, 1)[0];
    if (inside[idx(maze, x, y)]) continue;
    const links = DIRS.filter(
      (d) => inBounds(maze, x + d.dx, y + d.dy) && inside[idx(maze, x + d.dx, y + d.dy)],
    );
    if (!links.length) continue;
    carve(maze, x, y, links[Math.floor(rng() * links.length)]);
    inside[idx(maze, x, y)] = 1;
    addFrontier(x, y);
  }
}

/** Kruskal: union-find over shuffled edges, very even texture. */
function genKruskal(maze, rng) {
  const parent = Array.from({ length: maze.w * maze.h }, (_, i) => i);
  const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const edges = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      if (x + 1 < maze.w) edges.push([x, y, DIRS[1]]);
      if (y + 1 < maze.h) edges.push([x, y, DIRS[2]]);
    }
  }
  for (const [x, y, dir] of shuffled(rng, edges)) {
    const a = find(idx(maze, x, y));
    const b = find(idx(maze, x + dir.dx, y + dir.dy));
    if (a !== b) {
      parent[a] = b;
      carve(maze, x, y, dir);
    }
  }
}

/** Eller: builds row by row; long horizontal galleries. */
function genEller(maze, rng) {
  let sets = new Array(maze.w).fill(0);
  let nextSet = 1;
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) if (!sets[x]) sets[x] = nextSet++;
    const lastRow = y === maze.h - 1;
    for (let x = 0; x + 1 < maze.w; x++) {
      const join = sets[x] !== sets[x + 1] && (lastRow || rng() < 0.55);
      if (join) {
        carve(maze, x, y, DIRS[1]);
        const from = sets[x + 1];
        sets = sets.map((s) => (s === from ? sets[x] : s));
      }
    }
    if (lastRow) break;
    const bySet = new Map();
    sets.forEach((s, x) => {
      if (!bySet.has(s)) bySet.set(s, []);
      bySet.get(s).push(x);
    });
    const next = new Array(maze.w).fill(0);
    for (const members of bySet.values()) {
      const drops = shuffled(rng, members).slice(0, 1 + Math.floor(rng() * members.length));
      for (const x of drops) {
        carve(maze, x, y, DIRS[2]);
        next[x] = sets[x];
      }
    }
    sets = next;
  }
}

const GENERATORS = {
  backtracker: genBacktracker,
  prim: genPrim,
  kruskal: genKruskal,
  eller: genEller,
};
export const ALGORITHMS = Object.keys(GENERATORS);

/**
 * Knock through a share of dead ends. Loops give the player escape
 * routes from wardens and make the "wrong turn" cost seconds, not the
 * whole run. Returns how many walls were opened.
 */
export function braidMaze(maze, rng, share) {
  let opened = 0;
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      const walls = maze.walls[idx(maze, x, y)];
      const open = DIRS.filter((d) => !(walls & d.bit));
      if (open.length !== 1 || rng() > share) continue;
      const closed = DIRS.filter(
        (d) => walls & d.bit && inBounds(maze, x + d.dx, y + d.dy),
      );
      if (!closed.length) continue;
      carve(maze, x, y, closed[Math.floor(rng() * closed.length)]);
      opened++;
    }
  }
  return opened;
}

/**
 * Generate one maze. `algorithm` names a generator; `braid` is the
 * dead-end removal share (0..1). Start is the north-west corner; the
 * exit is the farthest reachable cell from it, so the solution is
 * always a real journey rather than a fixed corner.
 */
export function generateMaze({ w, h, seed, algorithm = "backtracker", braid = 0.35 }) {
  const rng = makeRng(seed);
  const maze = blankMaze(w, h);
  (GENERATORS[algorithm] || genBacktracker)(maze, rng);
  braidMaze(maze, rng, braid);
  const start = { x: 0, y: 0 };
  const dist = distances(maze, start);
  let exit = { x: w - 1, y: h - 1 };
  let best = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (dist[idx(maze, x, y)] > best) {
        best = dist[idx(maze, x, y)];
        exit = { x, y };
      }
    }
  }
  return { ...maze, start, exit, solutionLength: best, algorithm, seed };
}

/** Can the player step from (x,y) along dir? Locked doors can veto. */
export function canStep(maze, x, y, dir, blockedEdges = null) {
  if (!inBounds(maze, x + dir.dx, y + dir.dy)) return false;
  if (maze.walls[idx(maze, x, y)] & dir.bit) return false;
  if (blockedEdges && blockedEdges.has(edgeKey(x, y, x + dir.dx, y + dir.dy))) return false;
  return true;
}

/** Canonical key for the edge between two neighbouring cells. */
export function edgeKey(x1, y1, x2, y2) {
  return x1 < x2 || (x1 === x2 && y1 < y2) ? `${x1},${y1}|${x2},${y2}` : `${x2},${y2}|${x1},${y1}`;
}

/** Breadth-first distances from a cell; -1 where unreachable. */
export function distances(maze, from, blockedEdges = null) {
  const dist = new Int32Array(maze.w * maze.h).fill(-1);
  const queue = [from];
  dist[idx(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const dir of DIRS) {
      if (!canStep(maze, cell.x, cell.y, dir, blockedEdges)) continue;
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      if (dist[idx(maze, nx, ny)] !== -1) continue;
      dist[idx(maze, nx, ny)] = dist[idx(maze, cell.x, cell.y)] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** Shortest path (list of cells, both ends included) or null. */
export function shortestPath(maze, from, to, blockedEdges = null) {
  const prev = new Map();
  const seen = new Set([`${from.x},${from.y}`]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell.x === to.x && cell.y === to.y) {
      const path = [cell];
      let key = `${cell.x},${cell.y}`;
      while (prev.has(key)) {
        const p = prev.get(key);
        path.push(p);
        key = `${p.x},${p.y}`;
      }
      return path.reverse();
    }
    for (const dir of DIRS) {
      if (!canStep(maze, cell.x, cell.y, dir, blockedEdges)) continue;
      const next = { x: cell.x + dir.dx, y: cell.y + dir.dy };
      const key = `${next.x},${next.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prev.set(key, cell);
      queue.push(next);
    }
  }
  return null;
}

/** Dead-end cells, good hiding spots for keys, seals and treasure. */
export function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      const open = DIRS.filter((d) => !(maze.walls[idx(maze, x, y)] & d.bit));
      if (open.length === 1) out.push({ x, y });
    }
  }
  return out;
}
