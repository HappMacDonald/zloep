// Overlay layer over the preview canvas: the selected overlay's box (or, in crop mode, the document crop box)
// with translate-by-drag, resize handles, arrow nudge, snap guides and the crop dimming.
// Positioned by JS to match the canvas's box (the canvas is flex-centred and CSS-scaled); everything inside it
// is percent of the project size. Never clipped (overlays may overhang the frame).
// An overlay box is dashed ("ghost", not interactive, not focusable) while the clip is not visible at the
// playhead. Crop mode (cropMode.active): nothing is selected, the box is the crop (null = full canvas),
// edits are setSettings {crop}, and the box must stay inside the canvas.
// `history` is the GATED history: a press while the JSON panel is dirty asks the guard and starts nothing.
import { h, setClass, setStyle } from './dom.js';
import {
  overlayBounds, boxPercent, visibleAt, frameOf, clientToProject, moveBox, resizeBox, cropFromBox,
} from './stage-math.js';

const SNAP_PX = 6;      // snap reach, screen px
const DRAG_PX = 3;      // movement before a press becomes a drag
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function createStageLayer({ canvas, history, getProject, getSelectedId, measureText, cropMode }) {
  const guideV = [0, 1, 2].map(() => h('div', { class: 'stage-guide v off' }));
  const guideH = [0, 1, 2].map(() => h('div', { class: 'stage-guide h off' }));
  const handleEls = HANDLES.map(k => h('div', { class: `stage-h ${k}`, dataset: { handle: k } }));
  const sel = h('div', { class: 'stage-sel off', tabIndex: -1 }, ...handleEls);
  const hole = h('div', { class: 'stage-hole' });
  const dim = h('div', { class: 'stage-dim off' }, hole);       // clips the hole's giant shadow to the canvas
  const el = h('div', { class: 'stage-layer' }, dim, ...guideV, ...guideH, sel);
  let tick = 0;
  let cur = null;          // the selected overlay clip currently outlined, or null (always null in crop mode)
  let shownId = null;      // clip id, 'crop', or null: arrows must not follow a change of it
  let press = null;        // pointer gesture in progress (see onDown)

  const blurSel = () => { if (document.activeElement === sel) sel.blur(); };
  const setBox = (node, pc) => {
    setStyle(node, 'left', `${pc.left}%`);
    setStyle(node, 'top', `${pc.top}%`);
    setStyle(node, 'width', `${pc.width}%`);
    setStyle(node, 'height', `${pc.height}%`);
  };

  // ---- placement over the canvas ----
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

  // ---- box and ghost ----
  function applyGhost(ghost) {
    setClass(sel, 'ghost', ghost);
    const ti = ghost ? -1 : 0;
    if (sel.tabIndex !== ti) sel.tabIndex = ti;
    if (ghost) blurSel();
  }

  function showCrop(p) {
    cur = null;
    if (shownId !== 'crop') { shownId = 'crop'; blurSel(); }
    const { width: W, height: H } = p.settings;
    const pc = boxPercent(p.settings.crop ?? { x: 0, y: 0, width: W, height: H }, W, H);
    setBox(sel, pc); setBox(hole, pc);
    setClass(sel, 'off', false);
    setClass(sel, 'cropping', true);
    setClass(sel, 'resizable', true);
    setClass(dim, 'off', false);
    applyGhost(false);
  }

  // After any project, selection or crop-mode change (also fires on every drag preview).
  function update() {
    const p = getProject();
    if (cropMode.active) { showCrop(p); return; }
    setClass(dim, 'off', true);
    setClass(sel, 'cropping', false);
    const id = getSelectedId();
    const clip = id === null ? null : p.clips.find(c => c.id === id);
    cur = clip && clip.kind !== 'sequence' ? clip : null;
    const curId = cur ? cur.id : null;
    if (curId !== shownId) { shownId = curId; blurSel(); }
    const b = cur && overlayBounds(p, cur, measureText);
    setClass(sel, 'off', !b);
    if (!b) { if (sel.tabIndex !== -1) sel.tabIndex = -1; return; }
    setBox(sel, boxPercent(b, p.settings.width, p.settings.height));
    setClass(sel, 'resizable', cur.kind === 'rect');
    applyGhost(!visibleAt(cur, tick));
  }

  // Playhead moved (cheap: no measuring).
  function setTick(t) {
    tick = t;
    if (cur && !sel.classList.contains('off')) applyGhost(!visibleAt(cur, tick));
  }

  // ---- snap guides: frame lines, drawn across the frame ----
  function showGuides(g, frame, W, H) {
    guideV.forEach((d, i) => {
      const x = g.x[i];
      setClass(d, 'off', x === undefined);
      if (x === undefined) return;
      setStyle(d, 'left', `${x * 100 / W}%`);
      setStyle(d, 'top', `${frame.y * 100 / H}%`);
      setStyle(d, 'height', `${frame.height * 100 / H}%`);
    });
    guideH.forEach((d, i) => {
      const y = g.y[i];
      setClass(d, 'off', y === undefined);
      if (y === undefined) return;
      setStyle(d, 'top', `${y * 100 / H}%`);
      setStyle(d, 'left', `${frame.x * 100 / W}%`);
      setStyle(d, 'width', `${frame.width * 100 / W}%`);
    });
  }
  const hideGuides = () => showGuides({ x: [], y: [] }, { x: 0, y: 0, width: 0, height: 0 }, 1, 1);

  // ---- what a gesture acts on ----
  // -> { crop, id, kind, start, frame, inside, resizable, W, H } or null.
  function target() {
    const p = getProject();
    const { width: W, height: H } = p.settings;
    if (cropMode.active) {
      const full = { x: 0, y: 0, width: W, height: H };
      return { crop: true, start: p.settings.crop ?? full, frame: full, inside: full, resizable: true, W, H };
    }
    if (!cur) return null;
    const start = overlayBounds(p, cur, measureText);
    if (!start) return null;
    return { crop: false, id: cur.id, kind: cur.kind, start, frame: frameOf(p.settings), inside: null,
      resizable: cur.kind === 'rect', W, H };
  }
  // r = {x, y} (move) or {x, y, width, height} (resize) -> the command that applies it.
  function commandFor(tg, r) {
    if (tg.crop) {
      const box = { x: r.x, y: r.y, width: r.width ?? tg.start.width, height: r.height ?? tg.start.height };
      return { type: 'setSettings', patch: { crop: cropFromBox(box, tg.W, tg.H) } };
    }
    const patch = { x: r.x, y: r.y };
    if (r.width !== undefined) { patch.width = r.width; patch.height = r.height; }
    return { type: 'patchClip', id: tg.id, patch };
  }

  // ---- drag (move, or resize when a handle was pressed) ----
  // press = { pid, cx, cy (client at press), p0 (project px at press), rect, tg (target), handle (null = move),
  //           thr (snap reach in project px), session (null until the 3 px threshold) }
  function onDown(e) {
    if (e.button !== 0 || press) return;
    const tg = target();
    if (!tg) return;
    const handle = e.target.dataset?.handle ?? null;
    if (handle && !tg.resizable) return;
    const rect = canvas.getBoundingClientRect();
    const p0 = clientToProject(e.clientX, e.clientY, rect, tg.W, tg.H);
    if (!p0) return;
    press = {
      pid: e.pointerId, cx: e.clientX, cy: e.clientY, p0, rect, tg, handle,
      thr: SNAP_PX * tg.W / rect.width, session: null,
    };
    sel.setPointerCapture(e.pointerId);        // the press also focuses the box (native), no preventDefault
  }

  function onMove(e) {
    if (!press || e.pointerId !== press.pid) return;
    const { tg, handle } = press;
    if (!press.session) {
      if (Math.hypot(e.clientX - press.cx, e.clientY - press.cy) < DRAG_PX) return;
      const label = tg.crop ? 'Edit crop' : handle ? `Resize ${tg.kind}` : `Move ${tg.kind}`;
      const s = history.beginDrag(label);
      if (!history.dragging) { finish(false); return; }       // blocked by the guard: nothing started
      press.session = s;
    }
    const q = clientToProject(e.clientX, e.clientY, press.rect, tg.W, tg.H);
    if (!q) return;
    const dx = q.x - press.p0.x, dy = q.y - press.p0.y;
    const r = handle
      ? resizeBox({ start: tg.start, handle, dx, dy, frame: tg.frame, canvas: { width: tg.W, height: tg.H },
        inside: tg.inside, thr: press.thr, shift: e.shiftKey, free: e.altKey })
      : moveBox({ start: tg.start, dx, dy, frame: tg.frame, inside: tg.inside, thr: press.thr,
        shift: e.shiftKey, free: e.altKey });
    try { press.session.update(commandFor(tg, r)); }
    catch (err) { /* invalid intermediate state: keep the last good preview */ }
    showGuides(r.guides, tg.frame, tg.W, tg.H);
  }

  // End the gesture. Returns true if a drag session was committed or cancelled.
  function finish(commit) {
    const pr = press;
    if (!pr) return false;
    press = null;
    hideGuides();
    try { sel.releasePointerCapture(pr.pid); } catch { /* already released */ }
    if (!pr.session) return false;
    if (commit) pr.session.commit(); else pr.session.cancel();
    return true;
  }

  sel.addEventListener('pointerdown', onDown);
  sel.addEventListener('pointermove', onMove);
  sel.addEventListener('pointerup', e => { if (press && e.pointerId === press.pid) finish(true); });
  sel.addEventListener('pointercancel', e => { if (press && e.pointerId === press.pid) finish(false); });
  sel.addEventListener('lostpointercapture', e => { if (press && e.pointerId === press.pid) finish(false); });

  // Esc (called first by app.js): cancel a drag in progress.
  const cancelDrag = () => !!(press && press.session) && finish(false);

  // ---- keyboard: arrows nudge while the box has focus; Ctrl/Alt+arrow stay with the timeline ----
  sel.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = ARROWS[e.key];
    const tg = dir && target();
    if (!tg) return;
    e.preventDefault(); e.stopPropagation();                 // the global handler would step the playhead
    if (press || history.dragging) return;
    const step = e.shiftKey ? 10 : 1;
    const r = moveBox({ start: tg.start, dx: dir[0] * step, dy: dir[1] * step, frame: tg.frame,
      inside: tg.inside, thr: 0, free: true });
    if (r.x === tg.start.x && r.y === tg.start.y) return;
    try {
      history.do(commandFor(tg, r),
        { label: tg.crop ? 'Nudge crop' : 'Nudge', coalesceKey: tg.crop ? 'nudge:crop' : `nudge:${tg.id}` });
    } catch (err) { console.warn(err); }
  });

  // Any press outside the box gives the arrows back to the timeline (the timeline may preventDefault its
  // pointerdown, which would otherwise leave focus on the box).
  document.addEventListener('pointerdown', e => { if (!sel.contains(e.target)) blurSel(); }, true);

  return { el, update, setTick, place, cancelDrag };
}
