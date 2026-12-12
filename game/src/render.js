// render.js — all canvas drawing for CHARTED.
//
// The look is a bright cartographer's atlas, deliberately unlike the
// dark-lantern maze: parchment floors, chunky coloured walls with a
// lit top edge, a dotted amber trail where you have walked, a glowing
// EXIT arch you can find at a glance, and a sidebar whose minimap
// visibly fills in as you chart the maze. Every world re-skins the
// same readable shapes (hedge, reef, dunes, basalt, ice, crystal), so
// screenshots stay legible even shrunk to a contact sheet.

import { DIRS, generateMaze, hashSeed } from "./maze.js";
import { KEY_COLORS, exitOpen, formatTime } from "./state.js";
import { MODES, WORLDS } from "./worlds.js";

const FONT = "'Trebuchet MS', 'Segoe UI', Verdana, sans-serif";

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { size = 16, color = "#fff", align = "left", weight = 700 } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

/** A clickable button; registers its rect for the input layer. */
export function button(ctx, buttons, id, x, y, w, h, label, opts = {}) {
  const { fill = "#ffb703", ink = "#332200", size = 17, hover = null } = opts;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 3;
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = hover === id ? "#ffd166" : fill;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 12);
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, { size, color: ink, align: "center" });
  buttons.push({ id, x, y, w, h });
}

function panel(ctx, x, y, w, h, fill) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.30)";
  ctx.shadowOffsetY = 5;
  ctx.shadowBlur = 14;
  rr(ctx, x, y, w, h, 18);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/** Deterministic per-cell hash for floor decorations. */
function cellHash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function drawBackdrop(ctx, W, H, palette, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, palette.sky);
  grad.addColorStop(1, palette.panel);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Faint contour rings, like an old survey map.
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(W * 0.88, H * 0.06, 60 + i * 55 + Math.sin(t * 0.4 + i) * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W * 0.04, H * 0.98, 50 + i * 48, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Board geometry for the play screen. */
export function boardLayout(W, H, maze) {
  const sideW = Math.min(320, W * 0.27);
  const headerH = 74;
  const availW = W - sideW - 56;
  const availH = H - headerH - 36;
  const cell = Math.floor(Math.min(availW / maze.w, availH / maze.h));
  const bw = cell * maze.w;
  const bh = cell * maze.h;
  return {
    cell, bw, bh,
    bx: 24 + (availW - bw) / 2,
    by: headerH + 12 + (availH - bh) / 2,
    sideX: W - sideW - 20, sideW, headerH,
  };
}

function drawFloorDecor(ctx, run, L, x, y, cx, cy) {
  const { palette, motif } = run.recipe.world;
  const r = cellHash(x, y, run.seed);
  const s = L.cell;
  ctx.save();
  ctx.globalAlpha = 0.5;
  if (motif === "leaves" && r < 0.4) {
    ctx.fillStyle = palette.wallTop;
    ctx.beginPath();
    ctx.ellipse(cx + (r - 0.2) * s, cy + (r * 7 % 1 - 0.5) * s * 0.6, s * 0.11, s * 0.05, r * 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === "bubbles" && r < 0.45) {
    ctx.strokeStyle = palette.wallTop;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx + (r - 0.22) * s, cy + ((r * 5) % 1 - 0.5) * s * 0.6, s * (0.06 + r * 0.08), 0, Math.PI * 2);
    ctx.stroke();
  } else if (motif === "dunes" && r < 0.5) {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy + s * 0.34, s * 0.3, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (motif === "embers" && r < 0.4) {
    ctx.fillStyle = "#ff8c42";
    ctx.beginPath();
    ctx.arc(cx + (r - 0.2) * s, cy + ((r * 9) % 1 - 0.5) * s * 0.6, s * 0.045, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === "snow" && r < 0.45) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx + (r - 0.22) * s, cy + ((r * 3) % 1 - 0.5) * s * 0.6, s * 0.05, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === "crystals" && r < 0.35) {
    ctx.fillStyle = palette.accent;
    const px = cx + (r - 0.17) * s;
    const py = cy + ((r * 11) % 1 - 0.5) * s * 0.5;
    ctx.beginPath();
    ctx.moveTo(px, py - s * 0.14);
    ctx.lineTo(px + s * 0.07, py + s * 0.1);
    ctx.lineTo(px - s * 0.07, py + s * 0.1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawMaze(ctx, run, L, t) {
  const { maze } = run;
  const { palette } = run.recipe.world;
  const s = L.cell;
  panel(ctx, L.bx - 12, L.by - 12, L.bw + 24, L.bh + 24, palette.panel);
  // Floors.
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      const cx = L.bx + x * s;
      const cy = L.by + y * s;
      ctx.fillStyle = (x + y) % 2 ? palette.floorA : palette.floorB;
      ctx.fillRect(cx, cy, s, s);
      drawFloorDecor(ctx, run, L, x, y, cx + s / 2, cy + s / 2);
    }
  }
  // Explored tint + dotted trail of where you have walked.
  ctx.save();
  ctx.fillStyle = palette.accent;
  ctx.globalAlpha = run.modeId === "fog" ? 0.10 : 0.16;
  for (const key of run.explored) {
    const [x, y] = key.split(",").map(Number);
    ctx.fillRect(L.bx + x * s, L.by + y * s, s, s);
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = palette.trail;
  ctx.lineWidth = Math.max(3, s * 0.14);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([0.1, s * 0.42]);
  ctx.beginPath();
  run.trail.forEach((c, i) => {
    const px = L.bx + (c.x + 0.5) * s;
    const py = L.by + (c.y + 0.5) * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();
  // Compass hint path.
  if (run.hintPath && run.time < run.hintUntil) {
    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.globalAlpha = 0.55 + Math.sin(t * 8) * 0.3;
    ctx.lineWidth = Math.max(3, s * 0.16);
    ctx.lineCap = "round";
    ctx.setLineDash([s * 0.3, s * 0.24]);
    ctx.beginPath();
    run.hintPath.forEach((c, i) => {
      const px = L.bx + (c.x + 0.5) * s;
      const py = L.by + (c.y + 0.5) * s;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }
  drawEntities(ctx, run, L, t);
  // Walls: thick rounded segments, dark base then lit top edge.
  const wallW = Math.max(5, s * 0.30);
  for (const pass of [0, 1]) {
    ctx.save();
    ctx.strokeStyle = pass === 0 ? palette.wallEdge : palette.wall;
    ctx.lineWidth = pass === 0 ? wallW + 3 : wallW;
    ctx.lineCap = "round";
    if (pass === 1) {
      ctx.shadowColor = "rgba(0,0,0,0.28)";
      ctx.shadowOffsetY = 3;
    }
    ctx.beginPath();
    for (let y = 0; y < maze.h; y++) {
      for (let x = 0; x < maze.w; x++) {
        const walls = maze.walls[y * maze.w + x];
        const cx = L.bx + x * s;
        const cy = L.by + y * s;
        if (walls & 1) { ctx.moveTo(cx, cy); ctx.lineTo(cx + s, cy); }
        if (walls & 8) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + s); }
        if (y === maze.h - 1 && (walls & 4)) { ctx.moveTo(cx, cy + s); ctx.lineTo(cx + s, cy + s); }
        if (x === maze.w - 1 && (walls & 2)) { ctx.moveTo(cx + s, cy); ctx.lineTo(cx + s, cy + s); }
      }
    }
    ctx.stroke();
    ctx.restore();
  }
  // Wall-top highlight dots at junctions, like studs on a hedge.
  ctx.save();
  ctx.fillStyle = palette.wallTop;
  for (let y = 0; y <= maze.h; y++) {
    for (let x = 0; x <= maze.w; x++) {
      ctx.beginPath();
      ctx.arc(L.bx + x * s, L.by + y * s, wallW * 0.30, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  // The exit arch and its label draw over the walls: the way out
  // must read at a glance from anywhere on the board.
  drawExit(ctx, run, L, t);
  drawActors(ctx, run, L, t);
  if (run.modeId === "fog") drawFog(ctx, run, L);
  drawParticles(ctx, run, L);
}

function drawFog(ctx, run, L) {
  const s = L.cell;
  const px = L.bx + (run.player.px + 0.5) * s;
  const py = L.by + (run.player.py + 0.5) * s;
  const radius = run.sight * s;
  const grad = ctx.createRadialGradient(px, py, radius * 0.35, px, py, radius * 1.25);
  grad.addColorStop(0, "rgba(8,12,28,0)");
  grad.addColorStop(0.75, "rgba(8,12,28,0.55)");
  grad.addColorStop(1, "rgba(8,12,28,0.94)");
  ctx.save();
  rr(ctx, L.bx - 6, L.by - 6, L.bw + 12, L.bh + 12, 14);
  ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(L.bx - 6, L.by - 6, L.bw + 12, L.bh + 12);
  ctx.restore();
}

function drawParticles(ctx, run, L) {
  const s = L.cell;
  for (const p of run.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(L.bx + p.x * s, L.by + p.y * s, p.size * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawKeyShape(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(3, s * 0.11);
  ctx.beginPath();
  ctx.arc(cx - s * 0.14, cy - s * 0.14, s * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.02, cy - s * 0.02);
  ctx.lineTo(cx + s * 0.3, cy + s * 0.3);
  ctx.stroke();
  ctx.fillRect(cx + s * 0.16, cy + s * 0.22, s * 0.16, s * 0.09);
  ctx.fillRect(cx + s * 0.27, cy + s * 0.11, s * 0.09, s * 0.16);
  ctx.restore();
}

function drawEntities(ctx, run, L, t) {
  const s = L.cell;
  const at = (c) => [L.bx + (c.x + 0.5) * s, L.by + (c.y + 0.5) * s];
  const { palette } = run.recipe.world;

  // Start flag.
  {
    const [cx, cy] = at(run.maze.start);
    ctx.fillStyle = "#8a5a2b";
    ctx.fillRect(cx - 2, cy - s * 0.34, 4, s * 0.68);
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(cx + 2, cy - s * 0.34);
    ctx.lineTo(cx + s * 0.34, cy - s * 0.22);
    ctx.lineTo(cx + 2, cy - s * 0.1);
    ctx.closePath();
    ctx.fill();
  }
  // Thorn traps.
  for (const trap of run.traps) {
    const [cx, cy] = at(trap);
    ctx.save();
    ctx.strokeStyle = "#5b8c3e";
    ctx.lineWidth = Math.max(2, s * 0.07);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * s * 0.2 - s * 0.1, cy + s * 0.28);
      ctx.quadraticCurveTo(cx + i * s * 0.2, cy - s * (0.18 + trap.sprung * 0.25), cx + i * s * 0.2 + s * 0.12, cy + s * 0.28);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Portals.
  run.portals.forEach((portal, i) => {
    const [cx, cy] = at(portal);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * (i ? -1.6 : 1.6));
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ["#c084fc", "#7ef0c9", "#ffd166"][k];
      ctx.lineWidth = Math.max(2.5, s * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, s * (0.34 - k * 0.09), k * 2.1, k * 2.1 + 4.2);
      ctx.stroke();
    }
    ctx.restore();
  });
  // Gems.
  const gemColors = ["#ff6b9d", "#2fd4c4", "#ffd166", "#c084fc"];
  for (const gem of run.gems) {
    if (gem.taken) continue;
    const [cx, cy] = at(gem);
    const bob = Math.sin(t * 3 + gem.x * 1.7 + gem.y) * s * 0.05;
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.shadowColor = gemColors[gem.hue];
    ctx.shadowBlur = 10;
    ctx.fillStyle = gemColors[gem.hue];
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.3);
    ctx.lineTo(s * 0.22, -s * 0.05);
    ctx.lineTo(0, s * 0.32);
    ctx.lineTo(-s * 0.22, -s * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.3);
    ctx.lineTo(s * 0.22, -s * 0.05);
    ctx.lineTo(-s * 0.22, -s * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Keys.
  for (const key of run.keys) {
    if (key.taken) continue;
    const [cx, cy] = at(key);
    ctx.save();
    ctx.shadowColor = KEY_COLORS[key.color];
    ctx.shadowBlur = 12;
    drawKeyShape(ctx, cx, cy + Math.sin(t * 2.6 + key.x) * s * 0.05, s, KEY_COLORS[key.color]);
    ctx.restore();
  }
  // Seals.
  for (const seal of run.seals) {
    if (seal.taken) continue;
    const [cx, cy] = at(seal);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 1.2);
    ctx.shadowColor = "#7ef0c9";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#7ef0c9";
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.38);
      ctx.lineTo(s * 0.11, 0);
      ctx.lineTo(-s * 0.11, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#0b3542";
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Power-ups: a labelled token per kind.
  const powerStyle = {
    compass: ["#e63946", "N"], boots: ["#f4845f", "»"], shield: ["#4cc9f0", "◆"],
    hourglass: ["#ffd166", "⧗"], glowstone: ["#ffe45e", "✦"], heart: ["#ff6b9d", "♥"],
  };
  for (const item of run.powerups) {
    if (item.taken) continue;
    const [cx, cy] = at(item);
    const [color, glyph] = powerStyle[item.kind] || ["#fff", "?"];
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy + Math.sin(t * 3 + item.x * 2) * s * 0.04, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(ctx, glyph, cx, cy + 1, { size: s * 0.36, color: "#1d2430", align: "center" });
    ctx.restore();
  }
  // Locked gates: a barred door across the passage.
  for (const gate of run.gates) {
    if (gate.open) continue;
    const mx = L.bx + ((gate.a.x + gate.b.x) / 2 + 0.5) * s;
    const my = L.by + ((gate.a.y + gate.b.y) / 2 + 0.5) * s;
    const vertical = gate.a.x !== gate.b.x;
    ctx.save();
    ctx.translate(mx, my);
    if (!vertical) ctx.rotate(Math.PI / 2);
    rr(ctx, -s * 0.16, -s * 0.52, s * 0.32, s * 1.04, 5);
    ctx.fillStyle = "#4a3220";
    ctx.fill();
    ctx.strokeStyle = KEY_COLORS[gate.color];
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = KEY_COLORS[gate.color];
    for (let i = -1; i <= 1; i++) ctx.fillRect(-s * 0.05, i * s * 0.32 - 3, s * 0.1, 6);
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = KEY_COLORS[gate.color];
    ctx.fill();
    ctx.fillStyle = "#241a10";
    ctx.beginPath();
    ctx.arc(0, -2, s * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-2, -2, 4, s * 0.12);
    ctx.restore();
  }
}

function drawExit(ctx, run, L, t) {
  const s = L.cell;
  const cx = L.bx + (run.maze.exit.x + 0.5) * s;
  const cy = L.by + (run.maze.exit.y + 0.5) * s;
  const open = exitOpen(run);
  const { palette } = run.recipe.world;
  ctx.save();
  // Light rays so the way out reads from across the board.
  if (open) {
    ctx.globalAlpha = 0.16 + Math.sin(t * 2.4) * 0.05;
    ctx.fillStyle = palette.exit;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.25;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * s * 1.5, cy + Math.sin(a) * s * 1.5);
      ctx.lineTo(cx + Math.cos(a + 0.22) * s * 1.5, cy + Math.sin(a + 0.22) * s * 1.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.shadowColor = open ? palette.exit : "#888";
  ctx.shadowBlur = open ? 22 : 4;
  // Arch.
  ctx.strokeStyle = open ? palette.exit : "#8d99ae";
  ctx.lineWidth = Math.max(4, s * 0.16);
  ctx.beginPath();
  ctx.arc(cx, cy + s * 0.34, s * 0.36, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.36, cy + s * 0.34);
  ctx.lineTo(cx - s * 0.36, cy + s * 0.46);
  ctx.moveTo(cx + s * 0.36, cy + s * 0.34);
  ctx.lineTo(cx + s * 0.36, cy + s * 0.46);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Door glow / sealed bars.
  ctx.fillStyle = open ? "rgba(255,240,180,0.9)" : "rgba(90,100,120,0.85)";
  ctx.beginPath();
  ctx.arc(cx, cy + s * 0.34, s * 0.27, Math.PI, 0);
  ctx.lineTo(cx + s * 0.27, cy + s * 0.46);
  ctx.lineTo(cx - s * 0.27, cy + s * 0.46);
  ctx.closePath();
  ctx.fill();
  if (!open) {
    ctx.strokeStyle = "#2b2d42";
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * s * 0.16, cy - s * 0.05);
      ctx.lineTo(cx + i * s * 0.16, cy + s * 0.46);
      ctx.stroke();
    }
  }
  // EXIT label on a ribbon.
  const label = open ? "EXIT" : "SEALED";
  ctx.font = `800 ${Math.max(11, s * 0.34)}px ${FONT}`;
  const w = ctx.measureText(label).width + 14;
  // Keep the ribbon on the board even when the exit hugs a corner.
  const labelX = Math.min(Math.max(cx, L.bx + w / 2 + 2), L.bx + L.bw - w / 2 - 2);
  const labelY = Math.max(cy - s * 0.78, L.by + 2);
  rr(ctx, labelX - w / 2, labelY, w, Math.max(17, s * 0.44), 8);
  ctx.fillStyle = open ? palette.exit : "#8d99ae";
  ctx.fill();
  text(ctx, label, labelX, labelY + Math.max(17, s * 0.44) / 2 + 1, {
    size: Math.max(11, s * 0.34), color: "#2b2000", align: "center", weight: 800,
  });
  ctx.restore();
}

function drawPlayer(ctx, run, L, t) {
  const s = L.cell;
  const p = run.player;
  const cx = L.bx + (p.px + 0.5) * s;
  const moving = p.t < 1;
  const bob = moving ? Math.abs(Math.sin(t * 16)) * s * 0.07 : Math.sin(t * 2.4) * s * 0.02;
  const cy = L.by + (p.py + 0.5) * s - bob;
  ctx.save();
  if (p.invuln > 0 && Math.floor(t * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(cx, L.by + (p.py + 0.88) * s, s * 0.3, s * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  if (p.shield) {
    ctx.strokeStyle = "rgba(76,201,240,0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.52, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Backpack and coat.
  ctx.fillStyle = "#b5651d";
  rr(ctx, cx - s * 0.34, cy - s * 0.02, s * 0.2, s * 0.34, 5);
  ctx.fill();
  ctx.fillStyle = "#0e7c86";
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.16, s * 0.3, s * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#17a2b8";
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.1, s * 0.24, s * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  // Scarf fluttering behind the facing direction.
  ctx.strokeStyle = "#ff6b6b";
  ctx.lineWidth = Math.max(4, s * 0.13);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.12);
  ctx.quadraticCurveTo(
    cx - p.facing.dx * s * 0.4,
    cy - s * 0.05 - p.facing.dy * s * 0.3 + Math.sin(t * 7) * s * 0.06,
    cx - p.facing.dx * s * 0.58,
    cy + s * 0.12 - p.facing.dy * s * 0.42,
  );
  ctx.stroke();
  // Head, eyes looking where you walk, explorer hat.
  ctx.fillStyle = "#ffd9b3";
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.24, s * 0.27, 0, Math.PI * 2);
  ctx.fill();
  const ex = p.facing.dx * s * 0.07;
  const ey = p.facing.dy * s * 0.05;
  ctx.fillStyle = "#20242e";
  ctx.beginPath();
  ctx.arc(cx - s * 0.1 + ex, cy - s * 0.24 + ey, s * 0.045, 0, Math.PI * 2);
  ctx.arc(cx + s * 0.1 + ex, cy - s * 0.24 + ey, s * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#20242e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx + ex, cy - s * 0.16 + ey, s * 0.09, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.fillStyle = "#e8a13a";
  ctx.beginPath();
  ctx.ellipse(cx, cy - s * 0.42, s * 0.4, s * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c97f1e";
  ctx.beginPath();
  ctx.ellipse(cx, cy - s * 0.48, s * 0.24, s * 0.16, 0, Math.PI, 0);
  ctx.fill();
  ctx.restore();
}

function drawWarden(ctx, run, L, warden, t) {
  const s = L.cell;
  const scale = warden.boss ? 1.45 : 1;
  const cx = L.bx + (warden.px + 0.5) * s;
  const cy = L.by + (warden.py + 0.5) * s + Math.sin(t * 3 + warden.px) * s * 0.04;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(cx, L.by + (warden.py + 0.9) * s, s * 0.32 * scale, s * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  if (warden.boss) {
    // Phase rings: one per seal taken, the boss visibly enrages.
    for (let i = 0; i < warden.phase; i++) {
      ctx.strokeStyle = `rgba(255,80,80,${0.75 - i * 0.18})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, s * (0.62 + i * 0.14) + Math.sin(t * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Hooded cloak with a tattered hem.
  const cloak = warden.boss ? "#3d0c2e" : "#2b2d42";
  const trim = warden.boss ? "#ff5964" : "#8d99ae";
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.52 * scale);
  ctx.quadraticCurveTo(cx + s * 0.42 * scale, cy - s * 0.3 * scale, cx + s * 0.36 * scale, cy + s * 0.44 * scale);
  ctx.lineTo(cx + s * 0.16 * scale, cy + s * 0.34 * scale);
  ctx.lineTo(cx, cy + s * 0.46 * scale);
  ctx.lineTo(cx - s * 0.16 * scale, cy + s * 0.34 * scale);
  ctx.lineTo(cx - s * 0.36 * scale, cy + s * 0.44 * scale);
  ctx.quadraticCurveTo(cx - s * 0.42 * scale, cy - s * 0.3 * scale, cx, cy - s * 0.52 * scale);
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Face void and glowing eyes.
  ctx.fillStyle = "#0d0d17";
  ctx.beginPath();
  ctx.ellipse(cx, cy - s * 0.2 * scale, s * 0.2 * scale, s * 0.24 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  const ex = warden.facing.dx * s * 0.05;
  const ey = warden.facing.dy * s * 0.04;
  ctx.save();
  ctx.shadowColor = warden.boss ? "#ff5964" : "#ffd166";
  ctx.shadowBlur = 9;
  ctx.fillStyle = warden.boss ? "#ff5964" : "#ffd166";
  ctx.beginPath();
  ctx.arc(cx - s * 0.09 * scale + ex, cy - s * 0.22 * scale + ey, s * 0.05 * scale, 0, Math.PI * 2);
  ctx.arc(cx + s * 0.09 * scale + ex, cy - s * 0.22 * scale + ey, s * 0.05 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (warden.boss) {
    // Horned crown of the Warden.
    ctx.fillStyle = "#ffd166";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + side * s * 0.18, cy - s * 0.62);
      ctx.quadraticCurveTo(cx + side * s * 0.52, cy - s * 0.78, cx + side * s * 0.58, cy - s * 0.42);
      ctx.quadraticCurveTo(cx + side * s * 0.34, cy - s * 0.52, cx + side * s * 0.2, cy - s * 0.44);
      ctx.closePath();
      ctx.fill();
    }
    text(ctx, "WARDEN", cx, cy - s * 0.95, {
      size: Math.max(11, s * 0.3), color: "#ff5964", align: "center", weight: 800,
    });
  }
  ctx.restore();
}

function drawActors(ctx, run, L, t) {
  for (const warden of run.wardens) drawWarden(ctx, run, L, warden, t);
  if (run.boss) drawWarden(ctx, run, L, run.boss, t);
  drawPlayer(ctx, run, L, t);
  drawExitCompass(ctx, run, L, t);
}

/**
 * A small compass arrow orbiting the player, pointing at the exit
 * gate (or at the nearest unclaimed seal on a boss chart). It never
 * solves the maze — walls still rule — but the goal is never lost,
 * which keeps a wrong turn a cost in seconds rather than despair.
 * In fog mode it only appears once the exit has been charted.
 */
function drawExitCompass(ctx, run, L, t) {
  const s = L.cell;
  let target = run.maze.exit;
  if (run.recipe.seals && !exitOpen(run)) {
    const left = run.seals.filter((seal) => !seal.taken);
    if (left.length) {
      target = left.sort((a, b) =>
        Math.hypot(a.x - run.player.px, a.y - run.player.py) -
        Math.hypot(b.x - run.player.px, b.y - run.player.py))[0];
    }
  }
  const dx = target.x - run.player.px;
  const dy = target.y - run.player.py;
  const dist = Math.hypot(dx, dy);
  if (dist < 2.2) return;
  if (run.modeId === "fog" && !run.explored.has(`${target.x},${target.y}`)) return;
  const angle = Math.atan2(dy, dx);
  const cx = L.bx + (run.player.px + 0.5) * s + Math.cos(angle) * s * 0.85;
  const cy = L.by + (run.player.py + 0.5) * s + Math.sin(angle) * s * 0.85
    + Math.sin(t * 4) * 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.shadowColor = run.recipe.world.palette.exit;
  ctx.shadowBlur = 8;
  ctx.fillStyle = run.recipe.world.palette.exit;
  ctx.beginPath();
  ctx.moveTo(s * 0.22, 0);
  ctx.lineTo(-s * 0.14, -s * 0.15);
  ctx.lineTo(-s * 0.05, 0);
  ctx.lineTo(-s * 0.14, s * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** The minimap: dark where uncharted, lit where you have been. */
function drawMinimap(ctx, run, x, y, w, h) {
  const { maze } = run;
  const { palette } = run.recipe.world;
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fill();
  const cell = Math.min((w - 16) / maze.w, (h - 16) / maze.h);
  const ox = x + (w - cell * maze.w) / 2;
  const oy = y + (h - cell * maze.h) / 2;
  for (let cy = 0; cy < maze.h; cy++) {
    for (let cx = 0; cx < maze.w; cx++) {
      if (!run.explored.has(`${cx},${cy}`)) continue;
      ctx.fillStyle = palette.floorA;
      ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, cell);
      ctx.fillStyle = palette.wall;
      const walls = maze.walls[cy * maze.w + cx];
      const lw = Math.max(1.4, cell * 0.24);
      if (walls & 1) ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, lw);
      if (walls & 8) ctx.fillRect(ox + cx * cell, oy + cy * cell, lw, cell);
      if (walls & 4) ctx.fillRect(ox + cx * cell, oy + (cy + 1) * cell - lw, cell, lw);
      if (walls & 2) ctx.fillRect(ox + (cx + 1) * cell - lw, oy + cy * cell, lw, cell);
    }
  }
  ctx.fillStyle = palette.trail;
  for (const c of run.trail) {
    ctx.beginPath();
    ctx.arc(ox + (c.x + 0.5) * cell, oy + (c.y + 0.5) * cell, Math.max(1.6, cell * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
  if (run.explored.has(`${maze.exit.x},${maze.exit.y}`)) {
    ctx.fillStyle = palette.exit;
    ctx.beginPath();
    ctx.arc(ox + (maze.exit.x + 0.5) * cell, oy + (maze.exit.y + 0.5) * cell, Math.max(3, cell * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#0e7c86";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(ox + (run.player.px + 0.5) * cell, oy + (run.player.py + 0.5) * cell, Math.max(3.5, cell * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function statCard(ctx, x, y, w, label, value, palette, alert = false) {
  rr(ctx, x, y, w, 58, 12);
  ctx.fillStyle = alert ? "rgba(255,80,80,0.85)" : "rgba(255,255,255,0.10)";
  ctx.fill();
  text(ctx, label, x + w / 2, y + 15, {
    size: 12, color: palette.panelInk, align: "center", weight: 700,
  });
  text(ctx, value, x + w / 2, y + 39, {
    size: 24, color: alert ? "#ffffff" : palette.panelInk, align: "center", weight: 800,
  });
}

function drawSidebar(ctx, run, L, view) {
  const { palette } = run.recipe.world;
  const x = L.sideX;
  const w = L.sideW;
  let y = L.headerH + 12;
  panel(ctx, x, y, w, view.H - y - 18, palette.panel);
  const innerX = x + 16;
  const innerW = w - 32;
  y += 16;
  // Timed and counted: the two numbers every run is judged by.
  const cardW = (innerW - 16) / 3;
  const clock = run.modeId === "timetrial" ? formatTime(run.timeLeft) : formatTime(run.time);
  statCard(ctx, innerX, y, cardW, run.modeId === "timetrial" ? "TIME LEFT" : "TIME", clock, palette,
    run.modeId === "timetrial" && run.timeLeft < 15);
  statCard(ctx, innerX + cardW + 8, y, cardW, "STEPS", String(run.steps), palette);
  statCard(ctx, innerX + (cardW + 8) * 2, y, cardW, "SCORE", String(run.score), palette);
  y += 70;
  text(ctx, "♥".repeat(Math.max(0, run.hearts)) + "♡".repeat(Math.max(0, 3 - run.hearts)),
    innerX, y + 12, { size: 26, color: "#ff6b9d" });
  text(ctx, `◆ ${run.gemsGot}/${run.gems.length}`, innerX + innerW * 0.42, y + 12,
    { size: 19, color: palette.panelInk });
  if (run.recipe.seals) {
    text(ctx, `✦ ${run.sealsGot}/${run.recipe.seals} seals`, innerX + innerW * 0.68, y + 12,
      { size: 17, color: "#7ef0c9" });
  }
  y += 34;
  if (run.keysHeld.length || run.gates.some((g) => !g.open)) {
    text(ctx, "Keys:", innerX, y + 10, { size: 15, color: palette.panelInk });
    run.keysHeld.forEach((color, i) => {
      drawKeyShape(ctx, innerX + 58 + i * 34, y + 10, 26, KEY_COLORS[color]);
    });
    const locked = run.gates.filter((g) => !g.open).length;
    text(ctx, locked ? `${locked} gate(s) locked` : "all gates open",
      innerX + innerW, y + 10, { size: 14, color: palette.panelInk, align: "right" });
    y += 30;
  }
  // The map that fills as you go.
  text(ctx, "CHARTED MAP", innerX, y + 8, { size: 13, color: palette.accent, weight: 800 });
  text(ctx, `${run.chartedPct}%`, innerX + innerW, y + 8,
    { size: 20, color: palette.panelInk, align: "right", weight: 800 });
  y += 20;
  const mapH = Math.min(230, innerW * (run.maze.h / run.maze.w));
  drawMinimap(ctx, run, innerX, y, innerW, mapH);
  y += mapH + 12;
  rr(ctx, innerX, y, innerW, 64, 12);
  ctx.fillStyle = "rgba(255,183,3,0.16)";
  ctx.fill();
  const objective = run.recipe.seals && !exitOpen(run)
    ? `Gather ${run.recipe.seals} seals, then reach the EXIT`
    : run.gates.some((g) => !g.open) && !run.keysHeld.length
      ? "Find a key, open its gate, reach the EXIT"
      : "Reach the glowing EXIT gate";
  text(ctx, "OBJECTIVE", innerX + 12, y + 14, { size: 11, color: "#ffd166", weight: 800 });
  // Two short lines at most, never spilling past the panel edge.
  const words = objective.split(" ");
  let line1 = "";
  let line2 = "";
  for (const word of words) {
    if ((line1 + " " + word).trim().length <= 34 && !line2) line1 = (line1 + " " + word).trim();
    else line2 = (line2 + " " + word).trim();
  }
  text(ctx, line1, innerX + 12, y + 33, { size: 15, color: palette.panelInk });
  if (line2) text(ctx, line2, innerX + 12, y + 50, { size: 15, color: palette.panelInk });
  y += 76;
  if (run.message && run.time < run.messageUntil) {
    const size = run.message.length > 36 ? 12.5 : 15;
    text(ctx, run.message, x + w / 2, y + 10,
      { size, color: palette.accent, align: "center" });
  }
  y += 30;
  text(ctx, `Par ${formatTime(run.par.seconds)} · ${run.par.steps} steps`, innerX, y,
    { size: 13.5, color: palette.panelInk });
  y += 24;
  text(ctx, "Arrows / WASD move · click a cell to walk", innerX, y,
    { size: 13, color: palette.panelInk });
  y += 20;
  text(ctx, "P pause · R restart · M sound", innerX, y,
    { size: 13, color: palette.panelInk });
  const footY = view.H - 18 - 16 - 44;
  const bw = (innerW - 16) / 3;
  const ghost = { fill: "rgba(255,255,255,0.14)", ink: palette.panelInk, size: 15, hover: view.hover };
  button(ctx, view.buttons, "pause", innerX, footY, bw, 44, "Pause", ghost);
  button(ctx, view.buttons, "restart", innerX + bw + 8, footY, bw, 44, "Restart", ghost);
  button(ctx, view.buttons, "atlas", innerX + (bw + 8) * 2, footY, bw, 44, "Atlas", ghost);
}

function drawHeader(ctx, run, view) {
  const { palette } = run.recipe.world;
  const mode = MODES.find((m) => m.id === run.modeId);
  text(ctx, "CHARTED", 26, 34, { size: 34, color: palette.ink, weight: 900 });
  text(ctx, "Atlas of the Shifting Maze", 26, 60, { size: 15, color: palette.ink });
  text(ctx, run.recipe.title, view.W / 2 - 90, 34,
    { size: 27, color: palette.ink, align: "center", weight: 800 });
  text(ctx, `${mode.name} · ${run.maze.w}×${run.maze.h} · ${run.maze.algorithm} maze`,
    view.W / 2 - 90, 60, { size: 15, color: palette.ink, align: "center" });
}

/** The full play screen. */
export function drawGame(ctx, view) {
  const { run, W, H, t } = view;
  const { palette } = run.recipe.world;
  drawBackdrop(ctx, W, H, palette, t);
  drawHeader(ctx, run, view);
  const L = boardLayout(W, H, run.maze);
  ctx.save();
  if (run.shake > 0) {
    ctx.translate((Math.random() - 0.5) * run.shake * 18, (Math.random() - 0.5) * run.shake * 18);
  }
  drawMaze(ctx, run, L, t);
  ctx.restore();
  drawSidebar(ctx, run, L, view);
  if (run.hitFlash > 0) {
    ctx.fillStyle = `rgba(255,40,40,${run.hitFlash * 0.35})`;
    ctx.fillRect(0, 0, W, H);
  }
  view.layout = L;
}

// ---- Atlas (menu) screen -------------------------------------------------

const previewCache = new Map();
function worldPreview(world) {
  if (!previewCache.has(world.id)) {
    previewCache.set(world.id, generateMaze({
      w: 13, h: 9, seed: hashSeed(`preview-${world.id}`),
      algorithm: world.algorithm, braid: 0.35,
    }));
  }
  return previewCache.get(world.id);
}

function drawMiniMaze(ctx, maze, palette, x, y, w, h) {
  const cell = Math.min(w / maze.w, h / maze.h);
  const ox = x + (w - cell * maze.w) / 2;
  const oy = y + (h - cell * maze.h) / 2;
  ctx.fillStyle = palette.floorA;
  ctx.fillRect(ox, oy, cell * maze.w, cell * maze.h);
  ctx.strokeStyle = palette.wall;
  ctx.lineWidth = Math.max(2, cell * 0.3);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let cy = 0; cy < maze.h; cy++) {
    for (let cx = 0; cx < maze.w; cx++) {
      const walls = maze.walls[cy * maze.w + cx];
      const px = ox + cx * cell;
      const py = oy + cy * cell;
      if (walls & 1) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (cy === maze.h - 1 && (walls & 4)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (cx === maze.w - 1 && (walls & 2)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();
  ctx.fillStyle = palette.exit;
  ctx.beginPath();
  ctx.arc(ox + (maze.exit.x + 0.5) * cell, oy + (maze.exit.y + 0.5) * cell, cell * 0.34, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * The atlas: six world cards with live maze previews, the level row
 * for the chosen world, six mode chips, and one big embark button.
 */
export function drawAtlas(ctx, view) {
  const { W, H, t, progress } = view;
  const world = WORLDS[view.worldIndex];
  drawBackdrop(ctx, W, H, world.palette, t);
  text(ctx, "CHARTED", W / 2, 52, { size: 58, color: world.palette.ink, align: "center", weight: 900 });
  text(ctx, "Atlas of the Shifting Maze — 36 charts · 6 worlds · 6 modes · 6 Warden bosses",
    W / 2, 92, { size: 19, color: world.palette.ink, align: "center" });
  const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);
  text(ctx, `★ ${totalStars} stars charted${progress.endlessBest ? ` · endless best ${progress.endlessBest}` : ""}`,
    W / 2, 120, { size: 16, color: world.palette.ink, align: "center" });

  const margin = 36;
  const cardW = (W - margin * 2 - 5 * 14) / 6;
  const cardY = 142;
  WORLDS.forEach((w2, i) => {
    const x = margin + i * (cardW + 14);
    const selected = i === view.worldIndex;
    panel(ctx, x, cardY, cardW, 196, w2.palette.panel);
    if (selected) {
      rr(ctx, x - 3, cardY - 3, cardW + 6, 202, 20);
      ctx.strokeStyle = "#ffb703";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    drawMiniMaze(ctx, worldPreview(w2), w2.palette, x + 10, cardY + 12, cardW - 20, 104);
    text(ctx, w2.name, x + cardW / 2, cardY + 138,
      { size: 16.5, color: w2.palette.panelInk, align: "center", weight: 800 });
    text(ctx, w2.algorithm, x + cardW / 2, cardY + 160,
      { size: 13, color: w2.palette.accent, align: "center" });
    const stars = [0, 1, 2, 3, 4, 5]
      .reduce((sum, lv) => sum + (progress.stars[`${i}-${lv}`] || 0), 0);
    text(ctx, `★ ${stars}/18`, x + cardW / 2, cardY + 180,
      { size: 14, color: "#ffd166", align: "center" });
    view.buttons.push({ id: `world-${i}`, x, y: cardY, w: cardW, h: 196 });
  });

  // Level row for the chosen world; the sixth is the boss gate.
  const levelY = cardY + 222;
  text(ctx, world.tagline, margin, levelY + 6, { size: 17, color: world.palette.ink });
  const lvW = 118;
  for (let lv = 0; lv < 6; lv++) {
    const x = W - margin - (6 - lv) * (lvW + 10) + 10;
    const globalIndex = view.worldIndex * 6 + lv;
    const locked = globalIndex > progress.unlocked && view.modeId === "expedition";
    const selected = lv === view.levelIndex;
    const label = lv === 5 ? "BOSS" : `Chart ${lv + 1}`;
    const stars = progress.stars[`${view.worldIndex}-${lv}`] || 0;
    button(ctx, view.buttons, `level-${lv}`, x, levelY - 16, lvW, 52,
      locked ? `🔒 ${label}` : `${label}${stars ? ` ${"★".repeat(stars)}` : ""}`,
      {
        fill: selected ? "#ffb703" : locked ? "rgba(120,120,120,0.55)" : "rgba(255,255,255,0.85)",
        ink: "#2b2000", size: 16, hover: view.hover,
      });
  }

  // Mode chips.
  const modeY = levelY + 58;
  const chipW = (W - margin * 2 - 5 * 12) / 6;
  MODES.forEach((mode, i) => {
    const x = margin + i * (chipW + 12);
    const selected = mode.id === view.modeId;
    panel(ctx, x, modeY, chipW, 96, selected ? "#ffb703" : "rgba(20,26,38,0.82)");
    text(ctx, mode.name, x + chipW / 2, modeY + 24,
      { size: 16.5, color: selected ? "#2b2000" : "#ffffff", align: "center", weight: 800 });
    wrapText(ctx, mode.blurb, x + chipW / 2, modeY + 48, chipW - 18, 15,
      selected ? "#4a3600" : "#d7dee8");
    view.buttons.push({ id: `mode-${mode.id}`, x, y: modeY, w: chipW, h: 96 });
  });

  const embarkY = modeY + 122;
  button(ctx, view.buttons, "embark", W / 2 - 190, embarkY, 380, 62,
    view.modeId === "endless" ? "▶  Begin the Endless Atlas" : `▶  Chart ${world.name} ${view.levelIndex + 1}`,
    { size: 22, hover: view.hover });
  text(ctx, "Move: arrows / WASD / click a cell · P pause · R restart · M sound",
    W / 2, embarkY + 88, { size: 15, color: world.palette.ink, align: "center" });
}

function wrapText(ctx, str, cx, y, maxW, lineH, color) {
  ctx.font = `600 13.5px ${FONT}`;
  const words = str.split(" ");
  let line = "";
  let lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, cx, y + lines * lineH, { size: 13.5, color, align: "center", weight: 600 });
      line = word;
      lines++;
      if (lines >= 3) return;
    } else line = trial;
  }
  if (line) text(ctx, line, cx, y + lines * lineH, { size: 13.5, color, align: "center", weight: 600 });
}

// ---- Overlays: pause / help, victory, defeat ------------------------------

function overlayPanel(ctx, view, title, subtitle) {
  const { W, H } = view;
  ctx.fillStyle = "rgba(10,14,24,0.62)";
  ctx.fillRect(0, 0, W, H);
  const w = Math.min(560, W - 80);
  const h = 470;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  panel(ctx, x, y, w, h, "#16202e");
  text(ctx, title, W / 2, y + 52, { size: 36, color: "#ffffff", align: "center", weight: 900 });
  if (subtitle) {
    text(ctx, subtitle, W / 2, y + 88, { size: 16, color: "#b9c6d4", align: "center" });
  }
  return { x, y, w, h };
}

export function drawPause(ctx, view) {
  const box = overlayPanel(ctx, view, "Paused", view.run.recipe.title);
  const lines = [
    "Arrows / WASD — walk the corridors",
    "Click any cell — pathfind and walk there",
    "Touch — swipe to steer",
    "P / Esc — pause · R — restart chart · M — sound",
    "",
    "◆ gems +100 · keys open matching gates",
    "✦ seals unbar a boss exit · compass reveals the route",
    "Wardens hunt by sight — break line of pursuit in loops",
    "Your charted map fills as you explore; stars reward",
    "a fast, short, gem-rich route under par.",
  ];
  lines.forEach((line, i) => {
    text(ctx, line, box.x + 56, box.y + 132 + i * 27,
      { size: 16.5, color: "#e6edf5", weight: 600 });
  });
  button(ctx, view.buttons, "resume", view.W / 2 - 220, box.y + box.h - 76, 200, 52,
    "Resume", { size: 19, hover: view.hover });
  button(ctx, view.buttons, "atlas", view.W / 2 + 20, box.y + box.h - 76, 200, 52,
    "Atlas", { fill: "rgba(255,255,255,0.16)", ink: "#ffffff", size: 19, hover: view.hover });
}

export function drawEnd(ctx, view) {
  const { run } = view;
  const won = run.status === "won";
  const box = overlayPanel(ctx, view,
    won ? "Chart Complete!" : "Expedition Lost",
    won ? run.recipe.title : run.loseReason || "");
  if (won && run.result) {
    for (let i = 0; i < 3; i++) {
      const filled = i < run.result.stars;
      text(ctx, filled ? "★" : "☆", view.W / 2 + (i - 1) * 84, box.y + 142,
        { size: 64, color: filled ? "#ffd166" : "#5a6a7a", align: "center", weight: 900 });
    }
  }
  const rows = [
    ["Time", `${formatTime(run.time)}  (par ${formatTime(run.par.seconds)})`],
    ["Steps", `${run.steps}  (par ${run.par.steps})`],
    ["Gems", `${run.gemsGot} / ${run.gems.length}`],
    ["Map charted", `${run.chartedPct}%`],
    ["Hearts left", "♥".repeat(Math.max(0, run.hearts)) || "—"],
    ["Score", String(run.score)],
  ];
  rows.forEach(([label, value], i) => {
    const y = box.y + (won ? 196 : 150) + i * 34;
    text(ctx, label, box.x + 80, y, { size: 17, color: "#b9c6d4", weight: 600 });
    text(ctx, value, box.x + box.w - 80, y,
      { size: 19, color: "#ffffff", align: "right", weight: 800 });
  });
  const btnY = box.y + box.h - 76;
  if (won) {
    button(ctx, view.buttons, "next", view.W / 2 - 330, btnY, 200, 52,
      "Next chart ▶", { size: 19, hover: view.hover });
    button(ctx, view.buttons, "restart", view.W / 2 - 110, btnY, 200, 52,
      "Replay", { fill: "rgba(255,255,255,0.16)", ink: "#ffffff", size: 19, hover: view.hover });
    button(ctx, view.buttons, "atlas", view.W / 2 + 110, btnY, 200, 52,
      "Atlas", { fill: "rgba(255,255,255,0.16)", ink: "#ffffff", size: 19, hover: view.hover });
  } else {
    button(ctx, view.buttons, "restart", view.W / 2 - 220, btnY, 200, 52,
      "Try again", { size: 19, hover: view.hover });
    button(ctx, view.buttons, "atlas", view.W / 2 + 20, btnY, 200, 52,
      "Atlas", { fill: "rgba(255,255,255,0.16)", ink: "#ffffff", size: 19, hover: view.hover });
  }
}
