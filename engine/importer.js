// Pure: turns decoded animation data into project settings, a sequence clip, or a whole new project.
import { reduceFrac, gcd, sourceUsToTicks } from './time.js';
import { tableFromSource } from './frametable.js';
import { createProject } from './project.js';
import { run } from './commands.js';

// Most to least popular. Editable. Non-integer rates are exact rationals.
export const POPULAR_FPS = [
  [30, 1], [24, 1], [25, 1], [60, 1], [10, 1], [15, 1], [20, 1], [12, 1], [50, 1],
  [30000, 1001], [24000, 1001], [60000, 1001], [100, 1], [5, 1],
];
const periodMs = f => 1000 * f[1] / f[0];

// True if every delay is within tolMs of a (>=1) multiple of the fps period.
export function fitsGrid(durationsUs, fps, tolMs = 1) {
  const P = periodMs(fps);
  return durationsUs.every(us => {
    const ms = us / 1000;
    const k = Math.max(1, Math.round(ms / P));
    return Math.abs(ms - k * P) <= tolMs;
  });
}

// Candidate fps in trial order: popular rates matching any estimate `a`, then the estimates
// themselves (rounded to ms), then the GCD of all delays.
export function fpsCandidates(durationsUs, { popular = POPULAR_FPS, matchMs = 0.5, useGcd = true } = {}) {
  const ms = durationsUs.map(us => us / 1000);
  const rounded = ms.map(x => Math.max(1, Math.round(x)));
  const smallest = [...new Set(rounded)].sort((x, y) => x - y).slice(0, 3);
  const as = [ms.reduce((s, x) => s + x, 0) / ms.length, ...smallest];   // a0 = mean, a1..a3 = held-frame adjusted
  const out = [], seen = new Set();
  const add = (fps, source, a) => {
    const key = fps.join('/');
    if (!seen.has(key)) { seen.add(key); out.push({ fps, source, a }); }
  };
  for (const f of popular) {
    const a = as.find(v => Math.abs(periodMs(f) - v) <= matchMs);
    if (a !== undefined) add([...f], 'popular', a);
  }
  for (const a of as) add(reduceFrac(1000, Math.max(1, Math.round(a))), 'measured', a);
  if (useGcd) {
    const g = rounded.reduce((acc, x) => gcd(acc, x), 0);
    if (g >= 2) add(reduceFrac(1000, g), 'gcd', g);
  }
  return out;
}

// -> {fps, source: 'popular'|'measured'|'gcd'|'fallback'}. Fallback default 1 ms ([1000,1]);
// pass fallback:[100,1] for GIF later.
export function chooseFps(durationsUs, opts = {}) {
  const fallback = opts.fallback ?? [1000, 1];
  if (durationsUs.length) {
    for (const c of fpsCandidates(durationsUs, opts))
      if (fitsGrid(durationsUs, c.fps, opts.fitMs ?? 1)) return { fps: c.fps, source: c.source };
  }
  return { fps: [...fallback], source: 'fallback' };
}

// Decoders report null/0 durations for stills (and some broken files). Replace with a fallback.
export function cleanDurations(durationsUs, frameCount, fallbackUs = 100000) {
  if (durationsUs.length !== frameCount)
    throw new RangeError(`durations (${durationsUs.length}) != frameCount (${frameCount})`);
  return durationsUs.map(us => (Number.isFinite(us) && us > 0) ? us : fallbackUs);
}

// What a fresh document takes from its media. Extra key fpsSource is for display only.
export function importSettings(entry, durationsUs, opts = {}) {
  const d = cleanDurations(durationsUs, entry.frameCount, opts.fallbackUs);
  const { fps, source } = chooseFps(d, opts);
  return { width: entry.dimensions[0], height: entry.dimensions[1], fps, fpsSource: source };
}

// Sequence clip WITHOUT id (addClip assigns it). start/x/y leave the door open for later composition.
export function sequenceClipFor(entry, durationsUs, tickRate, { start = 0, x = 0, y = 0, alpha = 1, fallbackUs } = {}) {
  const d = cleanDurations(durationsUs, entry.frameCount, fallbackUs);
  return {
    kind: 'sequence', mediaHash: entry.sha256,
    frames: tableFromSource(d, sourceUsToTicks, tickRate),
    start, x, y, alpha,
  };
}

// "Import = new document": a project holding exactly this media and one clip.
export function projectFromImport(entry, durationsUs, opts = {}) {
  const { fpsSource, ...settings } = importSettings(entry, durationsUs, opts);
  let p = createProject(settings);
  p = run(p, { type: 'addMedia', entry }).project;
  const clip = sequenceClipFor(entry, durationsUs, p.settings.tickRate, opts);
  const r = run(p, { type: 'addClip', clip });
  return { project: r.project, clipId: r.result, fpsSource };
}
