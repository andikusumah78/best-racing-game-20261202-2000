// The screenshot scenes behind ?shot=start|race|duel|finish. Each one plays the real
// rules forward from a fresh world for a fixed time, the player car steered by the same
// rival brain that drives the AI cars, so the frame is what a real race looks like and
// the same seed always gives the same frame.

import { STEP } from './config.js';
import { createWorld, PHASE_DONE, PHASE_RACE } from './world.js';
import { SCREEN_DONE, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** The player's autopilot skill: quick, but beatable by the fastest rival. */
const PLAYER_AUTO = { topSpeed: 236, nerve: 0.97 };

const RACE_SECONDS = 18;
const DUEL_SECONDS = 32;
const FINISH_LIMIT_SECONDS = 600;

function autopilotStep(world, dt) {
  const player = world.state.player;
  player.ai = PLAYER_AUTO;
  const control = world.aiControl(player);
  player.ai = null;
  return world.step(dt, control);
}

/** Run the countdown, then race with the autopilot for `seconds` of race time. */
function simulate(world, seconds) {
  let guard = 0;
  const limit = Math.ceil((seconds + 8) / STEP);
  while (guard < limit) {
    autopilotStep(world, STEP);
    guard += 1;
    if (world.state.phase === PHASE_RACE && world.state.raceTime >= seconds) break;
    if (world.state.phase === PHASE_DONE) break;
  }
}

/**
 * Set `world` to the named scene (start, race, duel or finish; any other name is start)
 * and return the screen to draw over it and the best race time to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'race' && name !== 'duel' && name !== 'finish') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'finish') {
    let guard = 0;
    const limit = Math.ceil(FINISH_LIMIT_SECONDS / STEP);
    while (guard < limit && world.state.phase !== PHASE_DONE) {
      autopilotStep(world, STEP);
      guard += 1;
    }
    return { screen: SCREEN_DONE, best: world.state.player.finishTime };
  }
  simulate(world, name === 'duel' ? DUEL_SECONDS : RACE_SECONDS);
  return { screen: SCREEN_PLAY, best: 0 };
}

export { createWorld };
