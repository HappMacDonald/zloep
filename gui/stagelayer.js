// Overlay layer over the preview canvas: the outline (later: handles) of the selected overlay.
// Positioned by JS to match the canvas's box (the canvas is flex-centred and CSS-scaled); everything inside
// it is percent of the project size, so it needs no work on resize. Never clipped (overhang is allowed).
// Read-only for now; the box is dashed ("ghost") while the clip is not visible at the playhead.
import { h, setClass, setStyle } from './dom.js';
import { overlayBounds, boxPercent, visibleAt } from './stage-math.js';

export function createStageLayer({ canvas, getProject, getSelectedId, measureText }) {
  const sel = h('div', { class: 'stage-sel off' });
  const el = h('div', { class: 'stage-layer' }, sel);
  let tick = 0;
  let cur = null;          // the selected overlay clip currently outlined, or null

  // Put the layer exactly over the canvas. Positions are relative to the stage (its offset parent).
  let watched = null;
  const ro = new ResizeObserver(() => place());
  ro.observe(canvas);
  function place() {
    const stage = el.parentElement;
    if (!stage) return;
    if (stage !== watched) { watched = stage; ro.observe(stage); }   // centring moves with the stage
    const c = canvas.getBoundingClientRect(), s = stage.getBoundingClientRect();
    setStyle(el, 'left', `${c.left - s.left - stage.clientLeft}px`);
    setStyle(el, 'top', `${c.top - s.top - stage.clientTop}px`);
    setStyle(el, 'width', `${c.width}px`);
    setStyle(el, 'height', `${c.height}px`);
  }

  // After any project or selection change.
  function update() {
    const p = getProject();
    const id = getSelectedId();
    const clip = id === null ? null : p.clips.find(c => c.id === id);
    cur = clip && clip.kind !== 'sequence' ? clip : null;
    const b = cur && overlayBounds(p, cur, measureText);
    setClass(sel, 'off', !b);
    if (!b) return;
    const pc = boxPercent(b, p.settings.width, p.settings.height);
    setStyle(sel, 'left', `${pc.left}%`);
    setStyle(sel, 'top', `${pc.top}%`);
    setStyle(sel, 'width', `${pc.width}%`);
    setStyle(sel, 'height', `${pc.height}%`);
    setClass(sel, 'ghost', !visibleAt(cur, tick));
  }

  // Playhead moved (cheap: no measuring).
  function setTick(t) {
    tick = t;
    if (cur) setClass(sel, 'ghost', !visibleAt(cur, tick));
  }

  return { el, update, setTick, place };
}
