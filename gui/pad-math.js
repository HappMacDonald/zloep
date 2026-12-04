// Pure maths for the 2D shadow-offset pad. The pad is a square: its centre is (0,0) and its edges are
// +-range project px. Positions are CSS px from the pad's top-left (px,py) or percentages (valueToPad).

// The pad's extent follows the font size (about one line height), with a floor for tiny fonts.
export const padRange = fontSize => (Number.isFinite(fontSize) ? Math.max(20, Math.round(fontSize * 1.2)) : 20);

// Pointer -> integer offsets. Within `thr` px of an axis' centre line the value snaps to 0 (Alt = `free`
// disables that); beyond the pad edge it clamps. Shift locks the axis that moved less since the gesture
// start `{px, py, dx, dy}` back to its start value.
export function padValue({ px, py, size, range, thr = 4, shift = false, free = false, start = null }) {
  const half = size / 2;
  const axis = p => {
    let d = p - half;
    if (!free && Math.abs(d) <= thr) d = 0;
    d = Math.max(-half, Math.min(half, d));
    return Math.round((d / half) * range) + 0;                // + 0 turns -0 into 0
  };
  let dx = axis(px), dy = axis(py);
  if (shift && start) {
    if (Math.abs(px - start.px) >= Math.abs(py - start.py)) dy = start.dy; else dx = start.dx;
  }
  return { dx, dy };
}

// Offsets -> dot position in percent of the pad; a value beyond the range pins to the edge.
export function valueToPad({ dx, dy, range }) {
  const pct = v => 50 + Math.max(-1, Math.min(1, v / range)) * 50;
  return { x: pct(dx), y: pct(dy) };
}

// Blur radius -> diameter of the halo ring as a percentage of the pad's width.
export const haloPercent = (blur, range) => (Math.max(0, blur) / range) * 100;
