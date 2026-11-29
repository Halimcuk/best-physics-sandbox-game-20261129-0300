// Mouse, touch and keyboard input. Pointer positions are converted to the
// game's logical coordinates. A click is a pointer press and release without
// much movement; the loop polls takeClick() once per frame, so a click is
// never lost and never counted twice. One-shot key presses (start, pause,
// rotate, run) are queued as bit flags the same way.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_ROTATE = 4;
export const ACTION_RUN = 8;

const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const ROTATE = new Set(['KeyR']);
const RUN = new Set(['KeyG']);

export function createInput(canvas, toLogical) {
  let actions = 0;
  let pointer = { x: 0, y: 0, down: false, inside: false, button: 0 };
  let downAt = null;
  let clicked = null;

  window.addEventListener('keydown', (event) => {
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (ROTATE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_ROTATE;
    } else if (RUN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RUN;
    } else {
      return;
    }
    event.preventDefault();
  });
  window.addEventListener('blur', () => {
    pointer.down = false;
    downAt = null;
  });

  function locate(event) {
    const rect = canvas.getBoundingClientRect();
    return toLogical(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height);
  }

  canvas.addEventListener('pointermove', (event) => {
    const at = locate(event);
    pointer.x = at.x;
    pointer.y = at.y;
    pointer.inside = true;
  });
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const at = locate(event);
    pointer.x = at.x;
    pointer.y = at.y;
    pointer.down = true;
    pointer.inside = true;
    pointer.button = event.button;
    downAt = { x: at.x, y: at.y, button: event.button };
  });
  canvas.addEventListener('pointerup', (event) => {
    const at = locate(event);
    pointer.x = at.x;
    pointer.y = at.y;
    pointer.down = false;
    if (downAt && Math.hypot(at.x - downAt.x, at.y - downAt.y) < 8) {
      clicked = { x: at.x, y: at.y, button: downAt.button };
    }
    downAt = null;
  });
  canvas.addEventListener('pointerleave', () => {
    pointer.inside = false;
    pointer.down = false;
    downAt = null;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    pointer() {
      return pointer;
    },
    /** The start of the current press (for dragging), or null. */
    pressStart() {
      return downAt;
    },
    /** One click since the last call, or null. */
    takeClick() {
      const click = clicked;
      clicked = null;
      return click;
    },
    /** The one-shot key presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
