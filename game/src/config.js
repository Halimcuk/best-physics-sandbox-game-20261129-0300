// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// The toolbar occupies the bottom 96 px; the build area is the space above the ground line.

export const FIELD = { width: 1280, height: 720, groundY: 600, toolbarY: 624 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Gravity, in logical pixels per second squared. */
export const GRAVITY = 1500;

export const PARTS = {
  block: { label: 'Block', w: 84, h: 42, cost: 0 },
  plank: { label: 'Plank', w: 150, h: 18, cost: 0 },
  wheel: { label: 'Wheel', r: 30, cost: 0 },
  ball: { label: 'Ball', r: 24, cost: 0 },
  thruster: { label: 'Thruster', w: 46, h: 46, cost: 0 },
  spring: { label: 'Spring', w: 0, h: 0, cost: 0 },
  eraser: { label: 'Eraser', w: 0, h: 0, cost: 0 },
};

/** The order the parts appear in the toolbar, left to right. */
export const TOOLBAR_ORDER = ['block', 'plank', 'wheel', 'ball', 'thruster', 'spring', 'eraser'];

export const STAR_GOAL = 3;
export const STAR_POINTS = 100;
export const BASKET_POINTS = 50;

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleworks.best';

export const PALETTE = {
  skyTop: '#7ec8f2',
  skyBottom: '#dceffb',
  sun: '#ffd94d',
  cloud: '#ffffff',
  hillFar: '#9ccb8a',
  hillNear: '#6fae62',
  ground: '#8a6b46',
  groundTop: '#b08a58',
  groundLine: '#6b4f33',
  panel: '#202838',
  panelEdge: '#39445c',
  text: '#f2f5fa',
  muted: '#aab4c6',
  accent: '#ffb02e',
  accentDark: '#d98a12',
  runGreen: '#3fbf6f',
  block: '#e07840',
  blockDark: '#b85a2c',
  plank: '#d9a441',
  plankDark: '#a67c2a',
  wheel: '#3a4356',
  wheelHub: '#e8ecf2',
  ball: '#e5534b',
  ballShine: '#ff9d97',
  thruster: '#7a5cff',
  thrusterDark: '#5438c8',
  flame: '#ffb02e',
  flameCore: '#fff3b0',
  star: '#ffd94d',
  starDark: '#d9a400',
  pedestal: '#5b6b7f',
  spring: '#4fc3f7',
  ghost: 'rgba(255, 255, 255, 0.55)',
  basket: '#3fbf6f',
};
