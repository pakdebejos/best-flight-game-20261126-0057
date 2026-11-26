// Alpine Dusk — Aurora Ridge: every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLANE = {
  /** m/s: below this the wing stops flying and the plane sinks. */
  stallSpeed: 46,
  minSpeed: 38,
  maxSpeed: 118,
  cruiseSpeed: 78,
  /** rad of pitch the stick commands at full deflection. */
  maxPitch: 0.5,
  /** rad of bank the stick commands at full deflection. */
  maxBank: 0.95,
  /** rad/s of heading change at full bank and cruise speed. */
  turnRate: 0.62,
  /** m/s^2 the speed chases its throttle target at. */
  accel: 14,
  decel: 20,
  /** Fuel: 100 units is a full tank; the course takes about two minutes. */
  fuelCapacity: 100,
  fuelBase: 0.2,
  fuelPerThrottle: 0.34,
};

/** The course: ten rings between snowy peaks at dusk, then a landing on Ridge Strip. */
export const COURSE = {
  corridor: 320,
  ringCount: 10,
  ringRadius: 30,
  ringFirstZ: 520,
  ringStepZ: 380,
  runwayZ: 4400,
  runwayLength: 580,
  runwayWidth: 46,
  runwayCenterZ: 4690,
  /** Where the peaks rise, and where they are at their tallest. */
  wallStart: 170,
  wallFull: 320,
  wallHeight: 190,
  ceiling: 420,
  /** The strip is graded flat at valley level. */
  runwayElevation: 0,
};

/** Where the sun hangs: azimuth in radians off the course, height in metres at 4 km. */
export const SUN = { azimuth: -0.9, elevation: 500 };

/** Aurora ribbons and stars: this variant flies at dusk under the aurora. */
export const AURORA = true;

export const MISSIONS = [
  { name: 'AURORA RUN', detail: 'Thread the first five rings under the aurora' },
  { name: 'RIDGE SLALOM', detail: 'Five more rings between the snowy peaks' },
  { name: 'FINAL APPROACH', detail: 'Land on Ridge Strip — gentle and on the snow' },
];

export const SCORE = { ring: 100, landing: 500, fuelPerUnit: 2 };

export const PALETTE = {
  skyTop: '#14142e',
  skyMid: '#5a3a6e',
  skyHorizon: '#e88a5a',
  sunCore: '#ffe8c4',
  sunGlow: '#ff9a4a',
  cloud: '#d8c8e8',
  ridgeFar: '#3a2a4a',
  ridgeNear: '#241a33',
  groundSand: '#22402e',
  groundRock: '#5a5a68',
  groundHigh: '#e8eef5',
  groundHaze: '#b08a9a',
  runway: '#2e3440',
  runwayLine: '#f5f0e1',
  ringNext: '#ffb02e',
  ringDone: '#58d68d',
  ringTodo: '#7fd4ff',
  planeBody: '#2b4a8a',
  planeWing: '#dfe8f0',
  planeTrim: '#e8b23a',
  panel: '#1d2333',
  panelEdge: '#e88a5a',
  text: '#fff6e8',
  muted: '#c8b8d8',
  good: '#58d68d',
  warn: '#ffb02e',
  bad: '#ff5a4e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'alpine-dusk.best';
