// Pure: where a sequence's frame table is blank, for painting on its timeline bar. No DOM.

// Runs of blank entries as [from, to] table offsets (ticks); adjacent blank entries merge into one run.
export function blankRuns(frames) {
  const runs = [];
  let at = 0;
  for (const f of frames) {
    const next = at + f.durationTicks;
    if (f.sourceFrame === null) {
      const last = runs[runs.length - 1];
      if (last && last[1] === at) last[1] = next; else runs.push([at, next]);
    }
    at = next;
  }
  return runs;
}

// CSS background-image painting each blank run in `color` over transparent; '' when there are none.
// Positions are percentages of the bar width (the table's total duration), so no per-run DOM is needed.
export function blankGradient(frames, color) {
  const runs = blankRuns(frames);
  if (!runs.length) return '';
  const total = frames.reduce((s, f) => s + f.durationTicks, 0);
  const pc = t => `${+(t / total * 100).toFixed(4)}%`;
  const stops = [];
  let at = 0;
  for (const [a, b] of runs) {
    if (a > at) stops.push(`transparent ${pc(at)} ${pc(a)}`);
    stops.push(`${color} ${pc(a)} ${pc(b)}`);
    at = b;
  }
  if (at < total) stops.push(`transparent ${pc(at)} 100%`);
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
