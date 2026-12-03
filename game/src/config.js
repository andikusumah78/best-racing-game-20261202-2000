// Every tuning number, colour and the circuit's shape in one place. The playfield is a
// fixed 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. Sunset Sprint GP runs on the Pantai Senja Circuit: one
// closed loop with a long start straight, a fast right sweeper, a tight left hairpin and
// an S-chicane, raced over 3 laps against three rival cars.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps that win the race. */
export const RACE_LAPS = 3;

/** The circuit's centreline, clockwise, as control points the spline runs through. */
export const TRACK_POINTS = [
  [300, 588], [560, 612], [860, 600], [1050, 548],
  [1132, 420], [1116, 268], [992, 168], [760, 132],
  [520, 142], [330, 196], [232, 300], [188, 420],
];

/** Half the drivable width of the asphalt, in pixels. */
export const TRACK_HALF_WIDTH = 76;

/** How many spline samples the centreline is cut into (also the lap's unit of progress). */
export const TRACK_SAMPLES = 600;

export const CAR = {
  length: 44,
  width: 22,
  /** px/s^2 of throttle. */
  accel: 250,
  /** px/s^2 of braking. */
  brake: 480,
  /** px/s^2 the car loses to drag and rolling resistance at full speed. */
  drag: 0.32,
  /** Top speed on asphalt, px/s (about 240 km/h on the readout). */
  topSpeed: 240,
  /** Top speed in reverse, px/s. */
  reverseSpeed: 80,
  /** Steering rate at full lock, radians per second, scaled by speed. */
  steerRate: 2.6,
  /** How quickly the car sheds sideways slide. */
  grip: 7.5,
};

/** Rival cars: name, colour, top speed and cornering nerve (1 is the bravest). */
export const RIVALS = [
  { name: 'MIRA', color: '#38bdf8', topSpeed: 236, nerve: 0.98 },
  { name: 'BAYU', color: '#4ade80', topSpeed: 228, nerve: 0.94 },
  { name: 'SARI', color: '#c084fc', topSpeed: 220, nerve: 0.90 },
];

export const PLAYER_COLOR = '#ff7a1a';
export const PLAYER_NAME = 'ANDI';

/** px/s shown as km/h on the speed readout. */
export const KMH_PER_PXS = 1.0;

/** Countdown lights: seconds each light holds before GO. */
export const COUNTDOWN = { light: 0.85, go: 0.9 };

export const PALETTE = {
  grassLight: '#4d8f3a',
  grassDark: '#458336',
  sand: '#d9c27a',
  asphalt: '#3a3f47',
  asphaltEdge: '#e8e6df',
  curbRed: '#d43d2a',
  curbWhite: '#f2efe6',
  centreDash: '#f5d76e',
  panel: '#171c26',
  panelEdge: '#2c3444',
  text: '#f4f1e8',
  muted: '#aab3c0',
  gold: '#f2c94c',
  lightRed: '#e5534b',
  lightGreen: '#4ade80',
  minimap: '#20242e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total race time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-sprint-gp.best';
