// The race itself, with no drawing and no browser in it: four cars on the Pantai Senja
// Circuit, arcade physics, lap counting, positions and the countdown. step() advances one
// fixed step and returns what happened as bit flags, so the caller can react — sounds,
// announcements, the finish screen — without the world knowing about screens or sound.

import { CAR, COUNTDOWN, FIELD, RACE_LAPS, RIVALS, TRACK_HALF_WIDTH } from './config.js';
import { nearestSample, pointAhead, sampleDelta, startSample, TRACK, TRACK_LENGTH } from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_CRASH = 4;
export const EVENT_OFFTRACK = 8;
export const EVENT_COUNTDOWN = 16;

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_DONE = 'done';

/** Clamp a value into [min, max]. */
function clamp(value, min, max) {
  return value < min ? min : value > max ? value : value;
}

/** Smallest signed angle from `from` to `to`, in (-PI, PI]. */
function angleTo(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** One car: the player or a rival. `ai` is null for the player, a skill object for rivals. */
function makeCar(name, color, ai, slot) {
  return {
    name, color, ai,
    x: 0, y: 0, angle: 0,
    speed: 0, slide: 0,
    sample: 0, progress: 0, lap: 1,
    lapTimes: [], lapStart: 0,
    position: slot + 1, finished: false, finishTime: 0,
    offTrack: false, crashed: 0, skidding: false,
    topSpeed: ai ? ai.topSpeed : CAR.topSpeed,
  };
}

export function createWorld(random) {
  const start = startSample();
  // Shuffle the rivals' grid order so they do not always start in the same slots.
  const grid = [1, 2, 3];
  for (let i = grid.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [grid[i], grid[j]] = [grid[j], grid[i]];
  }
  const cars = [];
  const player = makeCar('ANDI', '#ff7a1a', null, 0);
  cars.push(player);
  for (const rival of RIVALS) cars.push(makeCar(rival.name, rival.color, rival, 0));
  // Grid order: the shuffled rivals ahead, the player last.
  const order = [cars[grid[0]], cars[grid[1]], cars[grid[2]], cars[0]];
  const state = {
    cars, player,
    phase: PHASE_COUNTDOWN,
    countdown: COUNTDOWN.light * 3 + COUNTDOWN.go,
    countdownLight: 0,
    raceTime: 0,
    bestLap: 0,
    winner: null,
    resultsAt: 0,
  };

  function placeOnGrid() {
    order.forEach((car, slot) => {
      const behind = (slot + 1) * 52;
      const ahead = start - behind;
      const at = ((ahead % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
      const point = TRACK.points[at];
      const heading = TRACK.headings[at];
      const side = slot % 2 === 0 ? -26 : 26;
      const nx = Math.cos(heading + Math.PI / 2);
      const ny = Math.sin(heading + Math.PI / 2);
      car.x = point[0] + nx * side;
      car.y = point[1] + ny * side;
      car.angle = heading;
      car.speed = 0;
      car.slide = 0;
      car.sample = at;
      car.progress = -behind;
      car.lap = 1;
      car.lapTimes = [];
      car.lapStart = 0;
      car.position = slot + 1;
      car.finished = false;
      car.finishTime = 0;
      car.offTrack = false;
      car.crashed = 0;
    });
    state.phase = PHASE_COUNTDOWN;
    state.countdown = COUNTDOWN.light * 3 + COUNTDOWN.go;
    state.countdownLight = 0;
    state.raceTime = 0;
    state.bestLap = 0;
    state.winner = null;
    state.resultsAt = 0;
  }

  /** Drive one car for one step. `control` is {throttle, brake, steer} in [-1, 1]. */
  function driveCar(car, control, dt) {
    if (car.finished) {
      // A finished car coasts to a stop past the line.
      car.speed = Math.max(0, car.speed - CAR.brake * 0.6 * dt);
    } else if (control.throttle > 0) {
      car.speed += CAR.accel * control.throttle * dt;
    } else if (control.brake > 0) {
      car.speed -= CAR.brake * control.brake * dt;
      if (car.speed < 0) car.speed = Math.max(-CAR.reverseSpeed, car.speed);
    }
    const top = car.topSpeed * (car.offTrack ? 0.45 : 1);
    if (car.speed > top) car.speed -= Math.min(car.speed - top, CAR.drag * car.speed * dt * 3 + 60 * dt);
    if (car.speed < 0 && control.brake <= 0) car.speed = Math.min(0, car.speed + CAR.brake * dt);
    // Off the asphalt the grass drags hard.
    if (car.offTrack) car.speed -= car.speed * 1.4 * dt;

    const steerAuthority = clamp(Math.abs(car.speed) / 140, 0, 1) * (car.speed >= 0 ? 1 : -1);
    const before = car.angle;
    car.angle += control.steer * CAR.steerRate * steerAuthority * dt;
    const turnRate = Math.abs(angleTo(before, car.angle)) / dt;
    car.skidding = turnRate > 1.9 && Math.abs(car.speed) > 130;

    // Forward motion plus a sideways slide that grip bleeds away: the drift feel.
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const vx = fx * car.speed - fy * car.slide;
    const vy = fy * car.speed + fx * car.slide;
    car.x += vx * dt;
    car.y += vy * dt;
    car.slide *= Math.max(0, 1 - CAR.grip * dt);
    if (car.skidding) car.slide += control.steer * 26 * dt;
    car.slide = clamp(car.slide, -70, 70);

    // Stay inside the field.
    car.x = clamp(car.x, 12, FIELD.width - 12);
    car.y = clamp(car.y, 12, FIELD.height - 12);

    // Track limits: the wall is the asphalt edge plus a car's half width.
    const near = nearestSample(car.x, car.y);
    const limit = TRACK_HALF_WIDTH + CAR.width / 2;
    if (near.distance > limit) {
      const point = TRACK.points[near.index];
      const dx = car.x - point[0];
      const dy = car.y - point[1];
      const len = Math.hypot(dx, dy) || 1;
      car.x = point[0] + (dx / len) * limit;
      car.y = point[1] + (dy / len) * limit;
      if (Math.abs(car.speed) > 150 && car.crashed <= 0) {
        car.crashed = 0.35;
        car.speed *= 0.55;
        return EVENT_CRASH;
      }
      car.speed *= 0.94;
    }
    if (car.crashed > 0) car.crashed = Math.max(0, car.crashed - dt);
    const wasOffTrack = car.offTrack;
    car.offTrack = near.distance > TRACK_HALF_WIDTH - 4;
    let offEvent = 0;
    if (car.offTrack && !wasOffTrack) offEvent = EVENT_OFFTRACK;

    // Progress along the lap, guarded against jumps (a wall clamp never teleports a car).
    const delta = sampleDelta(car.sample, near.index);
    if (Math.abs(delta) < TRACK_LENGTH / 8) {
      car.progress += delta;
      car.sample = near.index;
    }
    return offEvent;
  }

  /** The rival brain: chase a point up the road, brake for the corners it can see. */
  function aiControl(car) {
    const ahead = 22 + Math.abs(car.speed) * 0.12;
    const target = pointAhead(car.sample, Math.round(ahead));
    const desired = Math.atan2(target.y - car.y, target.x - car.x);
    const steer = clamp(angleTo(car.angle, desired) * 2.4, -1, 1);
    // Corner speed from the sharpest turn in the next stretch, so it brakes before the
    // corner instead of in it: the sharper the road ahead, the slower the target.
    let worstCurve = 0;
    for (let k = 0; k < 46; k += 1) {
      worstCurve = Math.max(worstCurve, TRACK.curve[(car.sample + k) % TRACK_LENGTH] || 0);
    }
    let cornerSpeed = car.topSpeed;
    if (worstCurve > 0.55) cornerSpeed = car.topSpeed * 0.58;
    else if (worstCurve > 0.3) cornerSpeed = car.topSpeed * 0.78;
    // Rubber band: a rival ahead of the player eases off, one behind pushes on.
    const gap = car.progress - state.player.progress;
    if (gap > 160) cornerSpeed *= 0.96;
    else if (gap < -160) cornerSpeed *= 1.04;
    cornerSpeed *= car.ai.nerve;
    const throttle = car.speed < cornerSpeed ? 1 : 0;
    const brake = car.speed > cornerSpeed + 25 ? 1 : 0;
    return { throttle, brake, steer };
  }

  /** Nudge overlapping cars apart: bumpers touch, nobody drives through anybody. */
  function separateCars() {
    const minDist = CAR.length * 0.8;
    for (let a = 0; a < cars.length; a += 1) {
      for (let b = a + 1; b < cars.length; b += 1) {
        const carA = cars[a];
        const carB = cars[b];
        const dx = carB.x - carA.x;
        const dy = carB.y - carA.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= minDist || dist === 0) continue;
        const push = (minDist - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        carA.x -= nx * push;
        carA.y -= ny * push;
        carB.x += nx * push;
        carB.y += ny * push;
        carA.speed *= 0.985;
        carB.speed *= 0.985;
      }
    }
  }

  function updatePositions() {
    const ranked = [...cars].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      return b.progress - a.progress;
    });
    ranked.forEach((car, index) => { car.position = index + 1; });
  }

  function checkLap(car, events) {
    const lapLine = RACE_LAPS * TRACK_LENGTH;
    if (car.progress >= lapLine) {
      car.finished = true;
      car.finishTime = state.raceTime;
      car.lapTimes.push(state.raceTime - car.lapStart);
      if (state.winner === null) state.winner = car;
      if (car === state.player) {
        state.bestLap = state.player.lapTimes.length ? Math.min(...state.player.lapTimes) : 0;
        return events | EVENT_FINISH;
      }
      return events;
    }
    const crossed = Math.floor(car.progress / TRACK_LENGTH) + 1;
    if (crossed > car.lap) {
      car.lap = crossed;
      const lapTime = state.raceTime - car.lapStart;
      car.lapTimes.push(lapTime);
      car.lapStart = state.raceTime;
      if (car === state.player) return events | EVENT_LAP;
    }
    return events;
  }

  /**
   * One fixed step. `input` is the player's {throttle, brake, steer} (ignored before GO).
   * Returns EVENT_* flags for the caller.
   */
  function step(dt, input) {
    let events = 0;
    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      const total = COUNTDOWN.light * 3 + COUNTDOWN.go;
      const elapsed = total - state.countdown;
      state.countdownLight = Math.min(3, Math.floor(elapsed / COUNTDOWN.light) + 1);
      if (state.countdown <= 0) {
        state.phase = PHASE_RACE;
        state.countdownLight = 0;
        events |= EVENT_COUNTDOWN;
      }
      // Cars hold still on the grid; the world idles.
      return events;
    }
    if (state.phase === PHASE_RACE) state.raceTime += dt;

    for (const car of cars) {
      let control;
      if (car === state.player) {
        control = state.phase === PHASE_RACE ? input : { throttle: 0, brake: 0, steer: 0 };
      } else {
        control = state.phase === PHASE_RACE ? aiControl(car) : { throttle: 0, brake: 0, steer: 0 };
      }
      events |= driveCar(car, control, dt);
      if (state.phase === PHASE_RACE && !car.finished) events = checkLap(car, events);
    }
    separateCars();
    updatePositions();

    if (state.phase === PHASE_RACE && state.player.finished) {
      state.phase = PHASE_DONE;
      state.resultsAt = state.raceTime;
    }
    return events;
  }

  function reset() {
    placeOnGrid();
  }

  placeOnGrid();
  return { state, reset, step, aiControl, driveCar };
}
