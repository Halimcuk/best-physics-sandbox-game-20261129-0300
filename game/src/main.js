// Boot and the one loop: input is read every frame, the sandbox advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// build, run, paused and goal-complete. Hold T while running to light every
// thruster, or click a thruster to toggle it alone.
//
// ?seed=N fixes the random pattern. ?shot=cover|collapse|toolbar|result (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, STEP, TOOLBAR_ORDER } from './config.js';
import { createRandom } from './random.js';
import { createSandbox, EVENT_BASKET, EVENT_GOAL, EVENT_STAR, MODE_BUILD, MODE_GOAL, MODE_PAUSED, MODE_RUN, MODE_TITLE } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_ROTATE, ACTION_RUN, createInput } from './input.js';
import { createRenderer, SCREEN_BUILD, SCREEN_GOAL, SCREEN_PAUSED, SCREEN_RUN, SCREEN_TITLE, toolbarButtons } from './render.js';
import { stageShot } from './shots.js';
import { playClick, playErase, playGoal, playPlace, playStar, playThud } from './sound.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const sandbox = createSandbox(createRandom(seed));
const renderer = createRenderer(canvas);
const state = sandbox.state;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

/** Convert a client offset inside the canvas to logical game coordinates. */
function toLogical(clientX, clientY, rectW, rectH) {
  const scale = Math.min(rectW / FIELD.width, rectH / FIELD.height);
  const offsetX = (rectW - FIELD.width * scale) / 2;
  const offsetY = (rectH - FIELD.height * scale) / 2;
  return { x: (clientX - offsetX) / scale, y: (clientY - offsetY) / scale };
}

function runShot(name) {
  const scene = stageShot(name, sandbox);
  // The toolbar scene shows a ghost thruster mid-placement at a fixed spot.
  const pointer = name === 'toolbar' ? { x: 720, y: 300, down: false, inside: true } : { x: 0, y: 0, down: false, inside: false };
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen, 0, pointer);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, toLogical);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let thrusterKeyHeld = false;

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyT') thrusterKeyHeld = true;
    const digit = Number.parseInt(event.code.replace('Digit', ''), 10);
    if (event.code.startsWith('Digit') && digit >= 1 && digit <= TOOLBAR_ORDER.length) {
      state.selectedPart = TOOLBAR_ORDER[digit - 1];
      state.springFirst = null;
      playClick();
    }
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'KeyT') thrusterKeyHeld = false;
  });

  function announce(message) {
    status.textContent = message;
  }

  function setMode(mode) {
    state.mode = mode;
    screen = mode === MODE_TITLE ? SCREEN_TITLE : mode === MODE_BUILD ? SCREEN_BUILD : mode === MODE_RUN ? SCREEN_RUN : mode === MODE_PAUSED ? SCREEN_PAUSED : SCREEN_GOAL;
  }

  function startBuilding() {
    sandbox.reset(false);
    setMode(MODE_BUILD);
    announce('Building. Pick a part from the toolbar, then click the field to place it. Space runs the physics.');
  }

  function runPhysics() {
    setMode(MODE_RUN);
    announce('Running. Hold T to light the thrusters. Space pauses.');
  }

  function pausePhysics() {
    setMode(MODE_PAUSED);
    announce('Paused.');
  }

  function endGoal() {
    setMode(MODE_GOAL);
    if (state.score > best) {
      best = state.score;
      saveBest(best);
    }
    announce(`All stars down! Score ${state.score}. Best ${best}.`);
  }

  /** A toolbar button hit at logical (x, y), or null. */
  function toolbarHit(x, y) {
    for (const button of toolbarButtons(screen)) {
      if (x >= button.x && x <= button.x + button.w && y >= button.y && y <= button.y + button.h) return button;
    }
    return null;
  }

  function handleToolbar(button) {
    if (button.kind === 'part') {
      state.selectedPart = button.part;
      state.springFirst = null;
      playClick();
      return;
    }
    if (button.action === 'run') {
      if (screen === SCREEN_RUN) pausePhysics();
      else if (screen === SCREEN_BUILD || screen === SCREEN_PAUSED) runPhysics();
      playClick();
    } else if (button.action === 'reset') {
      sandbox.reset(true);
      setMode(MODE_BUILD);
      playClick();
    } else if (button.action === 'clear') {
      sandbox.reset(true);
      setMode(MODE_BUILD);
      playClick();
    } else if (button.action.startsWith('preset-')) {
      sandbox.applyPreset(button.action.slice('preset-'.length));
      playPlace();
    }
  }

  function handleFieldClick(click) {
    if (click.y > FIELD.toolbarY) return;
    if (state.selectedPart === 'eraser') {
      if (sandbox.eraseAt(click.x, click.y)) playErase();
      return;
    }
    if (screen === SCREEN_RUN) {
      // While running, clicking a thruster toggles it alone.
      const body = sandbox.bodyAt(click.x, click.y);
      if (body && body.thruster) {
        body.thrustOn = !body.thrustOn;
        body.thrustKeyLit = false;
        playClick();
      }
      return;
    }
    if (sandbox.placeAt(click.x, click.y)) playPlace();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_ROTATE) {
      state.ghostAngle += Math.PI / 4;
      if (state.ghostAngle >= Math.PI) state.ghostAngle -= Math.PI;
    }
    if (actions & ACTION_RUN) {
      if (screen === SCREEN_BUILD || screen === SCREEN_PAUSED) runPhysics();
      else if (screen === SCREEN_RUN) pausePhysics();
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE) startBuilding();
      else if (screen === SCREEN_GOAL) startBuilding();
      else if (screen === SCREEN_BUILD) runPhysics();
      else if (screen === SCREEN_PAUSED) runPhysics();
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_RUN) pausePhysics();
      else if (screen === SCREEN_PAUSED) runPhysics();
      else if (screen === SCREEN_BUILD) setMode(MODE_TITLE);
    }
    const click = input.takeClick();
    if (click) {
      if (screen === SCREEN_TITLE || screen === SCREEN_GOAL) {
        if (click.y <= FIELD.toolbarY) startBuilding();
        return;
      }
      const button = toolbarHit(click.x, click.y);
      if (button) handleToolbar(button);
      else handleFieldClick(click);
    }
  }

  function step() {
    // Held T lights every thruster while the physics runs; releasing T puts
    // out only the ones the key lit, so a clicked-on thruster stays lit.
    if (screen === SCREEN_RUN) {
      for (const body of state.bodies) {
        if (!body.thruster) continue;
        if (thrusterKeyHeld) {
          body.thrustOn = true;
          body.thrustKeyLit = true;
        } else if (body.thrustKeyLit) {
          body.thrustOn = false;
          body.thrustKeyLit = false;
        }
      }
    }
    // Drag a part with the pointer in build mode.
    const pointer = input.pointer();
    if (screen === SCREEN_BUILD && pointer.down && pointer.y <= FIELD.toolbarY) {
      const press = input.pressStart();
      if (press && !state.dragged) {
        const body = sandbox.bodyAt(press.x, press.y);
        if (body && state.selectedPart !== 'eraser') state.dragged = body;
      }
      if (state.dragged) sandbox.dragTo(pointer.x, pointer.y);
    } else if (state.dragged) {
      state.dragged = null;
    }
    const events = sandbox.step(STEP);
    if (events & EVENT_STAR) playStar();
    if (events & EVENT_BASKET) playStar();
    if (events & EVENT_GOAL) {
      playGoal();
      endGoal();
    }
    for (const impact of state.lastImpacts || []) playThud(impact.strength);
    state.lastImpacts = [];
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_RUN || screen === SCREEN_BUILD) {
      while (accumulator >= STEP && (screen === SCREEN_RUN || screen === SCREEN_BUILD)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(state, screen, best, input.pointer());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RUN) pausePhysics();
  });

  announce('Tumbleworks. Press Space or click to start building.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
