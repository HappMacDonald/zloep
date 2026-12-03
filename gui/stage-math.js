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
// since the start; frame = frameOf(settings); thr = snap distance in project px.
// Order: Shift axis-lock -> snap (unless free) -> overhang clamp -> integer rounding.
// A locked axis neither moves nor snaps. Guides = frame lines (per axis) that the snap aligned to; an axis
// loses its guides if the clamp overrode the snap.
export function moveBox({ start, dx, dy, frame, thr, shift = false, free = false }) {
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
  const rx = overhangRange(start.width, frame.x, frame.width, start.x);
  const ry = overhangRange(start.height, frame.y, frame.height, start.y);
  const cx = Math.min(rx.hi, Math.max(rx.lo, x));
  const cy = Math.min(ry.hi, Math.max(ry.lo, y));
  if (cx !== x) guides.x = [];
  if (cy !== y) guides.y = [];
  return { x: rnd(cx), y: rnd(cy), guides };
}
