// Pure playback clock math. No DOM. `settings` is project.settings.
import { msToTicks, ticksToMs } from '../engine/time.js';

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
