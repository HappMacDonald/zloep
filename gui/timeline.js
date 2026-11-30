// Timeline DOM: scrolling track with zoom, ruler, keyed bars (top row = topmost layer), playhead.
// Built once; update() patches nodes in place. Positions are percentages of the track body, whose
// width is zoom*100% of the scroll container (zoom 1 = fit). Overlay bars drag (move/trim)
// dragging the sequence bar, empty space, or anything with Shift creates a range.
import { h, setText, setClass, setStyle } from './dom.js';
import { fitView, tickToFrac, fracToTick, timelineRows, rulerMarks } from './timeline-geom.js';
import { DRAG_THRESHOLD_PX, pxToTicks, dragPatch } from './drag-math.js';
import { clampZoom, maxZoomFor, wheelZoom, anchoredScroll } from './zoom.js';
import { msForTick } from './clock.js';
import { snapTick, frameTicks } from '../engine/time.js';
import { snapTime } from '../engine/query.js';
import { projectDuration } from '../engine/project.js';
import { blankGradient } from './blankruns.js';

const HEADROOM = 0.1;
const SNAP_PX = 6;    // range edges snap to cut points / playhead / grid within this many pixels
const BLANK_COLOR = '#0e141b';    // blank holds on the sequence bar: a near-black "hole" over the blue
const pct = f => `${+(f * 100).toFixed(4)}%`;   // number -> string drops trailing zeros, matching browser serialization
const LABELS = { move: 'Move clip', 'trim-start': 'Trim clip start', 'trim-end': 'Trim clip end' };

export function createTimeline({ history, selection, range, playback }) {
  const ruler = h('div', { class: 'tl-ruler' });
  const tracks = h('div', { class: 'tl-tracks' });
  const bandLabel = h('span');
  const band = h('div', { class: 'tl-range hidden' }, bandLabel);   // pointer-events none; above bars, below playhead
  const playhead = h('div', { class: 'tl-playhead' });
  const body = h('div', { class: 'tl-body' }, ruler, tracks, band, playhead);
  const el = h('div', { class: 'timeline hidden' }, body);   // the scroll container

  let view = { from: 0, to: 1 }, settings = null, tick = 0, order = '', rulerKey = '';
  let zoom = 1, maxZoom = 1, frozen = null;
  const rowEls = new Map();   // clip id -> {row, bar, label}
  const markEls = [];         // ruler marks, keyed by index

  function makeRow(r) {
    const label = h('span', { class: 'lbl' });
    const kids = [h('span', { class: 'k' }, r.kind), label];
    if (r.kind !== 'sequence') kids.unshift(h('span', { class: 'tl-h lft' })), kids.push(h('span', { class: 'tl-h rgt' }));
    const bar = h('div', { class: `tl-bar ${r.kind}`, dataset: { id: r.id } }, kids);
    return { row: h('div', { class: 'tl-row' }, bar), bar, label };
  }

  // Marks for the visible range +/- one viewport. The scroll position is quantized to half a
  // viewport, so the (3-viewport) window always covers what is visible and re-patching is rare.
  function patchRuler() {
    if (!settings) return;
    const cw = el.clientWidth, q = cw / 2;
    const slot = cw > 0 ? Math.floor(el.scrollLeft / q) : 0;
    const key = `${view.to}|${zoom}|${cw}|${slot}|${settings.tickRate}|${settings.dilation}`;
    if (key === rulerKey) return;
    rulerKey = key;
    let win = view;                                      // hidden (cw 0): just use the whole view
    if (cw > 0) {
      const bw = zoom * cw, span = view.to - view.from;
      const toTick = px => view.from + (px / bw) * span;
      win = { from: Math.floor(toTick(slot * q - cw)), to: Math.ceil(toTick(slot * q + 2 * cw)) };
    }
    const marks = rulerMarks(settings, view, 30, win);
    while (markEls.length < marks.length) {
      const m = h('div', { class: 'tl-mark' }, h('span'));
      markEls.push(m); ruler.append(m);
    }
    while (markEls.length > marks.length) markEls.pop().remove();
    marks.forEach((m, i) => {
      setStyle(markEls[i], 'left', pct(m.frac));
      setText(markEls[i].firstChild, m.label);
    });
  }

  function patchRows(project) {
    const rows = timelineRows(project), s = project.settings;
    const present = new Set(rows.map(r => r.id));
    for (const [id, e] of rowEls) if (!present.has(id)) { e.row.remove(); rowEls.delete(id); }
    for (const r of rows) if (!rowEls.has(r.id)) rowEls.set(r.id, makeRow(r));
    const ids = rows.map(r => r.id).join('|');
    if (ids !== order) { for (const r of rows) tracks.append(rowEls.get(r.id).row); order = ids; }  // reorder only when needed
    for (const r of rows) {
      const e = rowEls.get(r.id);
      const left = tickToFrac(view, r.start);
      setStyle(e.bar, 'left', pct(left));
      setStyle(e.bar, 'width', pct(tickToFrac(view, r.end) - left));
      setText(e.label, r.label);
      if (r.kind === 'sequence') {   // frames are immutable, so their identity is the cache key
        const seq = project.clips.find(c => c.id === r.id);
        if (e.frames !== seq.frames) { e.frames = seq.frames; e.bar.style.backgroundImage = blankGradient(seq.frames, BLANK_COLOR); }
      }
      const tip = `${r.kind}${r.label ? ' \u00b7 ' + r.label : ''}\n`
        + `${msForTick(s, r.start).toFixed(0)}\u2013${msForTick(s, r.end).toFixed(0)} ms`;
      if (e.bar.title !== tip) e.bar.title = tip;
    }
    updateSelection();
  }

  function updateSelection() {
    for (const [id, e] of rowEls) setClass(e.bar, 'selected', id === selection.id);
  }
  
  function patchRange() {
    const r = range.value;
    setClass(band, 'hidden', !r);
    if (!r || !settings) return;
    const left = tickToFrac(view, r.from);
    setStyle(band, 'left', pct(left));
    setStyle(band, 'width', pct(tickToFrac(view, r.to) - left));
    const a = msForTick(settings, r.from), b = msForTick(settings, r.to);
    setText(bandLabel, `${(b - a).toFixed(0)} ms (${a.toFixed(0)}\u2013${b.toFixed(0)})`);
  }

  function setPlayhead(t) {
    tick = t;
    const f = tickToFrac(view, t);
    setStyle(playhead, 'left', pct(f));
    if (playback.playing && zoom > 1 && mode === null) {      // keep the playhead on screen while playing
      const x = f * zoom * el.clientWidth;
      if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.1);
    }
  }

  function update(project) {
    setClass(el, 'hidden', project.clips.length === 0);
    settings = project.settings;
    view = frozen ?? fitView(project, HEADROOM);
    maxZoom = maxZoomFor(view.to, frameTicks(settings.tickRate, settings.fps));
    if (zoom > maxZoom) zoom = maxZoom;
    setStyle(body, 'width', pct(zoom));
    patchRuler();
    patchRows(project);
    patchRange();
    setPlayhead(tick);
  }

  // Back to fit-to-width (used after Import: new document).
  function resetView() {
    zoom = 1; setStyle(body, 'width', pct(zoom)); el.scrollLeft = 0; patchRuler();
  }

  // ---- zoom: Ctrl+wheel around the pointer; Shift+wheel / scrollbar pan natively ----
  function setZoom(next, clientX) {
    const nz = clampZoom(next, maxZoom);
    if (Math.abs(nz - zoom) < 1e-9) return;
    const r = body.getBoundingClientRect(), c = el.getBoundingClientRect();
    const anchorFrac = (clientX - r.left) / r.width, anchorPx = clientX - c.left;
    zoom = nz;
    setStyle(body, 'width', pct(zoom));
    el.scrollLeft = anchoredScroll({ anchorFrac, anchorPx, zoom, clientWidth: el.clientWidth });
    patchRuler();
  }
  el.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;               // plain and shift wheel stay native
    e.preventDefault();                   // otherwise Chrome zooms the page
    setZoom(wheelZoom(zoom, e.deltaY, maxZoom), e.clientX);
  }, { passive: false });
  el.addEventListener('scroll', patchRuler, { passive: true });   // cheap: keyed on half-viewport slots

  // ---- pointer ----
  // mode: null | 'seek' (ruler scrub) | 'pending' (pressed, not moved yet) | 'drag' (overlay move/trim)
  //       | 'range' (creating a range). press.kind ('overlay' | 'range') says what 'pending' becomes.
  let mode = null, press = null, session = null;

  const tickAt = e => {
    const r = body.getBoundingClientRect();
    return fracToTick(view, (e.clientX - r.left) / r.width);
  };

  function seekFromEvent(e) {
    playback.pause();
    playback.seek(tickAt(e));                                            // seek clamps to 0..duration-1
  }

  // Range edge under the pointer: snaps to cut points, the playhead and the grid within SNAP_PX
  // (Alt = free), then clamps to the project.
  function snapAt(e) {
    const p = history.present;
    const opts = e.altKey ? { thresholdTicks: 0, grid: false }
      : { thresholdTicks: Math.abs(pxToTicks(view, SNAP_PX, body.getBoundingClientRect().width)), playhead: tick };
    return Math.max(0, Math.min(Math.round(snapTime(p, tickAt(e), opts)), projectDuration(p)));
  }

  function dragTo(e) {
    const r = body.getBoundingClientRect();
    const s = history.present.settings;                                  // present == base during a drag
    const dTicks = pxToTicks(view, e.clientX - press.startX, r.width);
    const snapTo = e.altKey ? null : t => snapTick(t, s.tickRate, s.fps);
    const minDuration = e.altKey ? 1 : Math.max(1, Math.round(frameTicks(s.tickRate, s.fps)));
    const patch = dragPatch(press.mode, press.orig, dTicks, { snapTo, min: 0, max: view.to, minDuration });
    try { session.update({ type: 'patchClip', id: press.id, patch }); }
    catch (err) { /* invalid intermediate state: keep the last good preview */ }
  }

  // Press and release without moving, on the sequence bar / empty space / with Shift.
  function clickRange(e, pr) {
    playback.pause();
    if (pr.shift) { range.set(range.anchor ?? playback.tick, snapAt(e)); return; }   // extend to the click
    if (!pr.onClip) selection.clear();                                   // empty space: deselect
    seekFromEvent(e);
  }

  function endPointer(commit, e) {
    const m = mode, pr = press;
    if (m === 'drag') {
      const s = session;
      session = null; frozen = null; mode = null; press = null;          // unfreeze first so the commit refits
      commit ? s.commit() : s.cancel();
      return;
    }
    mode = null; press = null;
    if (m === 'pending' && commit && pr.kind === 'range') clickRange(e, pr);
  }

  body.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    body.setPointerCapture(e.pointerId);
    if (e.target.closest('.tl-ruler')) { mode = 'seek'; seekFromEvent(e); return; }   // ruler: scrub
    const barEl = e.target.closest('.tl-bar');
    const clip = barEl && history.present.clips.find(c => c.id === barEl.dataset.id);
    if (clip && clip.kind !== 'sequence' && !e.shiftKey) {               // overlay: select, maybe move/trim
      selection.select(clip.id);
      const t = e.target.classList;
      press = {
        kind: 'overlay', id: clip.id, startX: e.clientX, orig: { start: clip.start, duration: clip.duration },
        mode: t.contains('lft') ? 'trim-start' : t.contains('rgt') ? 'trim-end' : 'move',
      };
    } else {                                                             // sequence / empty / Shift: range
      if (clip && !e.shiftKey) selection.select(clip.id);                // the sequence is selected on press
      press = { kind: 'range', shift: e.shiftKey, onClip: !!clip, startX: e.clientX, anchor: snapAt(e) };
    }
    mode = 'pending';
  });

  body.addEventListener('pointermove', e => {
    if (mode === 'seek') { seekFromEvent(e); return; }
    if (mode === 'pending') {
      if (Math.abs(e.clientX - press.startX) < DRAG_THRESHOLD_PX) return;
      if (press.kind === 'overlay') {
        session = history.beginDrag(LABELS[press.mode]);
        frozen = view;
        mode = 'drag';
      } else {
        playback.pause();
        press.prevAnchor = range.anchor; press.prevHead = range.head;    // for Esc
        mode = 'range';
      }
    }
    if (mode === 'drag') dragTo(e);
    else if (mode === 'range') range.set(press.anchor, snapAt(e));
  });
  body.addEventListener('pointerup', e => endPointer(true, e));
  body.addEventListener('pointercancel', e => endPointer(false, e));

  // Escape: cancels a drag / range drag in progress (restoring the previous range); true if it did.
  function cancelDrag() {
    if (mode === 'drag') { endPointer(false); return true; }
    if (mode === 'range') {
      if (press.prevAnchor === null) range.clear(); else range.set(press.prevAnchor, press.prevHead);
      mode = null; press = null;
      return true;
    }
    if (mode === 'pending') { mode = null; press = null; return true; }
    return false;
  }

  range.subscribe(patchRange);
  selection.subscribe(updateSelection);

  return { el, update, setPlayhead, resetView, cancelDrag };
}
