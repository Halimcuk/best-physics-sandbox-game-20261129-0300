// Tumbleworks' own rigid-body physics: circles and boxes under gravity, with
// impulse-based collisions (circle-circle, circle-box, box-box by SAT), pin joints
// that hold wheels onto chassis, weld joints that glue two parts rigidly, springs
// that pull two anchor points together, and thrusters that push a body upward.
// Everything is plain arithmetic on the bodies the world owns; there is no drawing
// and no browser in here, so the same step runs identically in the live game and
// in the staged screenshot scenes.
import { FIELD, GRAVITY } from './config.js';

const ITERATIONS = 10;
const SLOP = 0.5;
const CORRECTION = 0.8;
const BAUMGARTE = 0.2;

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function bodyMass(shape, w, h, r, density) {
  if (shape === 'circle') return Math.PI * r * r * density;
  return w * h * density;
}

function bodyInertia(shape, mass, w, h, r) {
  if (shape === 'circle') return 0.5 * mass * r * r;
  return (mass * (w * w + h * h)) / 12;
}

/**
 * Make a body. `kind` names what it is for the game rules (block, plank, wheel,
 * ball, thruster, star, pedestal). Fixed bodies never move and act as the ground,
 * walls and pedestals. A star is a circle for collisions and is drawn as a star.
 */
export function createBody(options) {
  const shape = options.shape;
  const w = options.w || 0;
  const h = options.h || 0;
  const r = options.r || 0;
  const density = options.density === undefined ? 0.0012 : options.density;
  const mass = options.fixed ? 0 : bodyMass(shape, w, h, r, density);
  const inertia = options.fixed ? 0 : bodyInertia(shape, mass, w, h, r);
  return {
    id: options.id,
    kind: options.kind,
    shape,
    x: options.x,
    y: options.y,
    angle: options.angle || 0,
    vx: 0,
    vy: 0,
    av: 0,
    w,
    h,
    r,
    mass,
    invMass: mass === 0 ? 0 : 1 / mass,
    inertia,
    invInertia: inertia === 0 ? 0 : 1 / inertia,
    restitution: options.restitution === undefined ? 0.25 : options.restitution,
    friction: options.friction === undefined ? 0.55 : options.friction,
    fixed: !!options.fixed,
    color: options.color || '#e07840',
    dark: options.dark || '#b85a2c',
    thruster: !!options.thruster,
    thrustOn: false,
    startX: options.x,
    startY: options.y,
    scored: false,
    onGround: false,
  };
}

/** The four corners of a box body, in world space. */
export function boxCorners(body) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  const hw = body.w / 2;
  const hh = body.h / 2;
  const local = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return local.map(([lx, ly]) => ({
    x: body.x + lx * cos - ly * sin,
    y: body.y + lx * sin + ly * cos,
  }));
}

function worldPoint(body, lx, ly) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return { x: body.x + lx * cos - ly * sin, y: body.y + lx * sin + ly * cos };
}

function applyImpulse(body, ix, iy, px, py) {
  if (body.invMass === 0) return;
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += body.invInertia * (rx * iy - ry * ix);
}

function velocityAt(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

/** Project a box's corners onto an axis; returns [min, max]. */
function projectBox(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const c of corners) {
    const d = c.x * ax + c.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

function closestPointOnBox(body, px, py) {
  const cos = Math.cos(-body.angle);
  const sin = Math.sin(-body.angle);
  const dx = px - body.x;
  const dy = py - body.y;
  const lx = clamp(dx * cos - dy * sin, -body.w / 2, body.w / 2);
  const ly = clamp(dx * sin + dy * cos, -body.h / 2, body.h / 2);
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c, lx, ly };
}

/**
 * Find the contact between two bodies, or null. Returns a manifold with a unit
 * normal pointing from a to b, a penetration depth and one contact point.
 */
function findContact(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const minDist = a.r + b.r;
    if (dist >= minDist) return null;
    const nx = dist === 0 ? 1 : dx / dist;
    const ny = dist === 0 ? 0 : dy / dist;
    return { a, b, nx, ny, pen: minDist - dist, px: a.x + nx * a.r, py: a.y + ny * a.r };
  }
  if (a.shape === 'circle' && b.shape === 'box') {
    const closest = closestPointOnBox(b, a.x, a.y);
    const dx = a.x - closest.x;
    const dy = a.y - closest.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= a.r) return null;
    if (dist === 0) return { a, b, nx: 0, ny: -1, pen: a.r, px: a.x, py: a.y - a.r };
    return { a, b, nx: -dx / dist, ny: -dy / dist, pen: a.r - dist, px: closest.x, py: closest.y };
  }
  if (a.shape === 'box' && b.shape === 'circle') {
    const contact = findContact(b, a);
    if (!contact) return null;
    return { a, b, nx: -contact.nx, ny: -contact.ny, pen: contact.pen, px: contact.px, py: contact.py };
  }
  // Box-box: separating axis test on both bodies' face axes; the axis with the
  // smallest overlap is the contact normal, and the contact point is the
  // midpoint of the two deepest vertices along it.
  const cornersA = boxCorners(a);
  const cornersB = boxCorners(b);
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    axes.push({ x: c, y: s });
    axes.push({ x: -s, y: c });
  }
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const [minA, maxA] = projectBox(cornersA, axis.x, axis.y);
    const [minB, maxB] = projectBox(cornersB, axis.x, axis.y);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) return null;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
    }
  }
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // Deepest vertex of each box along the normal.
  let deepestA = cornersA[0];
  let deepestB = cornersB[0];
  for (const c of cornersA) if (c.x * nx + c.y * ny > deepestA.x * nx + deepestA.y * ny) deepestA = c;
  for (const c of cornersB) if (c.x * nx + c.y * ny < deepestB.x * nx + deepestB.y * ny) deepestB = c;
  return {
    a,
    b,
    nx,
    ny,
    pen: bestOverlap,
    px: (deepestA.x + deepestB.x) / 2,
    py: (deepestA.y + deepestB.y) / 2,
  };
}

function resolveContact(contact, dt) {
  const { a, b, nx, ny, px, py } = contact;
  const va = velocityAt(a, px, py);
  const vb = velocityAt(b, px, py);
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  const vn = rvx * nx + rvy * ny;
  const rax = px - a.x;
  const ray = py - a.y;
  const rbx = px - b.x;
  const rby = py - b.y;
  const raCrossN = rax * ny - ray * nx;
  const rbCrossN = rbx * ny - rby * nx;
  const invMassSum = a.invMass + b.invMass + a.invInertia * raCrossN * raCrossN + b.invInertia * rbCrossN * rbCrossN;
  if (invMassSum === 0) return 0;
  let impulse = 0;
  if (vn < 0) {
    const restitution = Math.min(a.restitution, b.restitution);
    const jn = (-(1 + restitution) * vn) / invMassSum;
    impulse = jn;
    applyImpulse(a, -jn * nx, -jn * ny, px, py);
    applyImpulse(b, jn * nx, jn * ny, px, py);
  }
  // Friction, applied after the normal impulse with a fresh relative velocity.
  const va2 = velocityAt(a, px, py);
  const vb2 = velocityAt(b, px, py);
  const tx = -ny;
  const ty = nx;
  const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
  const jt = clamp((-vt / invMassSum), -impulse * Math.max(a.friction, b.friction), impulse * Math.max(a.friction, b.friction));
  applyImpulse(a, -jt * tx, -jt * ty, px, py);
  applyImpulse(b, jt * tx, jt * ty, px, py);
  // Positional correction so resting stacks do not sink into each other.
  const correction = Math.max(contact.pen - SLOP, 0) * CORRECTION / (a.invMass + b.invMass || 1);
  if (a.invMass > 0) {
    a.x -= nx * correction * a.invMass;
    a.y -= ny * correction * a.invMass;
  }
  if (b.invMass > 0) {
    b.x += nx * correction * b.invMass;
    b.y += ny * correction * b.invMass;
  }
  return Math.abs(vn);
}

/** Keep a body inside the walls and above the ground, bouncing softly. */
function collideWithBounds(body, events) {
  if (body.fixed) return;
  let lowest = 0;
  let lowestX = body.x;
  if (body.shape === 'circle') {
    lowest = body.y + body.r;
    lowestX = body.x;
  } else {
    for (const c of boxCorners(body)) {
      if (c.y > lowest) {
        lowest = c.y;
        lowestX = c.x;
      }
    }
  }
  if (lowest > FIELD.groundY) {
    const push = lowest - FIELD.groundY;
    body.y -= push;
    if (body.vy > 0) {
      const impact = body.vy;
      body.vy = -body.vy * body.restitution;
      if (Math.abs(body.vy) < 12) body.vy = 0;
      body.onGround = true;
      if (impact > 260) events.push({ strength: Math.min(1, impact / 900), x: lowestX, y: FIELD.groundY });
    }
  } else {
    body.onGround = false;
  }
  const half = body.shape === 'circle' ? body.r : Math.max(body.w, body.h) / 2;
  if (body.x - half < 0) {
    body.x = half;
    if (body.vx < 0) body.vx = -body.vx * body.restitution;
  }
  if (body.x + half > FIELD.width) {
    body.x = FIELD.width - half;
    if (body.vx > 0) body.vx = -body.vx * body.restitution;
  }
  if (body.y - half < 0) {
    body.y = half;
    if (body.vy < 0) body.vy = -body.vy * body.restitution;
  }
}

function solvePin(joint, dt) {
  const { a, b, ax, ay, bx, by } = joint;
  const pa = worldPoint(a, ax, ay);
  const pb = worldPoint(b, bx, by);
  const ex = pb.x - pa.x;
  const ey = pb.y - pa.y;
  const va = velocityAt(a, pa.x, pa.y);
  const vb = velocityAt(b, pb.x, pb.y);
  const rvx = vb.x - va.x + (BAUMGARTE / dt) * ex;
  const rvy = vb.y - va.y + (BAUMGARTE / dt) * ey;
  const rax = pa.x - a.x;
  const ray = pa.y - a.y;
  const rbx = pb.x - b.x;
  const rby = pb.y - b.y;
  // Effective mass matrix K = [[k11, k12], [k12, k22]] for the two anchor points.
  const k11 = a.invMass + b.invMass + a.invInertia * ray * ray + b.invInertia * rby * rby;
  const k22 = a.invMass + b.invMass + a.invInertia * rax * rax + b.invInertia * rbx * rbx;
  const k12 = -a.invInertia * rax * ray - b.invInertia * rbx * rby;
  const det = k11 * k22 - k12 * k12;
  if (Math.abs(det) < 1e-9) return;
  const jx = (-rvx * k22 + rvy * k12) / det;
  const jy = (rvx * k12 - rvy * k11) / det;
  applyImpulse(a, -jx, -jy, pa.x, pa.y);
  applyImpulse(b, jx, jy, pb.x, pb.y);
}

function applySpring(spring, dt) {
  const { a, b, ax, ay, bx, by, rest, stiffness, damping } = spring;
  const pa = worldPoint(a, ax, ay);
  const pb = worldPoint(b, bx, by);
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const len = Math.hypot(dx, dy) || 0.0001;
  const nx = dx / len;
  const ny = dy / len;
  const va = velocityAt(a, pa.x, pa.y);
  const vb = velocityAt(b, pb.x, pb.y);
  const relAlong = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  const force = -stiffness * (len - rest) - damping * relAlong;
  const ix = nx * force * dt;
  const iy = ny * force * dt;
  applyImpulse(a, -ix, -iy, pa.x, pa.y);
  applyImpulse(b, ix, iy, pb.x, pb.y);
}

/**
 * One fixed step of the whole simulation. Returns impact events (strength 0..1
 * plus a position) so the world can play a thud and puff dust where things hit.
 */
export function stepPhysics(bodies, joints, springs, dt) {
  const events = [];
  for (const body of bodies) {
    if (body.fixed) continue;
    body.vy += GRAVITY * dt;
    if (body.thruster && body.thrustOn) {
      // A lit thruster pushes its body along the body's own up direction.
      const ux = Math.sin(body.angle);
      const uy = -Math.cos(body.angle);
      const thrust = 2600 * body.mass;
      body.vx += ux * thrust * body.invMass * dt;
      body.vy += uy * thrust * body.invMass * dt;
    }
  }
  for (const spring of springs) applySpring(spring, dt);
  for (const body of bodies) {
    if (body.fixed) continue;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.angle += body.av * dt;
    // Gentle damping so stacks settle instead of jittering forever.
    body.vx *= 0.999;
    body.vy *= 0.9995;
    body.av *= 0.985;
    const speed = Math.hypot(body.vx, body.vy);
    if (speed > 1400) {
      body.vx *= 1400 / speed;
      body.vy *= 1400 / speed;
    }
    if (Math.abs(body.av) > 14) body.av = Math.sign(body.av) * 14;
  }
  for (const body of bodies) collideWithBounds(body, events);
  // Contacts, solved several times so stacks and piles hold together.
  for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        const a = bodies[i];
        const b = bodies[j];
        if (a.fixed && b.fixed) continue;
        const contact = findContact(a, b);
        if (contact) resolveContact(contact, dt);
      }
    }
    for (const joint of joints) solvePin(joint, dt);
  }
  // Bodies barely moving on the ground go to sleep so towers stand still.
  for (const body of bodies) {
    if (body.fixed || !body.onGround) continue;
    if (Math.abs(body.vx) < 3 && Math.abs(body.vy) < 3 && Math.abs(body.av) < 0.05) {
      body.vx = 0;
      body.vy = 0;
      body.av = 0;
    }
  }
  return events;
}

/** Distance from a point to the nearest point on a body (0 when inside it). */
export function distanceToBody(body, px, py) {
  if (body.shape === 'circle') return Math.max(0, Math.hypot(px - body.x, py - body.y) - body.r);
  const closest = closestPointOnBox(body, px, py);
  return Math.hypot(px - closest.x, py - closest.y);
}
