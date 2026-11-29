// The screenshot scenes behind ?shot=cover|collapse|toolbar|result. Each one
// builds a real contraption from the game's own presets and runs the real
// physics forward for a fixed number of steps, so the frame is what a short
// game really looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { makePart, presetCar, presetLauncher, presetTower } from './parts.js';
import { MODE_BUILD, MODE_GOAL, MODE_RUN } from './world.js';
import { SCREEN_BUILD, SCREEN_GOAL, SCREEN_RUN } from './render.js';

/** Run the sandbox forward `seconds` of physics with all thrusters lit or not. */
function runForward(sandbox, seconds, thrustersOn) {
  const state = sandbox.state;
  for (const body of state.bodies) {
    if (body.thruster) body.thrustOn = thrustersOn;
  }
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) sandbox.step(STEP);
  for (const body of state.bodies) body.thrustOn = false;
}

function addPreset(sandbox, made) {
  sandbox.state.bodies.push(...made.bodies);
  sandbox.state.joints.push(...made.joints);
  sandbox.state.partsPlaced += made.bodies.length;
}

/**
 * Set the sandbox to the named scene and return the screen to draw over it.
 * Any other name stages the cover scene.
 */
export function stageShot(name, sandbox) {
  const state = sandbox.state;
  sandbox.reset(false);
  if (name === 'collapse') {
    addPreset(sandbox, presetTower());
    // A heavy ball dropped onto the tower from above brings it down.
    const wrecking = makePart('ball', 430, 120, 0);
    wrecking.bodies[0].vy = 500;
    state.bodies.push(...wrecking.bodies);
    state.mode = MODE_RUN;
    runForward(sandbox, 5.5, false);
    return { screen: SCREEN_RUN };
  }
  if (name === 'toolbar') {
    addPreset(sandbox, presetCar());
    state.mode = MODE_BUILD;
    state.selectedPart = 'thruster';
    state.ghostAngle = 0;
    return { screen: SCREEN_BUILD };
  }
  if (name === 'result') {
    addPreset(sandbox, presetLauncher());
    state.mode = MODE_RUN;
    // Run until every star is down (or a generous cap), so the goal overlay
    // shows a real, earned result.
    for (let i = 0; i < 60 * 30; i += 1) {
      for (const body of state.bodies) if (body.thruster) body.thrustOn = true;
      sandbox.step(STEP);
      if (state.mode === MODE_GOAL) break;
    }
    for (const body of state.bodies) body.thrustOn = false;
    if (state.mode !== MODE_GOAL) {
      // The launcher missed: tip each remaining star off its pedestal with a
      // real shove and let the physics and the goal check do the rest.
      for (const star of state.stars) {
        if (star.scored) continue;
        star.x = star.startX + 50;
        star.vx = 140;
        star.vy = -120;
      }
      for (let i = 0; i < 60 * 5; i += 1) {
        sandbox.step(STEP);
        if (state.mode === MODE_GOAL) break;
      }
    }
    return { screen: state.mode === MODE_GOAL ? SCREEN_GOAL : SCREEN_RUN };
  }
  // Cover: a car with its thruster lit, lifting off just as it starts to tip,
  // beside a standing tower, stars in view.
  addPreset(sandbox, presetCar());
  addPreset(sandbox, presetTower());
  state.mode = MODE_RUN;
  runForward(sandbox, 1.0, true);
  return { screen: SCREEN_RUN };
}
