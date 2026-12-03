// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The circuit is drawn from the same spline the race runs on, so the asphalt the
// player sees is the asphalt the physics drives on.

import { CAR, FIELD, FONT, KMH_PER_PXS, PALETTE, RACE_LAPS, TRACK_HALF_WIDTH } from './config.js';
import { startSample, TRACK, TRACK_LENGTH } from './track.js';
import { PHASE_COUNTDOWN, PHASE_DONE, PHASE_RACE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_DONE = 'done';

/** Skid marks fade after this many frames. */
const SKID_LIFE = 150;
const SKID_MAX = 240;

function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const millis = Math.floor((rest - whole) * 1000);
  return `${String(minutes).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const skidMarks = [];
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight = 600) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function traceCentreline() {
    context.beginPath();
    TRACK.points.forEach((point, index) => {
      if (index === 0) context.moveTo(point[0], point[1]);
      else context.lineTo(point[0], point[1]);
    });
    context.closePath();
  }

  function drawGrass() {
    context.fillStyle = PALETTE.grassDark;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mow stripes: alternating bands across the infield.
    context.fillStyle = PALETTE.grassLight;
    for (let x = 0; x < FIELD.width; x += 160) {
      context.fillRect(x, 0, 80, FIELD.height);
    }
    // A sandy runoff outside the hairpin.
    context.fillStyle = PALETTE.sand;
    context.beginPath();
    context.ellipse(250, 300, 90, 70, 0.5, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(1050, 480, 80, 60, -0.4, 0, Math.PI * 2);
    context.fill();
  }

  function drawTrack() {
    // White edge, then asphalt over it, leaving a pale rim.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    traceCentreline();
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = TRACK_HALF_WIDTH * 2 + 8;
    context.stroke();
    traceCentreline();
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK_HALF_WIDTH * 2;
    context.stroke();
    // Red-and-white curbs where the road turns hardest (tight corners only).
    for (let i = 0; i < TRACK_LENGTH; i += 4) {
      if (TRACK.curve[i] < 0.5) continue;
      const point = TRACK.points[i];
      const heading = TRACK.headings[i];
      const nx = Math.cos(heading + Math.PI / 2);
      const ny = Math.sin(heading + Math.PI / 2);
      const red = Math.floor(i / 4) % 2 === 0;
      context.fillStyle = red ? PALETTE.curbRed : PALETTE.curbWhite;
      for (const side of [-1, 1]) {
        context.beginPath();
        context.arc(point[0] + nx * side * (TRACK_HALF_WIDTH - 2), point[1] + ny * side * (TRACK_HALF_WIDTH - 2), 6, 0, Math.PI * 2);
        context.fill();
      }
    }
    // Dashed centre line.
    context.setLineDash([26, 30]);
    traceCentreline();
    context.strokeStyle = PALETTE.centreDash;
    context.lineWidth = 3;
    context.stroke();
    context.setLineDash([]);
    drawStartLine();
  }

  function drawStartLine() {
    const at = startSample();
    const point = TRACK.points[at];
    const heading = TRACK.headings[at];
    const nx = Math.cos(heading + Math.PI / 2);
    const ny = Math.sin(heading + Math.PI / 2);
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    const rows = 2;
    const cols = 12;
    const cellW = (TRACK_HALF_WIDTH * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const across = -TRACK_HALF_WIDTH + c * cellW;
        const along = (r - rows / 2) * 7;
        context.fillStyle = (r + c) % 2 === 0 ? '#f2efe6' : '#17181c';
        context.fillRect(point[0] + nx * across + dx * along - cellW / 2, point[1] + ny * across + dy * along - 3.5, cellW, 7);
      }
    }
  }

  function drawSkids(cars) {
    for (const car of cars) {
      if (!car.skidding) continue;
      const rearX = car.x - Math.cos(car.angle) * (CAR.length / 2);
      const rearY = car.y - Math.sin(car.angle) * (CAR.length / 2);
      const nx = Math.cos(car.angle + Math.PI / 2);
      const ny = Math.sin(car.angle + Math.PI / 2);
      for (const side of [-1, 1]) {
        skidMarks.push({ x: rearX + nx * side * 8, y: rearY + ny * side * 8, life: SKID_LIFE });
      }
    }
    while (skidMarks.length > SKID_MAX) skidMarks.shift();
    context.fillStyle = '#22242a';
    for (let i = skidMarks.length - 1; i >= 0; i -= 1) {
      const mark = skidMarks[i];
      mark.life -= 1;
      if (mark.life <= 0) {
        skidMarks.splice(i, 1);
        continue;
      }
      context.globalAlpha = (mark.life / SKID_LIFE) * 0.55;
      context.fillRect(mark.x - 2, mark.y - 2, 4, 4);
    }
    context.globalAlpha = 1;
  }

  function drawCar(car, isPlayer) {
    context.save();
    context.translate(car.x, car.y);
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(3, 5, CAR.length / 2, CAR.width / 2 + 1, car.angle, 0, Math.PI * 2);
    context.fill();
    context.rotate(car.angle);
    if (car.crashed > 0 && Math.floor(car.crashed * 20) % 2 === 0) context.globalAlpha = 0.55;
    // Body.
    context.fillStyle = car.color;
    context.beginPath();
    context.roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    context.fill();
    // Nose stripe and cockpit.
    context.fillStyle = 'rgba(255,255,255,0.28)';
    context.fillRect(-2, -CAR.width / 2 + 2, 6, CAR.width - 4);
    context.fillStyle = '#1c2430';
    context.beginPath();
    context.roundRect(-6, -8, 14, 16, 4);
    context.fill();
    // Headlights.
    context.fillStyle = '#fff8c9';
    context.fillRect(CAR.length / 2 - 3, -CAR.width / 2 + 3, 3, 4);
    context.fillRect(CAR.length / 2 - 3, CAR.width / 2 - 7, 3, 4);
    // Rear wing.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 4, CAR.width + 4);
    context.restore();
    // Only the player's car carries a name tag: rival tags overlap in a close pack.
    if (isPlayer) text(`YOU · ${car.name}`, car.x, car.y - CAR.width / 2 - 8, 13, '#ffffff', 'center', 700);
  }

  function drawSpeedLines(speed) {
    if (speed < 170) return;
    const alpha = Math.min(0.5, (speed - 170) / 140);
    context.strokeStyle = `rgba(255,255,255,${alpha})`;
    context.lineWidth = 2;
    for (let i = 0; i < 10; i += 1) {
      const y = ((i * 137 + Math.floor(performance.now() / 16) * 9) % FIELD.height);
      const x = (i * 211) % FIELD.width;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 34, y);
      context.stroke();
    }
  }

  function drawMinimap(cars) {
    // The infield is empty grass: the minimap sits there, never over the asphalt.
    const w = 190;
    const h = 106;
    const x0 = FIELD.width / 2 - w / 2;
    const y0 = FIELD.height / 2 - h / 2;
    const scale = Math.min(w / FIELD.width, h / FIELD.height);
    const ox = x0 + (w - FIELD.width * scale) / 2;
    const oy = y0 + (h - FIELD.height * scale) / 2;
    context.fillStyle = 'rgba(18,20,28,0.72)';
    context.beginPath();
    context.roundRect(x0 - 6, y0 - 6, w + 12, h + 12, 8);
    context.fill();
    context.strokeStyle = '#8b93a3';
    context.lineWidth = 3;
    context.beginPath();
    TRACK.points.forEach((point, index) => {
      const px = ox + point[0] * scale;
      const py = oy + point[1] * scale;
      if (index === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    });
    context.closePath();
    context.stroke();
    for (const car of cars) {
      context.fillStyle = car.color;
      context.beginPath();
      context.arc(ox + car.x * scale, oy + car.y * scale, car === cars[0] ? 5 : 4, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawHud(state) {
    const player = state.player;
    context.textBaseline = 'top';
    // Top-left: lap and position.
    context.fillStyle = 'rgba(18,20,28,0.72)';
    context.beginPath();
    context.roundRect(14, 12, 250, 64, 10);
    context.fill();
    text(`LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`, 28, 20, 30, PALETTE.text, 'left', 800);
    text(`POS ${player.position}/4`, 28, 52, 20, PALETTE.gold, 'left', 700);
    // Top-centre: race time and best lap, on a pill so the track never shows through.
    context.fillStyle = 'rgba(18,20,28,0.72)';
    context.beginPath();
    context.roundRect(FIELD.width / 2 - 130, 12, 260, 64, 10);
    context.fill();
    text(formatTime(state.raceTime), FIELD.width / 2, 16, 30, PALETTE.text, 'center', 800);
    text(`BEST LAP ${formatTime(state.bestLap)}`, FIELD.width / 2, 50, 16, PALETTE.muted, 'center', 600);
    // Top-right: speed.
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_PXS);
    context.fillStyle = 'rgba(18,20,28,0.72)';
    context.beginPath();
    context.roundRect(FIELD.width - 214, 12, 200, 64, 10);
    context.fill();
    text(`${kmh}`, FIELD.width - 76, 16, 34, PALETTE.text, 'right', 800);
    text('km/h', FIELD.width - 28, 30, 16, PALETTE.muted, 'right', 600);
    text(player.offTrack ? 'OFF TRACK' : '', FIELD.width - 114, 54, 14, '#ffb454', 'center', 700);
    drawMinimap(state.cars);
  }

  function drawCountdownLights(state) {
    if (state.phase !== PHASE_COUNTDOWN) return;
    const cx = FIELD.width / 2;
    const cy = 150;
    for (let light = 0; light < 3; light += 1) {
      const lit = state.countdownLight > light;
      context.fillStyle = lit ? PALETTE.lightRed : '#3a2020';
      context.beginPath();
      context.arc(cx - 56 + light * 56, cy, 22, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#0c0e12';
      context.lineWidth = 3;
      context.stroke();
    }
    if (state.countdownLight >= 3) {
      text('GET READY…', cx, cy + 40, 26, PALETTE.text, 'center', 800);
    }
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const lineHeight = 32;
    const height = 150 + lines.length * lineHeight + 64;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 46, PALETTE.text, 'center', 800);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 128 + index * lineHeight, 21, PALETTE.muted, 'center', 600);
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.gold, 'center', 700);
  }

  /** Paint one frame: the circuit, the cars, then the HUD or a panel for the screen. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0e1116';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGrass();
    drawTrack();
    drawSkids(state.cars);
    // Slowest cars first, so the leader paints on top.
    const ordered = [...state.cars].sort((a, b) => a.position - b.position);
    for (const car of ordered) drawCar(car, car === state.player);
    drawSpeedLines(Math.abs(state.player.speed));
    if (screen === SCREEN_TITLE) {
      drawPanel(
        'SUNSET SPRINT GP',
        ['Pantai Senja Circuit · 3 laps · 4 cars', 'Out-brake your rivals into the hairpin.', 'Steer with ← → or A D · throttle ↑ or W · brake ↓ or S', best > 0 ? `Best race ${formatTime(best)}` : 'First to the chequered flag wins.'],
        'Press Space or click to start',
      );
      return;
    }
    drawHud(state);
    if (state.phase === PHASE_COUNTDOWN) {
      drawCountdownLights(state);
      text('GET READY…', FIELD.width / 2, 210, 26, PALETTE.text, 'center', 800);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The race waits for you.'], 'Press P or Space to resume');
    } else if (screen === SCREEN_DONE || state.phase === PHASE_DONE) {
      const player = state.player;
      const place = player.position === 1 ? '1st' : player.position === 2 ? '2nd' : player.position === 3 ? '3rd' : '4th';
      const lines = [
        `You finished ${place} of 4 in ${formatTime(player.finishTime)}`,
        `Best lap ${formatTime(state.bestLap)}${best > 0 && player.finishTime < best ? ' — a new best race!' : ''}`,
        state.winner && state.winner !== player ? `${state.winner.name} took the win in ${formatTime(state.winner.finishTime)}.` : 'You took the chequered flag first.',
      ];
      drawPanel('CHEQUERED FLAG', lines, 'Press Space or click to race again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, formatTime };
}
