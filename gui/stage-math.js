// Pure geometry for the preview overlay layer (no DOM). Project px = canvas px (settings.width x height).
import { clipBounds } from '../engine/query.js';

// The region that ends up in the export: the crop, else the whole canvas.
export function frameOf(settings) {
  const c = settings.crop;
  return c ? { x: c.x, y: c.y, width: c.width, height: c.height }
           : { x: 0, y: 0, width: settings.width, height: settings.height };
}

// Overlay span test, half-open like every span: [start, start + duration).
export function visibleAt(clip, tick) {
  return tick >= clip.start && tick < clip.start + clip.duration;
}

// clipBounds gives only {width,height} for text; add the anchor (x,y = top-left). null = unknown size.
export function overlayBounds(p, clip, measureText) {
  const b = clipBounds(p, clip, measureText);
  return b && { x: clip.x, y: clip.y, width: b.width, height: b.height };
}

// Box in percent of the project size (the overlay layer is exactly the canvas box). Negative and >100 are fine.
export function boxPercent(b, W, H) {
  return { left: b.x * 100 / W, top: b.y * 100 / H, width: b.width * 100 / W, height: b.height * 100 / H };
}

// Pointer (client CSS px) -> project px, float. rect = canvas.getBoundingClientRect(). Independent of DPR
// and page zoom. null when the canvas has no size.
export function clientToProject(cx, cy, rect, W, H) {
  if (!(rect.width > 0 && rect.height > 0)) return null;
  return { x: (cx - rect.left) * W / rect.width, y: (cy - rect.top) * H / rect.height };
}

// ---- translate (drag / nudge) ----

// Allowed range for a box's start along one axis: it may overhang the frame until it only touches it
// (zero overlap). A box that already starts beyond that keeps its own start as the limit on that side,
// so the clamp never pulls it back.
export function overhangRange(size, frameStart, frameSize, startPos) {
  return { lo: Math.min(frameStart - size, startPos), hi: Math.max(frameStart + frameSize, startPos) };
}

// cands = [{d, line}]: d = signed move that would reach `line`. The closest within thr wins (inclusive).
// Several candidates with the same d all contribute their lines (for guides). null if none in reach.
export function bestSnap(cands, thr) {
  let best = null;
  for (const c of cands) if (Math.abs(c.d) <= thr && (best === null || Math.abs(c.d) < Math.abs(best.d))) best = c;
  if (!best) return null;
  return { d: best.d, lines: [...new Set(cands.filter(c => Math.abs(c.d - best.d) < 1e-9).map(c => c.line))] };
}

// Matching features only: start-to-start, centre-to-centre, end-to-end.
function snapAxis(pos, size, fStart, fSize, thr) {
  const feats = [pos, pos + size / 2, pos + size];
  const targs = [fStart, fStart + fSize / 2, fStart + fSize];
  return bestSnap(targs.map((line, i) => ({ d: line - feats[i], line })), thr);
}

const rnd = v => Math.round(v) + 0;   // + 0 turns -0 into 0

// One translate step. start = the box at drag start {x,y,width,height}; dx,dy = pointer movement in project px
// since the start; frame = frameOf(settings); thr = snap distance in project px. `inside` (optional rect, used
// by the crop editor) keeps the box entirely within it instead of allowing the overhang.
// Order: Shift axis-lock -> snap (unless free) -> clamp -> integer rounding. A locked axis neither moves nor
// snaps. Guides = frame lines (per axis) that the snap aligned to; an axis loses its guides if the clamp
// overrode the snap.
export function moveBox({ start, dx, dy, frame, thr, shift = false, free = false, inside = null }) {
  let lockX = false, lockY = false;
  if (shift) { if (Math.abs(dx) >= Math.abs(dy)) { dy = 0; lockY = true; } else { dx = 0; lockX = true; } }
  let x = start.x + dx, y = start.y + dy;
  const guides = { x: [], y: [] };
  if (!free) {
    const sx = lockX ? null : snapAxis(x, start.width, frame.x, frame.width, thr);
    const sy = lockY ? null : snapAxis(y, start.height, frame.y, frame.height, thr);
    if (sx) { x += sx.d; guides.x = sx.lines; }
    if (sy) { y += sy.d; guides.y = sy.lines; }
  }
  const rx = inside ? { lo: inside.x, hi: inside.x + inside.width - start.width }
    : overhangRange(start.width, frame.x, frame.width, start.x);
  const ry = inside ? { lo: inside.y, hi: inside.y + inside.height - start.height }
    : overhangRange(start.height, frame.y, frame.height, start.y);
  const cx = Math.min(rx.hi, Math.max(rx.lo, x));
  const cy = Math.min(ry.hi, Math.max(ry.lo, y));
  if (cx !== x) guides.x = [];
  if (cy !== y) guides.y = [];
  return { x: rnd(cx), y: rnd(cy), guides };
}

// ---- resize (rect handles, crop editor) ----

// One axis of a resize. The span is [a0, b0]; m = which side moves (-1: a, +1: b, 0: none); d = pointer delta;
// bounds = [lo, hi] the moving edge must stay within. The moving edge: snaps to any of `lines` within thr
// (unless free), then stays within bounds (never pulled back if it starts beyond) and at least 1 away from
// the fixed edge (no flip). Guides drop if the clamp won.
function resizeAxis(a0, b0, m, d, lines, bounds, thr, free) {
  if (m === 0) return { a: a0, b: b0, lines: [] };
  const moving0 = m < 0 ? a0 : b0, fixed = m < 0 ? b0 : a0;
  let e = moving0 + d, g = [];
  if (!free) {
    const s = bestSnap(lines.map(line => ({ d: line - e, line })), thr);
    if (s) { e += s.d; g = s.lines; }
  }
  const lo = Math.min(bounds[0], moving0), hi = Math.max(bounds[1], moving0);
  const c = m < 0 ? Math.min(Math.max(e, lo), fixed - 1) : Math.max(Math.min(e, hi), fixed + 1);
  if (c !== e) g = [];
  return m < 0 ? { a: c, b: fixed, lines: g } : { a: fixed, b: c, lines: g };
}

// One resize step. start = box at drag start {x,y,width,height}; handle = 'n'|'ne'|'e'|'se'|'s'|'sw'|'w'|'nw';
// dx,dy = pointer movement in project px; frame = frameOf(settings); canvas = {width,height};
// thr = snap reach in project px. Edges stay within [-W, 2W] x [-H, 2H] of the canvas, or within `inside`
// (optional rect) when given. Returns {x, y, width, height, guides:{x,y}} with integer edges.
export function resizeBox({ start, handle, dx, dy, frame, canvas, thr, shift = false, free = false, inside = null }) {
  const mx = handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0;
  const my = handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0;
  const w0 = start.width, h0 = start.height;
  const L0 = start.x, R0 = L0 + w0, T0 = start.y, B0 = T0 + h0;
  const linesX = [frame.x, frame.x + frame.width / 2, frame.x + frame.width];
  const linesY = [frame.y, frame.y + frame.height / 2, frame.y + frame.height];
  const bx = inside ? [inside.x, inside.x + inside.width] : [-canvas.width, 2 * canvas.width];
  const by = inside ? [inside.y, inside.y + inside.height] : [-canvas.height, 2 * canvas.height];
  const axX = () => resizeAxis(L0, R0, mx, dx, linesX, bx, thr, free);
  const axY = () => resizeAxis(T0, B0, my, dy, linesY, by, thr, free);
  let X, Y;
  if (shift && mx && my && w0 > 0 && h0 > 0) {
    // Aspect lock: the axis with the larger relative change leads (and snaps); the other follows the scale.
    const useX = Math.abs((w0 + mx * dx) / w0 - 1) >= Math.abs((h0 + my * dy) / h0 - 1);
    const D = useX ? axX() : axY();
    const s0 = (D.b - D.a) / (useX ? w0 : h0);
    let s = s0;
    const [oa0, ob0, om, osize, obnd] = useX ? [T0, B0, my, h0, by] : [L0, R0, mx, w0, bx];
    const f = om < 0 ? ob0 : oa0, m0 = om < 0 ? oa0 : ob0;             // the follower's fixed / moving edge
    const lo = Math.min(obnd[0], m0), hi = Math.max(obnd[1], m0);
    s = Math.min(s, (om > 0 ? hi - f : f - lo) / osize);                // follower stays inside its limits
    s = Math.max(s, 1 / w0, 1 / h0);                                    // and nothing shrinks below 1 px
    const edges = (a0, b0, m, size) => (m < 0 ? { a: b0 - s * size, b: b0 } : { a: a0, b: a0 + s * size });
    X = edges(L0, R0, mx, w0); Y = edges(T0, B0, my, h0);
    const g = s === s0 ? D.lines : [];
    X.lines = useX ? g : []; Y.lines = useX ? [] : g;
  } else {
    X = axX(); Y = axY();
  }
  return {
    x: rnd(X.a), y: rnd(Y.a),
    width: rnd(X.b) - rnd(X.a), height: rnd(Y.b) - rnd(Y.a),
    guides: { x: X.lines, y: Y.lines },
  };
}

// The crop to store for an edited box: null when it covers the whole canvas.
export function cropFromBox(b, W, H) {
  if (b.x === 0 && b.y === 0 && b.width === W && b.height === H) return null;
  return { x: b.x, y: b.y, width: b.width, height: b.height };
}
