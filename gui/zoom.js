// Pure zoom math for the scrolling timeline. zoom 1 = fit to the viewport width. No DOM.
export const MAX_ZOOM_CAP = 256;

export const clampZoom = (z, maxZoom) => Math.min(Math.max(1, z), Math.max(1, maxZoom));

// Deepest useful zoom: about `minFrames` project frames across the viewport, hard-capped.
export function maxZoomFor(totalTicks, frameTicks, { minFrames = 4, cap = MAX_ZOOM_CAP } = {}) {
  return Math.min(cap, Math.max(1, totalTicks / (Math.max(1, frameTicks) * minFrames)));
}

// Wheel notch (deltaY ~ +-100) -> about x1.22 per notch; wheel up (negative deltaY) zooms in.
export const wheelZoom = (zoom, deltaY, maxZoom) => clampZoom(zoom * Math.exp(-deltaY * 0.002), maxZoom);

// scrollLeft that keeps the track point at `anchorFrac` under `anchorPx` of the viewport.
export function anchoredScroll({ anchorFrac, anchorPx, zoom, clientWidth }) {
  return Math.max(0, anchorFrac * zoom * clientWidth - anchorPx);
}
