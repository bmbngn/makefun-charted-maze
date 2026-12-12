// main.js — CHARTED: Atlas of the Shifting Maze.
//
// A complete maze game in the browser, no libraries and no network:
// thirty-six seeded charts across six worlds (hedge, reef, dunes,
// basalt, ice, crystal), each world ending at a boss Warden's gate
// barred by three seals; six modes that re-rule the same atlas
// (expedition, time trial, fog of war, keys & gates, warden chase,
// endless); keys and locked gates, gems, compass hints, swift boots,
// shields, portals and thorn traps; wardens that patrol and hunt by
// pathfinding; and every run timed, step-counted and charted onto a
// minimap that fills as you explore, rated in stars against par.
//
// This file owns the screens (atlas / play / pause / end), the frame
// loop, progress saving and sound triggers. The maze maths lives in
// maze.js, the atlas data in worlds.js, entities in entities.js, run
// rules in state.js, drawing in render.js, input in input.js.

import { isMuted, sfx, toggleMute, unlockAudio } from "./audio.js";
import { createInput } from "./input.js";
import { drawAtlas, drawEnd, drawGame, drawPause } from "./render.js";
import { applyShot } from "./shots.js";
import { loadProgress, newRun, planClickPath, saveProgress, updateRun } from "./state.js";
import { LEVELS_PER_WORLD, TOTAL_LEVELS } from "./worlds.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusLine = document.getElementById("status");

const app = {
  screen: "atlas", // atlas | play
  paused: false,
  worldIndex: 0,
  levelIndex: 0,
  modeId: "expedition",
  chart: 0, // endless chart counter
  run: null,
  progress: loadProgress(),
  buttons: [],
  hover: null,
  layout: null,
  endlessScore: 0,
  endlessHearts: 3,
};

// Resume selection at the furthest unlocked chart.
app.worldIndex = Math.min(5, Math.floor(app.progress.unlocked / LEVELS_PER_WORLD));
app.levelIndex = app.progress.unlocked % LEVELS_PER_WORLD;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  app.W = window.innerWidth;
  app.H = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

function startRun() {
  if (app.modeId === "endless") {
    app.run = newRun({ chart: app.chart }, "endless");
    app.run.hearts = app.endlessHearts;
    app.run.score = app.endlessScore;
  } else {
    app.run = newRun({ world: app.worldIndex, level: app.levelIndex }, app.modeId);
  }
  app.screen = "play";
  app.paused = false;
  input.clearHeld();
  announce(`${app.run.recipe.title}. Reach the exit gate.`);
}

function recordResult() {
  const run = app.run;
  if (!run || run.status === "playing" || run.recorded) return;
  run.recorded = true;
  if (app.modeId === "endless") {
    if (run.status === "won") {
      app.endlessScore = run.score;
      app.endlessHearts = run.hearts;
      app.progress.endlessBest = Math.max(app.progress.endlessBest, app.chart + 1);
    } else {
      app.progress.endlessBest = Math.max(app.progress.endlessBest, app.chart);
      app.chart = 0;
      app.endlessScore = 0;
      app.endlessHearts = 3;
    }
    saveProgress(app.progress);
    return;
  }
  if (run.status !== "won") return;
  const key = `${app.worldIndex}-${app.levelIndex}`;
  if (app.modeId === "expedition") {
    app.progress.stars[key] = Math.max(app.progress.stars[key] || 0, run.result.stars);
    const globalIndex = app.worldIndex * LEVELS_PER_WORLD + app.levelIndex;
    app.progress.unlocked = Math.min(TOTAL_LEVELS - 1, Math.max(app.progress.unlocked, globalIndex + 1));
  }
  const bestKey = `${app.modeId}-${key}`;
  if (!app.progress.best[bestKey] || run.time < app.progress.best[bestKey]) {
    app.progress.best[bestKey] = Math.round(run.time);
  }
  saveProgress(app.progress);
}

function nextChart() {
  if (app.modeId === "endless") {
    app.chart++;
    startRun();
    return;
  }
  let { worldIndex, levelIndex } = app;
  levelIndex++;
  if (levelIndex >= LEVELS_PER_WORLD) {
    levelIndex = 0;
    worldIndex = (worldIndex + 1) % 6;
  }
  app.worldIndex = worldIndex;
  app.levelIndex = levelIndex;
  startRun();
}

function onButton(id) {
  unlockAudio();
  sfx.click();
  if (id.startsWith("world-")) {
    app.worldIndex = Number(id.slice(6));
  } else if (id.startsWith("level-")) {
    const level = Number(id.slice(6));
    const globalIndex = app.worldIndex * LEVELS_PER_WORLD + level;
    if (app.modeId !== "expedition" || globalIndex <= app.progress.unlocked) {
      app.levelIndex = level;
    }
  } else if (id.startsWith("mode-")) {
    app.modeId = id.slice(5);
    if (app.modeId === "endless") {
      app.chart = 0;
      app.endlessScore = 0;
      app.endlessHearts = 3;
    }
  } else if (id === "embark") {
    startRun();
  } else if (id === "pause") {
    if (app.run && app.run.status === "playing") app.paused = true;
  } else if (id === "resume") {
    app.paused = false;
  } else if (id === "restart") {
    if (app.modeId === "endless" && app.run && app.run.status === "lost") {
      app.chart = 0;
      app.endlessScore = 0;
      app.endlessHearts = 3;
    }
    startRun();
  } else if (id === "next") {
    nextChart();
  } else if (id === "atlas") {
    app.screen = "atlas";
    app.paused = false;
  }
}

const input = createInput(canvas, {
  buttons: () => app.buttons,
  onAnyInput: () => unlockAudio(),
  onSteer: () => unlockAudio(),
  onButton,
  onPause: () => {
    if (app.screen === "play" && app.run && app.run.status === "playing") {
      app.paused = !app.paused;
    }
  },
  onRestart: () => {
    if (app.screen === "play") onButton("restart");
  },
  onMute: () => {
    toggleMute();
    announce(isMuted() ? "Sound off" : "Sound on");
  },
  onConfirm: () => {
    if (app.screen === "atlas") startRun();
    else if (app.paused) app.paused = false;
    else if (app.run && app.run.status === "won") nextChart();
    else if (app.run && app.run.status === "lost") onButton("restart");
  },
  onSwipe: (dir) => {
    if (app.screen !== "play" || !app.run || app.paused) return;
    const cell = {
      x: app.run.player.cell.x + dir.dx,
      y: app.run.player.cell.y + dir.dy,
    };
    planClickPath(app.run, cell);
  },
  onBoardPoint: (point) => {
    if (app.screen !== "play" || !app.run || app.paused || !app.layout) return;
    const L = app.layout;
    const cx = Math.floor((point.x - L.bx) / L.cell);
    const cy = Math.floor((point.y - L.by) / L.cell);
    if (cx >= 0 && cy >= 0 && cx < app.run.maze.w && cy < app.run.maze.h) {
      if (planClickPath(app.run, { x: cx, y: cy })) sfx.click();
    }
  },
});

const EVENT_SFX = {
  step: () => sfx.step(),
  bump: () => sfx.bump(),
  gem: () => sfx.gem(),
  key: () => sfx.key(),
  gate: () => sfx.gate(),
  seal: () => sfx.seal(),
  powerup: () => sfx.powerup(),
  portal: () => sfx.portal(),
  trap: () => sfx.trap(),
  hit: () => sfx.hit(),
  shieldBreak: () => sfx.shieldBreak(),
  locked: () => sfx.locked(),
  win: () => sfx.win(),
  lose: () => sfx.lose(),
};

// Atlas keyboard navigation: arrows pick world and chart, Tab cycles
// the mode, Enter embarks. Mouse and touch do the same by clicking.
window.addEventListener("keydown", (event) => {
  if (app.screen !== "atlas") return;
  if (event.code === "ArrowRight") app.worldIndex = (app.worldIndex + 1) % 6;
  else if (event.code === "ArrowLeft") app.worldIndex = (app.worldIndex + 5) % 6;
  else if (event.code === "ArrowDown") app.levelIndex = (app.levelIndex + 1) % LEVELS_PER_WORLD;
  else if (event.code === "ArrowUp") {
    app.levelIndex = (app.levelIndex + LEVELS_PER_WORLD - 1) % LEVELS_PER_WORLD;
  } else if (event.code === "Tab") {
    event.preventDefault();
    const modes = ["expedition", "timetrial", "fog", "keys", "chase", "endless"];
    app.modeId = modes[(modes.indexOf(app.modeId) + 1) % modes.length];
  } else return;
  unlockAudio();
  sfx.click();
});

// Deterministic screenshot states for the entry dossier.
const params = new URLSearchParams(location.search);
if (params.has("shot")) {
  applyShot(app, params.get("shot"));
  // Screenshot states are staged exactly; freeze the simulation so a
  // wandering warden cannot rewrite the scene before the shutter.
  app.frozen = true;
}
if (params.has("world")) app.worldIndex = Math.min(5, Math.max(0, Number(params.get("world")) || 0));
if (params.has("level")) app.levelIndex = Math.min(5, Math.max(0, Number(params.get("level")) || 0));
if (params.has("mode")) app.modeId = params.get("mode");
if (params.has("play")) startRun();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  app.buttons = [];
  app.hover = input.hoverId();
  app.t = t;
  if (app.screen === "play" && app.run) {
    if (!app.paused && !app.frozen) {
      const events = updateRun(app.run, dt, input.direction());
      for (const event of events) EVENT_SFX[event]?.();
      if (app.run.status !== "playing") recordResult();
    }
    drawGame(ctx, app);
    if (app.paused) drawPause(ctx, app);
    else if (app.run.status !== "playing") drawEnd(ctx, app);
  } else {
    drawAtlas(ctx, app);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
