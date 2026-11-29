// Everything the player sees, painted on one canvas in the game's logical
// 1280x720 space: sky, hills and ground, the bodies, springs and particles,
// the build toolbar along the bottom, the score and goal HUD, and the title,
// paused and goal overlays. The toolbar layout lives here so the input code
// and the renderer agree on exactly where every button is.

import { FIELD, PALETTE, PARTS, TOOLBAR_ORDER } from './config.js';
import { boxCorners } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_BUILD = 'build';
export const SCREEN_RUN = 'run';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_GOAL = 'goal';

const TOOLBAR = { y: FIELD.toolbarY, height: 96, margin: 8, buttonW: 88, buttonH: 64, gap: 8 };

/**
 * Every toolbar button, in order, with its logical rectangle. Part buttons
 * select a part; control buttons run an action. The renderer and the input
 * handler both read this, so a button never looks clickable where it is not.
 */
export function toolbarButtons(mode) {
  const buttons = [];
  let x = TOOLBAR.margin;
  for (const kind of TOOLBAR_ORDER) {
    buttons.push({ id: `part-${kind}`, kind: 'part', part: kind, label: PARTS[kind].label, x, y: TOOLBAR.y + 8, w: TOOLBAR.buttonW, h: TOOLBAR.buttonH });
    x += TOOLBAR.buttonW + TOOLBAR.gap;
  }
  x += 8;
  buttons.push({ id: 'run', kind: 'action', action: 'run', label: mode === SCREEN_RUN ? 'Pause' : 'Run ▶', x, y: TOOLBAR.y + 8, w: 104, h: TOOLBAR.buttonH });
  x += 104 + TOOLBAR.gap;
  buttons.push({ id: 'reset', kind: 'action', action: 'reset', label: 'Reset', x, y: TOOLBAR.y + 8, w: 76, h: TOOLBAR.buttonH });
  x += 76 + TOOLBAR.gap;
  buttons.push({ id: 'clear', kind: 'action', action: 'clear', label: 'Clear', x, y: TOOLBAR.y + 8, w: 76, h: TOOLBAR.buttonH });
  x += 76 + TOOLBAR.gap;
  for (const preset of [['tower', 'Tower'], ['car', 'Car'], ['launcher', 'Launcher']]) {
    buttons.push({ id: `preset-${preset[0]}`, kind: 'action', action: `preset-${preset[0]}`, label: preset[1], x, y: TOOLBAR.y + 8, w: 88, h: TOOLBAR.buttonH });
    x += 88 + TOOLBAR.gap;
  }
  return buttons;
}

function roundRect(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function starPath(ctx, x, y, r, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function createRenderer(canvas) {
  // The canvas backing store is exactly the logical field size; CSS stretches
  // it to the window, and the renderer scales by canvas.width / FIELD.width.
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');

  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.groundY);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(1, PALETTE.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FIELD.width, FIELD.groundY);
    // Sun and slow clouds.
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(1120, 90, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.cloud;
    for (const [cx, cy, s] of [[220, 90, 1], [520, 60, 0.7], [820, 120, 0.85]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
      ctx.arc(cx + 26 * s, cy + 6 * s, 20 * s, 0, Math.PI * 2);
      ctx.arc(cx - 26 * s, cy + 8 * s, 18 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rolling hills behind the field.
    ctx.fillStyle = PALETTE.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY);
    ctx.quadraticCurveTo(320, 480, 640, FIELD.groundY);
    ctx.quadraticCurveTo(960, 500, 1280, FIELD.groundY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY);
    ctx.quadraticCurveTo(220, 540, 480, FIELD.groundY);
    ctx.quadraticCurveTo(820, 530, 1280, FIELD.groundY);
    ctx.closePath();
    ctx.fill();
    // Ground.
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY - TOOLBAR.height + 24);
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, 10);
    ctx.fillStyle = PALETTE.groundLine;
    ctx.fillRect(0, FIELD.groundY + 10, FIELD.width, 2);
  }

  function drawBasket(basket) {
    ctx.strokeStyle = PALETTE.basket;
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(basket.x - basket.w / 2, basket.y - basket.h, basket.w, basket.h);
    ctx.setLineDash([]);
    ctx.fillStyle = PALETTE.basket;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BASKET +50', basket.x, basket.y - basket.h - 8);
  }

  function drawBody(body) {
    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(body.angle);
    if (body.shape === 'circle') {
      if (body.kind === 'star') {
        ctx.fillStyle = body.color;
        starPath(ctx, 0, 0, body.r + 6, 5);
        ctx.fill();
        ctx.strokeStyle = body.dark;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fff7cc';
        ctx.beginPath();
        ctx.arc(-6, -7, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (body.kind === 'wheel') {
        ctx.fillStyle = body.color;
        ctx.beginPath();
        ctx.arc(0, 0, body.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = body.dark;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#c8d0dc';
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i += 1) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * (body.r - 6), Math.sin(a) * (body.r - 6));
          ctx.stroke();
        }
        ctx.fillStyle = PALETTE.wheelHub;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = body.color;
        ctx.beginPath();
        ctx.arc(0, 0, body.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = body.dark;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = body.color === '#e5534b' ? PALETTE.ballShine : 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(-body.r * 0.35, -body.r * 0.4, body.r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const w = body.w;
      const h = body.h;
      ctx.fillStyle = body.color;
      roundRect(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.strokeStyle = body.dark;
      ctx.lineWidth = 3;
      ctx.stroke();
      // Bolts at the corners so parts read as built things, not flat tiles.
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (const [bx, by] of [[-w / 2 + 9, -h / 2 + 9], [w / 2 - 9, -h / 2 + 9], [-w / 2 + 9, h / 2 - 9], [w / 2 - 9, h / 2 - 9]]) {
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (body.kind === 'thruster') {
        ctx.fillStyle = '#2c2350';
        ctx.fillRect(-14, h / 2 - 2, 28, 10);
        if (body.thrustOn) {
          ctx.fillStyle = PALETTE.flame;
          ctx.beginPath();
          ctx.moveTo(-12, h / 2 + 8);
          ctx.lineTo(0, h / 2 + 34 + Math.random() * 8);
          ctx.lineTo(12, h / 2 + 8);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = PALETTE.flameCore;
          ctx.beginPath();
          ctx.moveTo(-6, h / 2 + 8);
          ctx.lineTo(0, h / 2 + 22);
          ctx.lineTo(6, h / 2 + 8);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('THRUST', 0, 4);
      }
    }
    ctx.restore();
  }

  function drawSpring(spring) {
    const ax = spring.a.x;
    const ay = spring.a.y;
    const bx = spring.b.x;
    const by = spring.b.y;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    ctx.strokeStyle = PALETTE.spring;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    const coils = 8;
    for (let i = 1; i < coils; i += 1) {
      const t = i / coils;
      const off = (i % 2 === 0 ? 1 : -1) * 8;
      ctx.lineTo(ax + dx * t + nx * off, ay + dy * t + ny * off);
    }
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  function drawGhost(state, pointer) {
    if (!pointer.inside || pointer.y > TOOLBAR.y) return;
    const kind = state.selectedPart;
    if (kind === 'eraser') {
      ctx.strokeStyle = '#ff5b4d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pointer.x - 14, pointer.y - 14);
      ctx.lineTo(pointer.x + 14, pointer.y + 14);
      ctx.moveTo(pointer.x + 14, pointer.y - 14);
      ctx.lineTo(pointer.x - 14, pointer.y + 14);
      ctx.stroke();
      return;
    }
    if (kind === 'spring') {
      if (state.springFirst) {
        ctx.strokeStyle = 'rgba(79,195,247,0.8)';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(state.springFirst.x, state.springFirst.y);
        ctx.lineTo(pointer.x, pointer.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      return;
    }
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.translate(pointer.x, pointer.y);
    ctx.rotate(state.ghostAngle);
    const def = PARTS[kind];
    if (kind === 'wheel' || kind === 'ball') {
      ctx.fillStyle = kind === 'wheel' ? PALETTE.wheel : PALETTE.ball;
      ctx.beginPath();
      ctx.arc(0, 0, def.r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = kind === 'block' ? PALETTE.block : kind === 'plank' ? PALETTE.plank : PALETTE.thruster;
      roundRect(ctx, -def.w / 2, -def.h / 2, def.w, def.h, 6);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawToolbar(state, screen) {
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, TOOLBAR.y, FIELD.width, TOOLBAR.height);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, TOOLBAR.y, FIELD.width, 3);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BUILD', 10, TOOLBAR.y + 22);
    for (const button of toolbarButtons(screen)) {
      const isPart = button.kind === 'part';
      const selected = isPart && state.selectedPart === button.part;
      const isRun = button.id === 'run';
      ctx.fillStyle = selected ? PALETTE.accent : isRun ? PALETTE.runGreen : '#2e3748';
      roundRect(ctx, button.x, button.y, button.w, button.h, 8);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffffff' : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 3 : 1;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(button.label, button.x + button.w / 2, button.y + button.h / 2 + 5);
      if (isPart) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        const key = TOOLBAR_ORDER.indexOf(button.part) + 1;
        ctx.fillText(`key ${key}`, button.x + button.w / 2, button.y + button.h - 8);
      }
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Click a part, then click the field to place it · R rotate · Space run/pause', FIELD.width - 10, TOOLBAR.y + 88);
  }

  function drawHud(state, best) {
    ctx.fillStyle = 'rgba(20, 26, 38, 0.72)';
    roundRect(ctx, 12, 12, 330, 64, 10);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('TUMBLEWORKS', 24, 38);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`Score ${state.score}   ·   Parts ${state.partsPlaced}   ·   ${Math.floor(state.time)}s`, 24, 60);
    // Goal stars, filled as they are knocked down.
    for (let i = 0; i < 3; i += 1) {
      const x = 380 + i * 40;
      ctx.fillStyle = i < state.starsDown ? PALETTE.star : 'rgba(255,255,255,0.25)';
      starPath(ctx, x, 40, 15, 5);
      ctx.fill();
      ctx.strokeStyle = i < state.starsDown ? PALETTE.starDark : 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Best ${best}`, FIELD.width - 16, 34);
    const modeText = state.mode === 'title' ? '' : state.mode === 'build' ? 'BUILD — place parts' : state.mode === 'run' ? 'RUNNING — watch it go!' : state.mode === 'paused' ? 'PAUSED' : 'GOAL COMPLETE!';
    if (modeText) {
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(modeText, FIELD.width - 16, 58);
    }
    if (state.messageTimer > 0 && state.message) {
      ctx.fillStyle = 'rgba(20, 26, 38, 0.8)';
      const w = ctx.measureText(state.message).width + 28;
      roundRect(ctx, (FIELD.width - w) / 2, 92, w, 34, 8);
      ctx.fill();
      ctx.fillStyle = PALETTE.text;
      ctx.font = '15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.message, FIELD.width / 2, 114);
    }
  }

  function drawOverlay(title, lines, hint) {
    ctx.fillStyle = 'rgba(10, 14, 22, 0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.toolbarY);
    const w = 640;
    const h = 120 + lines.length * 30;
    const x = (FIELD.width - w) / 2;
    const y = 150;
    ctx.fillStyle = 'rgba(24, 30, 44, 0.96)';
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, FIELD.width / 2, y + 52);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    lines.forEach((line, i) => ctx.fillText(line, FIELD.width / 2, y + 92 + i * 30));
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(hint, FIELD.width / 2, y + h - 18);
  }

  function draw(state, screen, best, pointer) {
    const scale = canvas.width / FIELD.width;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawBackground();
    drawBasket(state.basket);
    for (const spring of state.springs) drawSpring(spring);
    for (const body of state.bodies) drawBody(body);
    // Particles on top of the bodies.
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (screen === SCREEN_BUILD || screen === SCREEN_RUN) drawGhost(state, pointer);
    drawToolbar(state, screen);
    drawHud(state, best);
    if (screen === SCREEN_TITLE) {
      drawOverlay('TUMBLEWORKS', [
        'Build wild contraptions from blocks, wheels and thrusters,',
        'then run the physics and knock all three golden stars down.',
        'Drop a ball in the green basket for a +50 bonus.',
        'Keys 1-7 pick a part · R rotates · Space runs or pauses',
      ], 'Click or press Space to start building');
    } else if (screen === SCREEN_PAUSED) {
      drawOverlay('PAUSED', ['Your contraption is frozen mid-flight.'], 'Press P or Space to keep going');
    } else if (screen === SCREEN_GOAL) {
      drawOverlay('ALL STARS DOWN!', [
        `Score ${state.score} in ${Math.floor(state.time)} seconds with ${state.partsPlaced} parts placed.`,
        'Every star knocked off its pedestal. Beautiful chaos.',
      ], 'Press Enter to build again');
    }
  }

  return { draw, toolbarButtons };
}
