// worlds.js — the atlas: six worlds, thirty-six levels, six modes.
//
// Each world is a palette plus a decorating motif and a maze texture
// (which generator, how braided). Levels grow inside a world and the
// sixth is always a Warden's gate: a boss level where three seals must
// be gathered before the exit opens. Modes re-rule the same atlas:
// a countdown, fog, extra locked gates, a faster hunt, or an endless
// chain of ever-larger charts.

export const WORLDS = [
  {
    id: "verdant",
    name: "Verdant Hedge",
    tagline: "A garden maze that grows back behind you",
    motif: "leaves",
    algorithm: "backtracker",
    palette: {
      sky: "#dff3d8", panel: "#1d3a24", panelInk: "#eaf7e2", accent: "#7ed957",
      floorA: "#f3ead2", floorB: "#eadfc2", wall: "#2e6b34", wallTop: "#57a047",
      wallEdge: "#1d4a22", trail: "#e8a13a", exit: "#ffb703", ink: "#20301f",
    },
  },
  {
    id: "coral",
    name: "Coral Sunken",
    tagline: "Reef corridors under a bright lagoon",
    motif: "bubbles",
    algorithm: "prim",
    palette: {
      sky: "#d8f4f6", panel: "#0b3542", panelInk: "#e2f7f5", accent: "#2fd4c4",
      floorA: "#fdf3d8", floorB: "#f6e7bd", wall: "#0e7c86", wallTop: "#17a2b8",
      wallEdge: "#084c57", trail: "#ff7b6b", exit: "#ffd166", ink: "#0d2f38",
    },
  },
  {
    id: "dunes",
    name: "Amber Dunes",
    tagline: "Wind-cut passages in a terracotta desert",
    motif: "dunes",
    algorithm: "eller",
    palette: {
      sky: "#fdeeda", panel: "#4a2410", panelInk: "#fff1de", accent: "#f4a259",
      floorA: "#fff6e0", floorB: "#f9e8c3", wall: "#bc4b26", wallTop: "#e07a3f",
      wallEdge: "#7c2d12", trail: "#2a9d8f", exit: "#ffe45e", ink: "#40220f",
    },
  },
  {
    id: "ember",
    name: "Ember Vault",
    tagline: "Basalt halls lit by rivers of fire",
    motif: "embers",
    algorithm: "kruskal",
    palette: {
      sky: "#2b1410", panel: "#1c0d0a", panelInk: "#ffe8d6", accent: "#ff8c42",
      floorA: "#4a2c22", floorB: "#40261d", wall: "#241611", wallTop: "#5c3423",
      wallEdge: "#120906", trail: "#ffd166", exit: "#ffcf56", ink: "#ffe8d6",
    },
  },
  {
    id: "aurora",
    name: "Aurora Frost",
    tagline: "Ice galleries beneath a polar sky",
    motif: "snow",
    algorithm: "prim",
    palette: {
      sky: "#e3ecff", panel: "#1b2450", panelInk: "#e8eeff", accent: "#6ee7c8",
      floorA: "#f4f8ff", floorB: "#e2ecfd", wall: "#3d5a99", wallTop: "#6f96d6",
      wallEdge: "#24365e", trail: "#ff6b9d", exit: "#ffe45e", ink: "#1d2a4a",
    },
  },
  {
    id: "amethyst",
    name: "Amethyst Deep",
    tagline: "Crystal caverns of the last cartographer",
    motif: "crystals",
    algorithm: "backtracker",
    palette: {
      sky: "#2a1745", panel: "#1c0f33", panelInk: "#f1e7ff", accent: "#c084fc",
      floorA: "#3d2566", floorB: "#352058", wall: "#241243", wallTop: "#6d3fc0",
      wallEdge: "#150830", trail: "#ffd166", exit: "#7ef0c9", ink: "#f1e7ff",
    },
  },
];

export const MODES = [
  {
    id: "expedition", name: "Expedition", icon: "🧭",
    blurb: "The full atlas, timed and counted. Chart every corridor.",
  },
  {
    id: "timetrial", name: "Time Trial", icon: "⏳",
    blurb: "A countdown on every chart. Hourglasses buy seconds back.",
  },
  {
    id: "fog", name: "Fog of War", icon: "🌫️",
    blurb: "Only your glowstone light is charted. The map fills as you go.",
  },
  {
    id: "keys", name: "Keys & Gates", icon: "🗝️",
    blurb: "Extra locked gates on every route. Keys first, exit second.",
  },
  {
    id: "chase", name: "Warden Chase", icon: "👁️",
    blurb: "More wardens, faster feet. A wrong turn costs a heart.",
  },
  {
    id: "endless", name: "Endless Atlas", icon: "♾️",
    blurb: "Chart after chart, larger and meaner, until your hearts run out.",
  },
];

export const LEVELS_PER_WORLD = 6;
export const TOTAL_LEVELS = WORLDS.length * LEVELS_PER_WORLD;

/**
 * The recipe for one campaign level. Sizes, wardens, keys and hazards
 * scale with both the world and the step inside it; the sixth level of
 * each world is the boss gate.
 */
export function levelRecipe(worldIndex, levelIndex) {
  const world = WORLDS[worldIndex];
  const boss = levelIndex === LEVELS_PER_WORLD - 1;
  const depth = worldIndex * LEVELS_PER_WORLD + levelIndex;
  const size = 11 + worldIndex * 2 + levelIndex * 2 + (boss ? 2 : 0);
  return {
    worldIndex,
    levelIndex,
    world,
    boss,
    title: boss
      ? `${world.name} — Warden's Gate`
      : `${world.name} ${levelIndex + 1}`,
    w: size,
    h: Math.max(9, size - 2),
    algorithm: world.algorithm,
    braid: 0.25 + (depth % 4) * 0.08,
    wardens: boss ? 2 : Math.min(4, Math.floor(depth / 6) + (levelIndex >= 3 ? 1 : 0)),
    keys: boss ? 2 : levelIndex >= 2 ? 1 + (worldIndex >= 3 ? 1 : 0) : levelIndex,
    gems: 6 + levelIndex * 2 + worldIndex,
    traps: levelIndex >= 1 ? 2 + levelIndex + worldIndex : 0,
    portals: levelIndex >= 3 ? 1 : 0,
    seals: boss ? 3 : 0,
    hearts: 3,
  };
}

/** Endless mode: the n-th chart, worlds rotating, pressure rising. */
export function endlessRecipe(chart) {
  const worldIndex = chart % WORLDS.length;
  const tier = Math.floor(chart / WORLDS.length);
  const base = levelRecipe(worldIndex, Math.min(4, 1 + tier));
  return {
    ...base,
    boss: chart > 0 && chart % 6 === 5,
    seals: chart > 0 && chart % 6 === 5 ? 3 : 0,
    title: `Endless Chart ${chart + 1} — ${base.world.name}`,
    w: Math.min(31, base.w + tier * 2),
    h: Math.min(27, base.h + tier * 2),
    wardens: Math.min(6, base.wardens + tier),
    traps: base.traps + tier * 2,
  };
}

/** Par time and par steps from the solution length, for star ratings. */
export function parFor(solutionLength) {
  return {
    steps: Math.round(solutionLength * 1.45),
    seconds: Math.round(solutionLength * 0.85) + 12,
  };
}
