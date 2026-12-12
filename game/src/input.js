// input.js — keyboard, mouse and touch for CHARTED.
//
// Held keys steer continuously (the newest direction wins, so corners
// feel responsive); a mouse click on a cell pathfinds and walks
// there; a touch swipe steers and a tap walks. Buttons are hit-tested
// against the rects the renderer registered this frame.

import { DIRS } from "./maze.js";

const KEY_DIRS = {
  ArrowUp: 0, KeyW: 0,
  ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2,
  ArrowLeft: 3, KeyA: 3,
};

export function createInput(canvas, handlers) {
  const held = []; // direction indexes, most recent last
  let hover = null;
  let touchStart = null;

  const press = (index) => {
    if (!held.includes(index)) held.push(index);
  };
  const release = (index) => {
    const at = held.indexOf(index);
    if (at !== -1) held.splice(at, 1);
  };

  window.addEventListener("keydown", (event) => {
    if (event.code in KEY_DIRS) {
      event.preventDefault();
      if (!event.repeat) {
        press(KEY_DIRS[event.code]);
        handlers.onSteer();
      }
      return;
    }
    if (["KeyP", "Escape"].includes(event.code)) handlers.onPause();
    else if (event.code === "KeyR") handlers.onRestart();
    else if (event.code === "KeyM") handlers.onMute();
    else if (event.code === "Enter" || event.code === "Space") handlers.onConfirm();
  });
  window.addEventListener("keyup", (event) => {
    if (event.code in KEY_DIRS) release(KEY_DIRS[event.code]);
  });
  window.addEventListener("blur", () => held.splice(0));

  const toLocal = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  canvas.addEventListener("pointermove", (event) => {
    const point = toLocal(event);
    const hit = handlers.buttons().find(
      (b) => point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h,
    );
    hover = hit ? hit.id : null;
    canvas.style.cursor = hit ? "pointer" : "default";
  });

  canvas.addEventListener("pointerdown", (event) => {
    handlers.onAnyInput();
    const point = toLocal(event);
    touchStart = { ...point, time: performance.now() };
    const hit = handlers.buttons().find(
      (b) => point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h,
    );
    if (hit) {
      handlers.onButton(hit.id);
      touchStart = null;
      return;
    }
    handlers.onBoardPoint(point, false);
  });

  canvas.addEventListener("pointerup", (event) => {
    if (!touchStart) return;
    const point = toLocal(event);
    const dx = point.x - touchStart.x;
    const dy = point.y - touchStart.y;
    if (Math.hypot(dx, dy) > 36) {
      // A swipe steers one step in its dominant direction.
      const index = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
      handlers.onSwipe(DIRS[index]);
    }
    touchStart = null;
  });

  return {
    /** The direction to walk this frame, or null. */
    direction() {
      return held.length ? DIRS[held[held.length - 1]] : null;
    },
    hoverId() {
      return hover;
    },
    clearHeld() {
      held.splice(0);
    },
  };
}
