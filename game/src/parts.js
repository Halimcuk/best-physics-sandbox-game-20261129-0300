// The parts a player can place, and the ready-made contraptions the preset
// buttons build. Every part is a body (or two bodies plus a joint) from the
// physics engine, coloured and named by the game itself.
import { PARTS } from './config.js';
import { createBody } from './physics.js';

let nextId = 1;

export function resetPartIds() {
  nextId = 1;
}

function id() {
  return nextId++;
}

/** The body (or bodies) for one placed part, centred at (x, y) with an angle. */
export function makePart(kind, x, y, angle) {
  const def = PARTS[kind];
  const bodies = [];
  const joints = [];
  if (kind === 'block') {
    bodies.push(createBody({ id: id(), kind, shape: 'box', x, y, angle, w: def.w, h: def.h, color: '#e07840', dark: '#b85a2c', restitution: 0.15 }));
  } else if (kind === 'plank') {
    bodies.push(createBody({ id: id(), kind, shape: 'box', x, y, angle, w: def.w, h: def.h, color: '#d9a441', dark: '#a67c2a', restitution: 0.2, density: 0.0008 }));
  } else if (kind === 'wheel') {
    bodies.push(createBody({ id: id(), kind, shape: 'circle', x, y, r: def.r, color: '#3a4356', dark: '#202634', restitution: 0.35, friction: 0.9 }));
  } else if (kind === 'ball') {
    bodies.push(createBody({ id: id(), kind, shape: 'circle', x, y, r: def.r, color: '#e5534b', dark: '#b03228', restitution: 0.65, friction: 0.3 }));
  } else if (kind === 'thruster') {
    bodies.push(createBody({ id: id(), kind, shape: 'box', x, y, angle, w: def.w, h: def.h, color: '#7a5cff', dark: '#5438c8', restitution: 0.2, thruster: true }));
  }
  return { bodies, joints };
}

/** A star target: a bouncy golden circle that the renderer draws as a star. */
export function makeStar(x, y) {
  return createBody({ id: id(), kind: 'star', shape: 'circle', x, y, r: 22, color: '#ffd94d', dark: '#d9a400', restitution: 0.5, friction: 0.4 });
}

/** A fixed pedestal a star sits on. */
export function makePedestal(x, y) {
  return createBody({ id: id(), kind: 'pedestal', shape: 'box', x, y, w: 26, h: 90, fixed: true, color: '#5b6b7f', dark: '#425062' });
}

/** The three star pedestals, spread across the field. */
export function makeGoalSet() {
  const spots = [300, 640, 980];
  const pedestals = [];
  const stars = [];
  for (const x of spots) {
    pedestals.push(makePedestal(x, 600 - 45));
    stars.push(makeStar(x, 600 - 90 - 22));
  }
  return { pedestals, stars };
}

/**
 * A wobbly tower of blocks and planks, with a ball on top: the classic thing to
 * knock over. Built left of centre so the stars on the right stay in view.
 */
export function presetTower() {
  const bodies = [];
  const joints = [];
  const cx = 430;
  let y = 600;
  for (let level = 0; level < 4; level += 1) {
    const w = level % 2 === 0 ? 84 : 150;
    y -= level % 2 === 0 ? 21 : 9;
    const kind = level % 2 === 0 ? 'block' : 'plank';
    const made = makePart(kind, cx, y, 0);
    bodies.push(...made.bodies);
    if (level % 2 === 0) y -= 21;
    else y -= 9;
  }
  const ball = makePart('ball', cx, y - 30, 0);
  bodies.push(...ball.bodies);
  return { bodies, joints };
}

/** A little car: a plank chassis, two wheels pinned on as axles, a thruster on top. */
export function presetCar() {
  const bodies = [];
  const joints = [];
  const chassis = makePart('plank', 250, 520, 0).bodies[0];
  bodies.push(chassis);
  for (const wx of [195, 305]) {
    const wheel = makePart('wheel', wx, 566, 0).bodies[0];
    bodies.push(wheel);
    // An axle pins the wheel's centre to a point on the chassis; the wheel
    // still spins freely around that pin.
    joints.push({ a: chassis, b: wheel, ax: wx - 250, ay: 46, bx: 0, by: 0 });
  }
  const thruster = makePart('thruster', 250, 478, 0).bodies[0];
  bodies.push(thruster);
  // The thruster is welded to the chassis by two pins, so it cannot twist off.
  joints.push({ a: chassis, b: thruster, ax: -16, ay: -9, bx: -16, by: 23 });
  joints.push({ a: chassis, b: thruster, ax: 16, ay: -9, bx: 16, by: 23 });
  return { bodies, joints };
}

/**
 * A launcher: a plank balanced on a fixed fulcrum block, a heavy ball at one end
 * and a thruster at the other. Light the thruster and the ball flies.
 */
export function presetLauncher() {
  const bodies = [];
  const joints = [];
  const fulcrum = createBody({ id: id(), kind: 'pedestal', shape: 'box', x: 880, y: 560, w: 40, h: 80, fixed: true, color: '#5b6b7f', dark: '#425062' });
  bodies.push(fulcrum);
  const plank = makePart('plank', 880, 512, -0.12).bodies[0];
  bodies.push(plank);
  const ball = makePart('ball', 800, 470, 0).bodies[0];
  bodies.push(ball);
  const thruster = makePart('thruster', 950, 480, 0).bodies[0];
  bodies.push(thruster);
  joints.push({ a: plank, b: thruster, ax: 70, ay: -9, bx: 0, by: 23 });
  joints.push({ a: plank, b: thruster, ax: 55, ay: -9, bx: -15, by: 23 });
  return { bodies, joints };
}
