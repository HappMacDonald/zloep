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
