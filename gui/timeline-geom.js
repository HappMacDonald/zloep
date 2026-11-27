// Pure timeline geometry. No DOM. A `view` is the visible tick range {from, to}.
// Positions are fractions of the view (the DOM layer renders them as percentages).
import { clipEnd, projectDuration } from '../engine/project.js';
import { msToTicks, ticksToMs } from '../engine/time.js';

// headroom: extra fraction of the project length shown beyond its end (room to drag an outro into).
export function fitView(project, headroom = 0) {
  const d = projectDuration(project);
  return { from: 0, to: Math.max(1, d + Math.round(d * headroom)) };
}

export const tickToFrac = (view, tick) => (tick - view.from) / (view.to - view.from);
export const fracToTick = (view, frac) => Math.round(view.from + frac * (view.to - view.from));

// Not clamped: a bar may extend beyond the view.
export function barRect(view, clip) {
  const span = view.to - view.from;
  return { left: (clip.start - view.from) / span, width: (clipEnd(clip) - clip.start) / span };
}

const MAX_LABEL = 24;
const shorten = s => (s.length > MAX_LABEL ? s.slice(0, MAX_LABEL - 1) + '…' : s);

function labelOf(project, c) {
  const media = c.mediaHash ? project.media.find(m => m.sha256 === c.mediaHash) : null;
  switch (c.kind) {
    case 'sequence':
    case 'image': return media ? shorten(media.name) : '';
    case 'text': { const first = String(c.text).split('\n')[0]; return first ? shorten(first) : '(empty)'; }
    default: return '';
  }
}

// Top row first: the topmost layer (last in the clip array) is displayed on top.
export function timelineRows(project) {
  return project.clips.map(c => ({
    id: c.id, kind: c.kind, label: labelOf(project, c), start: c.start, end: clipEnd(c),
  })).reverse();
}

export function fmtMs(ms) {
  if (ms === 0) return '0';
  if (ms < 1000) return `${ms}ms`;
  return `${+(ms / 1000).toFixed(3)}s`;
}

// Ruler marks on a nice 1/2/5 ms grid. `win` (default: the whole view) is the tick range the marks
// are chosen for: the step comes from the window's span (<= maxMarks marks), and only marks inside
// both the window and the view are returned. `win` may extend beyond the view (it is not clamped),
// so the step stays stable while the window slides past an edge. `frac` is relative to `view`.
export function rulerMarks(settings, view, maxMarks = 10, win = view) {
  const { tickRate, dilation } = settings;
  const lo = Math.max(win.from, view.from), hi = Math.min(win.to, view.to);
  if (hi < lo) return [];
  const fromMs = ticksToMs(lo, tickRate, dilation);
  const spanMs = ticksToMs(win.to - win.from, tickRate, dilation);
  let step = 1;
  search: for (let mag = 1; mag < 1e12; mag *= 10) {
    for (const m of [1, 2, 5]) {
      step = m * mag;
      if (spanMs / step + 1 <= maxMarks) break search;
    }
  }
  const marks = [];
  for (let ms = Math.ceil(fromMs / step) * step, n = 0; n < 1000; ms += step, n++) {
    const tick = Math.round(msToTicks(ms, tickRate, dilation));
    if (tick > hi) break;
    marks.push({ tick, frac: tickToFrac(view, tick), label: fmtMs(ms) });
  }
  return marks;
}
