// The sandbox itself: the bodies in play, the build/run modes, the goal (knock
// all three stars off their pedestals, drop balls in the basket for bonus points),
// placing and dragging parts, springs that need two clicks, and the dust and
// flame particles that make impacts visible. It owns no drawing and no input.
import { BASKET_POINTS, FIELD, STAR_GOAL, STAR_POINTS, STEP } from './config.js';
import { createBody, distanceToBody, stepPhysics } from './physics.js';
import { makeGoalSet, makePart, presetCar, presetLauncher, presetTower, resetPartIds } from './parts.js';

export const MODE_TITLE = 'title';
export const MODE_BUILD = 'build';
export const MODE_RUN = 'run';
export const MODE_PAUSED = 'paused';
export const MODE_GOAL = 'goal';

export const EVENT_STAR = 1;
export const EVENT_BASKET = 2;
export const EVENT_GOAL = 4;

const BASKET = { x: 1150, y: FIELD.groundY, w: 110, h: 70 };

function starKnocked(star) {
  const moved = Math.hypot(star.x - star.startX, star.y - star.startY);
  return star.y > FIELD.groundY - 30 || moved > 130;
}

export function createSandbox(random) {
  const state = {
    mode: MODE_TITLE,
    bodies: [],
    joints: [],
    springs: [],
    stars: [],
    score: 0,
    starsDown: 0,
    time: 0,
    partsPlaced: 0,
    selectedPart: 'block',
    ghostAngle: 0,
    ghost: null,
    springFirst: null,
    dragged: null,
    particles: [],
    message: '',
    messageTimer: 0,
    basket: BASKET,
    lastImpacts: [],
  };

  function addBodies(list) {
    for (const body of list) state.bodies.push(body);
  }

  function reset(keepGoal) {
    resetPartIds();
    state.bodies = [];
    state.joints = [];
    state.springs = [];
    state.particles = [];
    state.score = 0;
    state.starsDown = 0;
    state.time = 0;
    state.partsPlaced = 0;
    state.springFirst = null;
    state.dragged = null;
    state.ghost = null;
    const goal = makeGoalSet();
    addBodies(goal.pedestals);
    addBodies(goal.stars);
    state.stars = goal.stars;
    if (keepGoal) state.message = 'Fresh field. Build something and knock the stars down!';
  }

  function spawnParticles(x, y, count, color, speed) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.8);
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 60,
        life: 0.5 + random() * 0.4,
        maxLife: 0.9,
        size: 3 + random() * 5,
        color,
      });
    }
  }

  /** Place the selected part at (x, y), or handle the spring's two clicks. */
  function placeAt(x, y) {
    if (state.selectedPart === 'eraser') return false;
    if (state.selectedPart === 'spring') {
      const body = bodyAt(x, y);
      if (!body || body.fixed) {
        state.message = 'A spring needs two moving parts to join. Click a part first.';
        state.messageTimer = 2.5;
        return false;
      }
      if (!state.springFirst) {
        state.springFirst = body;
        state.message = 'Spring anchored. Now click a second part.';
        state.messageTimer = 2.5;
        return true;
      }
      if (state.springFirst === body) {
        state.message = 'Pick a different second part for the spring.';
        state.messageTimer = 2.5;
        return false;
      }
      const first = state.springFirst;
      state.springFirst = null;
      const rest = Math.hypot(body.x - first.x, body.y - first.y);
      state.springs.push({ a: first, b: body, ax: 0, ay: 0, bx: 0, by: 0, rest: Math.max(60, rest * 0.7), stiffness: 260, damping: 6 });
      state.partsPlaced += 1;
      state.message = 'Spring joined!';
      state.messageTimer = 1.5;
      return true;
    }
    const made = makePart(state.selectedPart, x, y, state.ghostAngle);
    addBodies(made.bodies);
    state.joints.push(...made.joints);
    state.partsPlaced += 1;
    spawnParticles(x, y, 6, '#ffffff', 120);
    return true;
  }

  function bodyAt(x, y) {
    let best = null;
    let bestDist = Infinity;
    for (const body of state.bodies) {
      if (body.fixed || body.kind === 'star') continue;
      const d = distanceToBody(body, x, y);
      if (d < 26 && d < bestDist) {
        best = body;
        bestDist = d;
      }
    }
    return best;
  }

  function eraseAt(x, y) {
    const body = bodyAt(x, y);
    if (!body) return false;
    state.bodies = state.bodies.filter((b) => b !== body);
    state.joints = state.joints.filter((j) => j.a !== body && j.b !== body);
    state.springs = state.springs.filter((s) => s.a !== body && s.b !== body);
    spawnParticles(body.x, body.y, 10, '#c9d2de', 160);
    return true;
  }

  function applyPreset(name) {
    const made = name === 'car' ? presetCar() : name === 'launcher' ? presetLauncher() : presetTower();
    addBodies(made.bodies);
    state.joints.push(...made.joints);
    state.partsPlaced += made.bodies.length;
    state.message = name === 'car' ? 'Car built! Press Space to run it.' : name === 'launcher' ? 'Launcher built! Run it and light the thruster.' : 'Tower built! Knock it over.';
    state.messageTimer = 3;
  }

  function checkGoals() {
    let events = 0;
    for (const star of state.stars) {
      if (!star.scored && starKnocked(star)) {
        star.scored = true;
        state.starsDown += 1;
        state.score += STAR_POINTS;
        spawnParticles(star.x, star.y, 18, '#ffd94d', 260);
        events |= EVENT_STAR;
      }
    }
    for (const body of state.bodies) {
      if (body.kind !== 'ball' || body.scored) continue;
      if (body.x > BASKET.x - BASKET.w / 2 && body.x < BASKET.x + BASKET.w / 2 && body.y > BASKET.y - BASKET.h && body.y < BASKET.y) {
        body.scored = true;
        state.score += BASKET_POINTS;
        spawnParticles(body.x, body.y, 14, '#3fbf6f', 220);
        events |= EVENT_BASKET;
      }
    }
    if (state.starsDown >= STAR_GOAL && state.mode === MODE_RUN) {
      state.mode = MODE_GOAL;
      events |= EVENT_GOAL;
    }
    return events;
  }

  /**
   * One fixed step. In build mode nothing moves except particles; in run mode
   * the physics steps, thrusters burn, and the goal is checked.
   */
  function step(dt, pointer) {
    if (state.messageTimer > 0) state.messageTimer -= dt;
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
    }
    if (state.mode !== MODE_RUN) return 0;
    state.time += dt;
    // Hold a dragged body still is not possible while running; dragging only
    // works in build mode, where the step returns early above.
    const impacts = stepPhysics(state.bodies, state.joints, state.springs, dt);
    state.lastImpacts = impacts;
    for (const impact of impacts) spawnParticles(impact.x, impact.y, 4, '#cbb98f', 90 * impact.strength + 40);
    // Thruster flames: a few bright particles under each lit thruster.
    for (const body of state.bodies) {
      if (!body.thruster || !body.thrustOn) continue;
      const fx = body.x - Math.sin(body.angle) * (body.h / 2 + 6);
      const fy = body.y + Math.cos(body.angle) * (body.h / 2 + 6);
      state.particles.push({
        x: fx + (random() - 0.5) * 14, y: fy,
        vx: (random() - 0.5) * 40, vy: 260 + random() * 120,
        life: 0.3, maxLife: 0.3, size: 5 + random() * 5,
        color: random() < 0.5 ? '#ffb02e' : '#fff3b0',
      });
    }
    return checkGoals();
  }

  /** Move a dragged body with the pointer (build mode only). */
  function dragTo(x, y) {
    if (!state.dragged) return;
    state.dragged.x = x;
    state.dragged.y = y;
    state.dragged.vx = 0;
    state.dragged.vy = 0;
    state.dragged.av = 0;
  }

  reset(false);
  return {
    state,
    reset,
    step,
    placeAt,
    eraseAt,
    bodyAt,
    applyPreset,
    dragTo,
    basket: BASKET,
    stepSize: STEP,
  };
}
