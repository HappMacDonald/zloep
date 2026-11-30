// Pure playback clock math. No DOM. `settings` is project.settings.
import { msToTicks, ticksToMs } from '../engine/time.js';
import { tableStarts } from '../engine/frametable.js';

// Project tick shown `ms` after the loop origin. Clamps negatives to 0; loops over `duration` ticks.
export function tickAtMs(settings, ms, duration) {
  if (!(duration > 0)) return 0;
  const m = Math.max(0, ms);
  return Math.floor(msToTicks(m, settings.tickRate, settings.dilation)) % duration;
}

// Milliseconds of playback time at which `tick` is shown (used to set the loop origin).
export function msForTick(settings, tick) {
  return ticksToMs(Math.max(0, tick), settings.tickRate, settings.dilation);
}

// Next grid tick strictly beyond `tick` in direction dir (+1 / -1); the grid is multiples of `frame` ticks.
export function stepTick(tick, frame, dir) {
  const f = Math.max(1, Math.round(frame));
  return dir > 0 ? (Math.floor(tick / f) + 1) * f : Math.max(0, (Math.ceil(tick / f) - 1) * f);
}

// Nearest boundary strictly beyond `tick` in direction dir, from an ascending list; null if none.
export function stepBoundary(boundaries, tick, dir) {
  if (dir > 0) {
    for (const b of boundaries) if (b > tick) return b;
    return null;
  }
  for (let i = boundaries.length - 1; i >= 0; i--) if (boundaries[i] < tick) return boundaries[i];
  return null;
}

// Frame boundaries of the sequence in project ticks (start of each entry, plus its end); [] if none.
export function sequenceBoundaries(project) {
  const seq = project.clips.find(c => c.kind === 'sequence');
  return seq ? tableStarts(seq.frames).map(t => seq.start + t) : [];
}
