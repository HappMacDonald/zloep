// Timeline DOM: ruler, one keyed bar per clip (top row = topmost layer), playhead.
// Built once; update() patches nodes in place. Positions are percentages of the visible tick range.
// 2a: click/drag anywhere seeks; clicking a bar also selects it; clicking empty track space deselects.
import { h, setText, setClass, setStyle } from './dom.js';
import { fitView, tickToFrac, fracToTick, timelineRows, rulerMarks } from './timeline-geom.js';
import { msForTick } from './clock.js';

const pct = f => `${+(f * 100).toFixed(4)}%`;   // number -> string drops trailing zeros, matching browser serialization

export function createTimeline({ getProject, selection, playback }) {
  const ruler = h('div', { class: 'tl-ruler' });
  const tracks = h('div', { class: 'tl-tracks' });
  const playhead = h('div', { class: 'tl-playhead' });
  const body = h('div', { class: 'tl-body' }, ruler, tracks, playhead);
  const el = h('div', { class: 'timeline hidden' }, body);

  let view = { from: 0, to: 1 }, tick = 0, order = '';
  const rowEls = new Map();   // clip id -> {row, bar, label}
  const markEls = [];         // ruler marks, keyed by index

  function makeRow(r) {
    const label = h('span', { class: 'l' });
    const bar = h('div', { class: `tl-bar ${r.kind}`, dataset: { id: r.id } }, h('span', { class: 'k' }, r.kind), label);
    return { row: h('div', { class: 'tl-row' }, bar), bar, label };
  }

  function patchRuler(settings) {
    const marks = rulerMarks(settings, view);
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
      const tip = `${r.kind}${r.label ? ' · ' + r.label : ''}\n`
        + `${msForTick(s, r.start).toFixed(0)}–${msForTick(s, r.end).toFixed(0)} ms`;
      if (e.bar.title !== tip) e.bar.title = tip;
    }
    updateSelection();
  }

  function updateSelection() {
    for (const [id, e] of rowEls) setClass(e.bar, 'selected', id === selection.id);
  }

  function setPlayhead(t) {
    tick = t;
    setStyle(playhead, 'left', pct(tickToFrac(view, t)));
  }

  function update(project) {
    setClass(el, 'hidden', project.clips.length === 0);
    view = fitView(project);
    patchRuler(project.settings);
    patchRows(project);
    setPlayhead(tick);
  }

  // ---- pointer: press-drag seeks (pausing playback) ----
  let dragging = false;
  function seekFromEvent(e) {
    const r = body.getBoundingClientRect();
    playback.pause();
    playback.seek(fracToTick(view, (e.clientX - r.left) / r.width));   // seek clamps to 0..duration-1
  }
  body.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const bar = e.target.closest('.tl-bar');
    if (bar) selection.select(bar.dataset.id);
    else if (!e.target.closest('.tl-ruler')) selection.clear();
    dragging = true;
    body.setPointerCapture(e.pointerId);
    seekFromEvent(e);
  });
  body.addEventListener('pointermove', e => { if (dragging) seekFromEvent(e); });
  const stop = () => { dragging = false; };
  body.addEventListener('pointerup', stop);
  body.addEventListener('pointercancel', stop);

  selection.subscribe(updateSelection);

  return { el, update, setPlayhead };
}
