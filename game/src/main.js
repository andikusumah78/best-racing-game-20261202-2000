// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and race over. Sounds
// follow the race: the engine hums with the speed, the tyres hiss in a drift, beeps mark
// the countdown and a fanfare marks the flag.
//
// ?seed=N fixes the grid and the rivals' jitter. ?shot=start|race|duel|finish (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, RACE_LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_COUNTDOWN, EVENT_CRASH, EVENT_FINISH, EVENT_LAP, PHASE_DONE, PHASE_RACE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_DONE, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLight = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    world.reset();
    accumulator = 0;
    lastLight = 0;
    screen = SCREEN_PLAY;
    announce('Sunset Sprint GP. Lights out soon. 3 laps, 4 cars.');
  }

  function finishRace() {
    screen = SCREEN_DONE;
    const player = world.state.player;
    if (best === 0 || player.finishTime < best) {
      best = player.finishTime;
      saveBest(best);
    }
    audio.fanfare();
    announce(`Chequered flag. You finished ${player.position} of 4 in ${player.finishTime.toFixed(1)} seconds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_DONE) startRace();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function handleEvents(events) {
    if (events & EVENT_COUNTDOWN) {
      audio.countBeep(true);
      announce('Go!');
    }
    if (events & EVENT_LAP) {
      audio.lapChime();
      const player = world.state.player;
      announce(`Lap ${player.lap} of ${RACE_LAPS}.`);
    }
    if (events & EVENT_CRASH) audio.crashThud();
    if (events & EVENT_FINISH) finishRace();
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const events = world.step(STEP, input.control());
    // One beep per countdown light.
    if (world.state.phase === 'countdown' && world.state.countdownLight > lastLight) {
      lastLight = world.state.countdownLight;
      audio.countBeep(false);
    }
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const player = world.state.player;
    const racing = screen === SCREEN_PLAY && world.state.phase === PHASE_RACE;
    audio.engine(racing ? Math.abs(player.speed) / 240 : 0, racing);
    audio.skid(racing && player.skidding);
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Sprint GP. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
