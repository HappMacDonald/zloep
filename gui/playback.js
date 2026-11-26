// Playhead + rAF clock. Takes performance.now() inside the rAF callback; tickAtMs clamps negatives.
import { tickAtMs, msForTick } from './clock.js';
import { projectDuration } from '../engine/project.js';

export function createPlayback({ getProject, onTick = () => {}, onState = () => {} }) {
  let tick = 0, playing = false, t0 = 0, raf = 0;
  const maxTick = () => Math.max(0, projectDuration(getProject()) - 1);

  function setTick(t) { if (t === tick) return; tick = t; onTick(t); }

  function loop() {
    raf = 0;
    if (!playing) return;
    const p = getProject(), dur = projectDuration(p);
    if (dur <= 0) { pause(); return; }
    setTick(tickAtMs(p.settings, performance.now() - t0, dur));
    raf = requestAnimationFrame(loop);
  }

  function play() {
    if (playing) return;
    const p = getProject(), dur = projectDuration(p);
    if (dur <= 0) return;
    if (tick >= dur) tick = 0;
    t0 = performance.now() - msForTick(p.settings, tick);
    playing = true; onState(true);
    raf = requestAnimationFrame(loop);
  }

  function pause() {
    if (!playing) return;
    playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    onState(false);
  }

  // Clamped to 0..duration-1. While playing, the loop origin follows the seek.
  function seek(t) {
    const c = Math.min(Math.max(0, Math.round(t)), maxTick());
    if (playing) t0 = performance.now() - msForTick(getProject().settings, c);
    setTick(c);
  }

  return {
    get tick() { return tick; },
    get playing() { return playing; },
    play, pause, seek,
    toggle() { playing ? pause() : play(); },
    clamp() { if (tick > maxTick()) seek(maxTick()); },   // after the project got shorter
  };
}
