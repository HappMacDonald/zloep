// Overlay layer over the preview canvas: the selected overlay's box, with translate-by-drag, rect resize
// handles, arrow nudge and snap guides. Positioned by JS to match the canvas's box (the canvas is flex-centred
// and CSS-scaled); everything inside it is percent of the project size. Never clipped (overhang is allowed).
// The box is dashed ("ghost", not interactive, not focusable) while the clip is not visible at the playhead.
// `history` is the GATED history: a press while the JSON panel is dirty asks the guard and starts nothing.
import { h, setClass, setStyle } from './dom.js';
import {
  overlayBounds, boxPercent, visibleAt, frameOf, clientToProject, moveBox, resizeBox,
} from './stage-math.js';

const SNAP_PX = 6;      // snap reach, screen px
const DRAG_PX = 3;      // movement before a press becomes a drag
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function createStageLayer({ canvas, history, getProject, getSelectedId, measureText }) {
  const guideV = [0, 1, 2].map(() => h('div', { class: 'stage-guide v off' }));
  const guideH = [0, 1, 2].map(() => h('div', { class: 'stage-guide h off' }));
  const handleEls = HANDLES.map(k => h('div', { class: `stage-h ${k}`, dataset: { handle: k } }));
  const sel = h('div', { class: 'stage-sel off', tabIndex: -1 }, ...handleEls);
  const el = h('div', { class: 'stage-layer' }, ...guideV, ...guideH, sel);
  let tick = 0;
  let cur = null;          // the selected overlay clip currently outlined, or null
  let shownId = null;
  let press = null;        // pointer gesture in progress (see onDown)

  const blurSel = () => { if (document.activeElement === sel) sel.blur(); };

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

  // After any project or selection change (also fires on every drag preview).
  function update() {
    const p = getProject();
    const id = getSelectedId();
    const clip = id === null ? null : p.clips.find(c => c.id === id);
    cur = clip && clip.kind !== 'sequence' ? clip : null;
    const curId = cur ? cur.id : null;
    if (curId !== shownId) { shownId = curId; blurSel(); }     // arrows must not follow a selection change
    const b = cur && overlayBounds(p, cur, measureText);
    setClass(sel, 'off', !b);
    if (!b) { if (sel.tabIndex !== -1) sel.tabIndex = -1; return; }
    const pc = boxPercent(b, p.settings.width, p.settings.height);
    setStyle(sel, 'left', `${pc.left}%`);
    setStyle(sel, 'top', `${pc.top}%`);
    setStyle(sel, 'width', `${pc.width}%`);
    setStyle(sel, 'height', `${pc.height}%`);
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

  // ---- drag (move, or resize when a handle was pressed) ----
  // press = { pid, cx, cy (client at press), p0 (project px at press), start (box at press), rect, W, H,
  //           frame, thr (snap reach in project px), id, kind, handle (null = move),
  //           session (null until the 3 px threshold) }
  function onDown(e) {
    if (e.button !== 0 || press || !cur) return;
    const handle = e.target.dataset?.handle ?? null;
    if (handle && cur.kind !== 'rect') return;
    const p = getProject();
    const start = overlayBounds(p, cur, measureText);
    const rect = canvas.getBoundingClientRect();
    const { width: W, height: H } = p.settings;
    const p0 = clientToProject(e.clientX, e.clientY, rect, W, H);
    if (!start || !p0) return;
    press = {
      pid: e.pointerId, cx: e.clientX, cy: e.clientY, p0, start, rect, W, H,
      frame: frameOf(p.settings), thr: SNAP_PX * W / rect.width, id: cur.id, kind: cur.kind, handle, session: null,
    };
    sel.setPointerCapture(e.pointerId);        // the press also focuses the box (native), no preventDefault
  }

  function onMove(e) {
    if (!press || e.pointerId !== press.pid) return;
    if (!press.session) {
      if (Math.hypot(e.clientX - press.cx, e.clientY - press.cy) < DRAG_PX) return;
      const s = history.beginDrag(press.handle ? `Resize ${press.kind}` : `Move ${press.kind}`);
      if (!history.dragging) { finish(false); return; }       // blocked by the guard: nothing started
      press.session = s;
    }
    const q = clientToProject(e.clientX, e.clientY, press.rect, press.W, press.H);
    if (!q) return;
    const dx = q.x - press.p0.x, dy = q.y - press.p0.y;
    let patch, guides;
    if (press.handle) {
      const r = resizeBox({
        start: press.start, handle: press.handle, dx, dy, frame: press.frame,
        canvas: { width: press.W, height: press.H }, thr: press.thr, shift: e.shiftKey, free: e.altKey,
      });
      patch = { x: r.x, y: r.y, width: r.width, height: r.height }; guides = r.guides;
    } else {
      const r = moveBox({
        start: press.start, dx, dy, frame: press.frame, thr: press.thr, shift: e.shiftKey, free: e.altKey,
      });
      patch = { x: r.x, y: r.y }; guides = r.guides;
    }
    try { press.session.update({ type: 'patchClip', id: press.id, patch }); }
    catch (err) { /* invalid intermediate state: keep the last good preview */ }
    showGuides(guides, press.frame, press.W, press.H);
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
    if (!dir || !cur) return;
    e.preventDefault(); e.stopPropagation();                 // the global handler would step the playhead
    if (press || history.dragging) return;
    const p = getProject();
    const b = overlayBounds(p, cur, measureText);
    if (!b) return;
    const step = e.shiftKey ? 10 : 1;
    const r = moveBox({ start: b, dx: dir[0] * step, dy: dir[1] * step, frame: frameOf(p.settings), thr: 0, free: true });
    if (r.x === b.x && r.y === b.y) return;
    try {
      history.do({ type: 'patchClip', id: cur.id, patch: { x: r.x, y: r.y } },
        { label: 'Nudge', coalesceKey: `nudge:${cur.id}` });
    } catch (err) { console.warn(err); }
  });

  // Any press outside the box gives the arrows back to the timeline (the timeline may preventDefault its
  // pointerdown, which would otherwise leave focus on the box).
  document.addEventListener('pointerdown', e => { if (!sel.contains(e.target)) blurSel(); }, true);

  return { el, update, setTick, place, cancelDrag };
}
