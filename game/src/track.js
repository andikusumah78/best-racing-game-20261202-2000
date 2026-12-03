// The circuit: a closed Catmull-Rom spline through the control points, sampled into a
// dense polyline. Every question the race asks — where is this car, how far along the lap
// is it, which way does the road turn — is answered from those samples, so the track, the
// lap counter, the AI racing line and the minimap all agree with each other.

import { TRACK_HALF_WIDTH, TRACK_POINTS, TRACK_SAMPLES } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample the closed spline into TRACK_SAMPLES evenly spaced points with headings. */
function sampleTrack() {
  const points = [];
  const n = TRACK_POINTS.length;
  const perSeg = Math.floor(TRACK_SAMPLES / n);
  for (let seg = 0; seg < n; seg += 1) {
    const p0 = TRACK_POINTS[(seg - 1 + n) % n];
    const p1 = TRACK_POINTS[seg];
    const p2 = TRACK_POINTS[(seg + 1) % n];
    const p3 = TRACK_POINTS[(seg + 2) % n];
    for (let step = 0; step < perSeg; step += 1) {
      points.push(catmullRom(p0, p1, p2, p3, step / perSeg));
    }
  }
  while (points.length < TRACK_SAMPLES) points.push(points[points.length - 1]);
  // Heading of each sample: the direction to the next one.
  const headings = points.map((point, index) => {
    const next = points[(index + 1) % points.length];
    return Math.atan2(next[1] - point[1], next[0] - point[0]);
  });
  // Curvature ahead: how sharply the road turns over the next stretch, 0 on a straight.
  const curve = points.map((_, index) => {
    let turn = 0;
    for (let k = 1; k <= 24; k += 1) {
      let d = headings[(index + k) % points.length] - headings[(index + k - 1) % points.length];
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      turn += d;
    }
    return Math.abs(turn);
  });
  return { points, headings, curve };
}

const track = sampleTrack();
export const TRACK = track;
export const TRACK_LENGTH = track.points.length;

/** Index of the sample nearest (x, y). A coarse pass over every 8th sample, then a
 * refine around the best one: the centreline is smooth, so the coarse winner is always
 * within a few samples of the true nearest, and the scan costs ~90 checks, not 600. */
export function nearestSample(x, y) {
  let best = 0;
  let bestDist = Infinity;
  for (let index = 0; index < track.points.length; index += 8) {
    const dx = track.points[index][0] - x;
    const dy = track.points[index][1] - y;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  }
  const n = track.points.length;
  for (let offset = -8; offset <= 8; offset += 1) {
    const index = (best + offset + n) % n;
    const dx = track.points[index][0] - x;
    const dy = track.points[index][1] - y;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  }
  return { index: best, distance: Math.sqrt(bestDist) };
}

/** Signed progress delta between two sample indices, handling the start-line wrap. */
export function sampleDelta(from, to) {
  let delta = to - from;
  const n = track.points.length;
  if (delta > n / 2) delta -= n;
  else if (delta < -n / 2) delta += n;
  return delta;
}

/** Point on the centreline `ahead` samples past `index`, with its heading. */
export function pointAhead(index, ahead) {
  const at = (index + ahead + track.points.length) % track.points.length;
  return { x: track.points[at][0], y: track.points[at][1], heading: track.headings[at] };
}

/** The start line: the sample nearest the bottom straight's middle, facing east. */
export function startSample() {
  return nearestSample(560, 612).index;
}

export { TRACK_HALF_WIDTH };
