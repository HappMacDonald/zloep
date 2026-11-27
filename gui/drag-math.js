// Pure drag math for timeline bars. Integer ticks; no DOM.
export const DRAG_THRESHOLD_PX = 3;

export function pxToTicks(view, dxPx, widthPx) {
  return Math.round(dxPx / widthPx * (view.to - view.from));
}

// mode: 'move' | 'trim-start' | 'trim-end'. orig: {start, duration}. snapTo: null or tick => tick.
// Returns the {start, duration} patch. Validity (start >= min, duration >= minDuration) wins over max.
export function dragPatch(mode, orig, deltaTicks, { snapTo = null, min = 0, max = Infinity, minDuration = 1 } = {}) {
  const snap = t => Math.round(snapTo ? snapTo(t) : t);
  const end = orig.start + orig.duration;
  if (mode === 'move') {
    const start = Math.max(Math.min(snap(orig.start + deltaTicks), max - orig.duration), min);
    return { start, duration: orig.duration };
  }
  if (mode === 'trim-start') {
    const start = Math.max(Math.min(snap(orig.start + deltaTicks), end - minDuration), min);
    return { start, duration: end - start };
  }
  if (mode === 'trim-end') {
    const e = Math.max(Math.min(snap(end + deltaTicks), max), orig.start + minDuration);
    return { start: orig.start, duration: e - orig.start };
  }
  throw new Error(`unknown drag mode ${mode}`);
}
