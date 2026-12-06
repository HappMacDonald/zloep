// Wiring for index.html. Skeleton is built once; update functions patch nodes in place.
import { h, setText, setClass } from './dom.js';
import { checkEnv } from '../lib/env.js';
import { createSession } from './session.js';
import { createPreview } from './preview.js';
import { createPlayback } from './playback.js';
import { createSelection, createRange } from './selection.js';
import { createTimeline } from './timeline.js';
import { createPanel } from './panel.js';
import { createStageLayer } from './stagelayer.js';
import { createConfirm } from './dialog.js';
import { createGuard, gate } from './guard.js';
import { msForTick, stepTick, stepBoundary, sequenceBoundaries } from './clock.js';
import { hasNativeUndo } from './typing.js';
import { createCropMode } from './cropmode.js';
import { projectDuration, clipDuration, clipEnd } from '../engine/project.js';
import { frameTicks } from '../engine/time.js';
import { addCaption, addRect, addImage, deleteClip, moveLayer, splitAt } from '../tools/clips.js';
import { splitFrame, clearSpans, absorbSpans, removeSpans, timeMap } from '../tools/sequence.js';
import { createExportJob } from './exportjob.js';

const envInfo = checkEnv();
const session = createSession();
const rawHistory = session.history;
const rawSelection = createSelection();
const range = createRange();
let importing = false;

// ---- unapplied-edit guard: components get GATED history/selection; only the panel holds the raw
// history (its Apply must not trigger its own guard). Blanket rule: while the panel draft is dirty,
// any data-changing action or selection change asks first (Discard & continue / Keep editing).
const cropMode = createCropMode();
const panel = createPanel({ history: rawHistory, selection: rawSelection, cropMode });
const confirmDlg = createConfirm({
  title: 'Unapplied edits',
  body: 'The property panel has edits that were not applied. Discard them and continue?',
  yes: 'Discard & continue', no: 'Keep editing',
});
const guard = createGuard({
  isDirty: panel.isDirty, confirm: confirmDlg.ask, discard: panel.discard,
  onError: err => say(String(err.message ?? err)),
});
const NO_DRAG = { update() {}, commit() { return false; }, cancel() {} };   // blocked drag: inert session
const blockedNone = { blocked: () => undefined };
const history = gate(rawHistory, guard, {
  do: blockedNone, undo: blockedNone, redo: blockedNone, reset: blockedNone,
  beginDrag: { blocked: () => NO_DRAG, resume: false },
});
const selection = gate(rawSelection, guard, {
  select: { needs: id => id !== rawSelection.id, blocked: () => undefined },
  clear: { needs: () => rawSelection.id !== null, blocked: () => undefined },
});
panel.attach({ guard, history });
const getProject = () => history.current;   // preview/drag aware

// ---- controllers ----
const canvas = h('canvas', { width: 16, height: 16 });
const preview = createPreview({
  canvas, env: session.env, getProject,
  onStatus: r => setText(renderStatus, r.error ? `render error: ${r.error}`
    : (r.missing.length || r.outOfRange.length) ? `render: missing ${r.missing.length}, outOfRange ${r.outOfRange.length}` : ''),
});
const playback = createPlayback({
  getProject,
  onTick: t => { preview.show(t); timeline.setPlayhead(t); stage.setTick(t); updateTransport(); },
  onState: () => updateTransport(),
});
const timeline = createTimeline({ history, selection, range, playback });
const stage = createStageLayer({
  canvas, history, getProject, getSelectedId: () => selection.id, cropMode,
  measureText: clip => session.env.generated.measureText(clip),
});
rawHistory.subscribe(() => range.clamp(projectDuration(rawHistory.present)));   // present, not current: a cancelled drag preview must not shrink it
const exportJob = createExportJob({
  getProject: () => history.present, env: session.env, say: msg => say(msg),
  onProgress: t => setText(exportStatus, t),
  onStart: () => playback.pause(), onState: () => updateDoc(),
});

// ---- skeleton ----
const fileInput = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' },
  onChange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); } });
const imgInput = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' },
  onChange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) addImageFile(f); } });
const importBtn = h('button', { title: 'Import (Ctrl+O)', onClick: () => guard.run(() => fileInput.click()) }, 'Import\u2026');
const capBtn = h('button', { title: 'Add caption (Ctrl+Shift+C)', onClick: () => addOverlay('caption') }, 'Add caption');
const rectBtn = h('button', { title: 'Add rect (Ctrl+Shift+R)', onClick: () => addOverlay('rect') }, 'Add rect');
const imgBtn = h('button', { title: 'Add image', onClick: () => guard.run(() => imgInput.click()) }, 'Add image\u2026');
const undoBtn = h('button', { onClick: () => undo() }, 'Undo');
const redoBtn = h('button', { onClick: () => redo() }, 'Redo');
const exportBtn = h('button', {
  title: exportJob.canPick ? 'Export, always asks where (Ctrl+Shift+E)'
    : 'Render the animation; then this same button downloads it (Ctrl+E)',
  disabled: true,
  onClick: () => (exportJob.prepared ? exportJob.save() : exportJob.start()),
}, exportJob.canPick ? 'Export\u2026' : 'Prepare export');
const exportAgainBtn = h('button', { disabled: true, onClick: () => exportJob.start({ again: true }) }, 'Export again');
setClass(exportAgainBtn, 'hidden', !exportJob.canPick);
const cancelBtn = h('button', { class: 'hidden', onClick: () => exportJob.cancel() }, 'Cancel export');
const splitBtn = h('button', { onClick: () => splitSelected() }, 'Split');
const delBtn = h('button', { title: 'Delete the selected overlay', onClick: () => deleteSelected() }, 'Delete');
const raiseBtn = h('button', { onClick: () => moveSelected('raise') }, 'Raise');
const lowerBtn = h('button', { onClick: () => moveSelected('lower') }, 'Lower');
const clearBtn = h('button', { title: 'Replace the range with blank holds (same length)', onClick: () => rangeVerb('clear') }, 'Clear');
const absorbPrevBtn = h('button', { title: 'Delete the range frames; the previous hold grows (same length)', onClick: () => rangeVerb('absorb-prev') }, 'Absorb \u25C0');
const absorbNextBtn = h('button', { title: 'Delete the range frames; the next hold grows (same length)', onClick: () => rangeVerb('absorb-next') }, 'Absorb \u25B6');
const removeBtn = h('button', { title: 'Delete the range and close up (shorter). Delete key when a range exists', onClick: () => rangeVerb('remove') }, 'Remove');
const allLayers = h('input', { type: 'checkbox', checked: true, onChange: () => { allLayers.blur(); updateRangeBar(); } });
const envText = h('span', { class: 'env' });
const status = h('span', { class: 'status' });
const renderStatus = h('span', { class: 'status dim' });
const exportStatus = h('span', { class: 'status dim' });
const empty = h('div', { class: 'empty' }, 'Drop an image or animation here, or click Import\u2026');
const playBtn = h('button', { disabled: true, onClick: () => playback.toggle() }, 'Play');
const scrub = h('input', { type: 'range', min: 0, max: 0, value: 0, disabled: true,
  onInput: e => { playback.pause(); playback.seek(+e.target.value); } });
const posLabel = h('span', { class: 'pos' });
const info = h('div', { class: 'info' });
const cropCheck = h('input', { type: 'checkbox', checked: true, onChange: () => { updateCrop(); cropCheck.blur(); } });

document.getElementById('app').append(
  h('div', { class: 'bar' }, fileInput, imgInput, importBtn, capBtn, rectBtn, imgBtn, undoBtn, redoBtn, exportBtn, exportAgainBtn, cancelBtn, envText),
  h('div', { class: 'stage' }, canvas, stage.el, empty),
  h('div', { class: 'bar' }, playBtn, scrub, posLabel, h('label', {}, cropCheck, ' Preview crop')),
  timeline.el,
  h('div', { class: 'bar' }, h('span', { class: 'status dim' }, 'Range:'), clearBtn, absorbPrevBtn, absorbNextBtn, removeBtn,
    h('label', { title: 'On: act on every layer. Off: act only on the selected clip' }, allLayers, ' All layers')),
  h('div', { class: 'bar' }, splitBtn, delBtn, raiseBtn, lowerBtn),
  panel.el,
  h('div', { class: 'bar' }, status, renderStatus, exportStatus),
  info,
  confirmDlg.el,
);

// ---- patchers ----
function updateTransport() {
  const p = getProject(), dur = projectDuration(p), tk = playback.tick;
  scrub.max = String(Math.max(0, dur - 1));
  scrub.value = String(tk);
  scrub.disabled = dur === 0;
  playBtn.disabled = dur === 0;
  setText(playBtn, playback.playing ? 'Pause' : 'Play');
  setText(posLabel, dur === 0 ? 'empty'
    : `tick ${tk} / ${dur}  (${msForTick(p.settings, tk).toFixed(0)} / ${msForTick(p.settings, dur).toFixed(0)} ms)`);
}

function updateDoc() {
  const hasSeq = getProject().clips.some(c => c.kind === 'sequence');
  const running = exportJob.running;
  importBtn.disabled = importing || running || !envInfo.ok;
  capBtn.disabled = rectBtn.disabled = imgBtn.disabled = importing || !hasSeq;
  exportBtn.disabled = running || importing || !envInfo.ok || projectDuration(history.present) === 0;
  exportAgainBtn.disabled = exportBtn.disabled || exportJob.target === null;
  exportAgainBtn.title = exportJob.target ? `Overwrite ${exportJob.target} (Ctrl+E)` : '';
  setClass(cancelBtn, 'hidden', !running);
  if (!exportJob.canPick) {
    const ready = exportJob.prepared;
    setText(exportBtn, ready ? 'Save export' : 'Prepare export');
    exportBtn.title = ready
      ? `Download ${ready.name} (${(ready.size / 1048576).toFixed(1)} MB) (Ctrl+E)`
      : 'Render the animation; then this same button downloads it (Ctrl+E)';
  }
  undoBtn.disabled = !history.canUndo; undoBtn.title = history.undoLabel ?? '';
  redoBtn.disabled = !history.canRedo; redoBtn.title = history.redoLabel ?? '';
  setClass(empty, 'hidden', hasSeq);
}

// Edit buttons follow the selection and the layer position of the selected clip.
function updateEdit() {
  const p = getProject();
  const i = selection.id === null ? -1 : p.clips.findIndex(c => c.id === selection.id);
  const clip = i >= 0 ? p.clips[i] : null;
  const overlay = !!clip && clip.kind !== 'sequence';
  splitBtn.disabled = !clip;
  delBtn.disabled = !overlay;
  raiseBtn.disabled = !overlay || i === p.clips.length - 1;
  lowerBtn.disabled = !overlay || i === 0 || p.clips[i - 1].kind === 'sequence';
}

history.subscribe(() => {
  playback.clamp();
  selection.reconcile(history.present);
  updateDoc(); updateEdit(); updateRangeBar(); updateTransport(); updateCrop();
  timeline.update(getProject());
  preview.invalidate();
  stage.update();
});
selection.subscribe(updateEdit);
selection.subscribe(() => stage.update());
selection.subscribe(updateRangeBar);
range.subscribe(updateRangeBar);
cropMode.subscribe(() => { updateCrop(); stage.update(); });
// Crop mode lives only while the settings view is showing (nothing selected, project not empty).
rawSelection.subscribe(() => { if (rawSelection.id !== null) cropMode.set(false); });
rawHistory.subscribe(() => { if (!rawHistory.present.clips.length) cropMode.set(false); });

// Show the cropped result by clipping the canvas, in percentages of its own box (independent of CSS
// scaling, HiDPI and page zoom). Settings crop null = no clip.
let lastClip = '';
function updateCrop() {
  const s = getProject().settings, c = s.crop;
  const pc = f => `${+(Math.max(0, f) * 100).toFixed(4)}%`;
  const clip = (c && cropCheck.checked && !cropMode.active)
    ? `inset(${pc(c.y / s.height)} ${pc((s.width - c.x - c.width) / s.width)} ${pc((s.height - c.y - c.height) / s.height)} ${pc(c.x / s.width)})`
    : '';
  if (clip !== lastClip) { lastClip = clip; canvas.style.clipPath = clip; }
}

// ---- actions ----
const say = msg => setText(status, msg);
const undo = () => { if (history.canUndo) history.undo(); };
const redo = () => { if (history.canRedo) history.redo(); };

// Run an "add" command, then select the clip it created (found by diffing ids, so it doesn't depend
// on the command's result shape). One guard check covers both steps.
function doAdd(label, cmd) {
  guard.run(() => {
    const known = new Set(history.present.clips.map(c => c.id));
    history.do(cmd, { label });
    const fresh = history.present.clips.filter(c => !known.has(c.id));
    if (fresh.length === 1) selection.select(fresh[0].id);
  });
}

// Where a new overlay goes: the range if there is one, else the selected clip's span, else the
// whole sequence clip. Used as-is (no snapping, no clamping), like every other tool span.
function newSpan() {
  const r = range.value;
  if (r) return { tick: r.from, duration: r.to - r.from };
  const c = selectedClip() ?? history.present.clips.find(k => k.kind === 'sequence');
  return c ? { tick: c.start, duration: clipDuration(c) } : { tick: 0 };
}

function addOverlay(kind) {
  try {
    const p = history.present, span = newSpan();
    const cmd = kind === 'caption' ? addCaption(p, span) : addRect(p, span);
    doAdd(kind === 'caption' ? 'Add caption' : 'Add rect', cmd);
    say('');
  } catch (err) { say(String(err.message ?? err)); }
}

// Still file -> library -> image overlay at the playhead (centred, default duration). Stills only.
// Unverified assumptions: rec.duplicate means "already in the library (and the frame source)", and the
// addMedia command is filtered out when the manifest already lists the hash (defensive either way).
async function addImageFile(file) {
  if (importing || !envInfo.ok) return;
  importing = true; updateDoc();
  try {
    say('inspecting\u2026');
    const rec = await session.lib.inspect(file, {});
    const { entry } = rec;
    if (entry.frameCount !== 1) {
      throw new Error(`Add image takes stills only (${entry.frameCount} frames); use Import for animations`);
    }
    if (!rec.duplicate) {
      session.lib.add(rec);
      session.frames.addMedia(entry.sha256, rec.blob, entry.type);
    }
    const p = history.present;
    let cmd = addImage(p, { entry, ...newSpan() });
    if (p.media.some(m => m.sha256 === entry.sha256)) {
      cmd = { ...cmd, commands: cmd.commands.filter(c => c.type !== 'addMedia') };
    }
    doAdd('Add image', cmd);
    say(guard.pending ? '' : `added ${entry.name} (${entry.dimensions.join('×')})`);
  } catch (err) { console.error(err); say('add image failed: ' + String(err.message ?? err)); }
  finally { importing = false; updateDoc(); }
}

// Run a tool against the committed project as one undo step; errors go to the status line.
function doTool(label, build) {
  try { history.do(build(history.present), { label }); say(''); }
  catch (err) { say(String(err.message ?? err)); }
}
const selectedClip = () => history.present.clips.find(c => c.id === selection.id) ?? null;

function splitSelected() {
  const c = selectedClip(); if (!c) return;
  const tick = playback.tick;
  doTool('Split', p => c.kind === 'sequence' ? splitFrame(p, { tick }) : splitAt(p, { tick, id: c.id }));
}
function deleteSelected() {
  const c = selectedClip();
  if (c && c.kind !== 'sequence') doTool('Delete clip', p => deleteClip(p, { id: c.id }));
}
function moveSelected(dir) {
  const c = selectedClip();
  if (c) doTool(dir === 'raise' ? 'Raise layer' : 'Lower layer', p => moveLayer(p, { id: c.id, dir }));
}

// The span the range verbs act on: the explicit range, else the selected clip's own extent.
function effectiveSpan() {
  const r = range.value;
  if (r) return { from: r.from, to: r.to };
  const c = selectedClip();
  return c ? { from: c.start, to: clipEnd(c) } : null;
}

// Range action row: verbs need a span; Absorb also needs the sequence to be a target.
function updateRangeBar() {
  const span = effectiveSpan(), sel = selectedClip();
  const anyTarget = allLayers.checked || !!sel;
  const seqTarget = allLayers.checked || sel?.kind === 'sequence';
  clearBtn.disabled = removeBtn.disabled = !(span && anyTarget);
  absorbPrevBtn.disabled = absorbNextBtn.disabled = !(span && seqTarget);
}

const RANGE_LABELS = { clear: 'Clear range', remove: 'Remove range',
  'absorb-prev': 'Absorb range into previous', 'absorb-next': 'Absorb range into next' };

// One undo step. All layers: follow:true (legacy behaviour). Otherwise only the selected clip is a target.
// Remove clears the explicit range and ripples the playhead through the same time map.
function rangeVerb(verb) {
  guard.run(() => {
    const span = effectiveSpan(); if (!span) return;
    const spans = [[span.from, span.to]];
    const sel = selectedClip();
    const scope = allLayers.checked ? { follow: true } : { targets: sel ? [sel.id] : [] };
    const playTick = playback.tick;                        // read before the edit: clamp() may move it
    try {
      const p = history.present;
      const cmd = verb === 'clear' ? clearSpans(p, { spans, ...scope })
        : verb === 'remove' ? removeSpans(p, { spans, ...scope })
        : absorbSpans(p, { spans, into: verb === 'absorb-prev' ? 'previous' : 'next' });
      history.do(cmd, { label: RANGE_LABELS[verb] });
      say('');
      if (verb === 'remove') { range.clear(); playback.seek(timeMap(spans)(playTick)); }
    } catch (err) { say(String(err.message ?? err)); }
  });
}

// Delete/Backspace: with a range (and a target) it removes the range, otherwise the selected overlay.
function deleteKey() {
  if (range.value && !removeBtn.disabled) rangeVerb('remove'); else deleteSelected();
}

// Import replaces the document, so it goes through the guard.
const importFile = file => guard.run(() => doImport(file));
async function doImport(file) {
  if (importing || !envInfo.ok) return;
  if (exportJob.running) { say('export in progress; import is disabled until it finishes'); return; }
  importing = true; updateDoc();
  playback.pause();
  try {
    say('inspecting\u2026');
    const t = performance.now();
    const { entry, fpsSource } = await session.importFile(file, {
      onProgress: (i, n) => say(`probing frame ${i}/${n}`),
    });
    exportJob.forget();    // new document: the next export suggests a fresh name
    playback.seek(0);
    timeline.resetView();
    range.clear();
    cropMode.set(false);
    const s = history.present.settings;
    setText(info, `${entry.name} · ${entry.type} · ${entry.dimensions.join('×')} · ${entry.frameCount} frames · `
      + `fps ${s.fps.join('/')} (${fpsSource}) · tickRate ${s.tickRate}`);
    say(`imported in ${(performance.now() - t).toFixed(0)} ms`);
  } catch (err) { console.error(err); say('import failed: ' + String(err.message ?? err)); }
  finally { importing = false; updateDoc(); }
}

// Arrow keys. Step: grid | Ctrl = sequence boundary | Alt = one tick. Shift extends the range
// (from its head if one exists, else from the playhead) instead of just moving the playhead.
function arrowStep(dir, e) {
  const p = getProject(), s = p.settings, dur = projectDuration(p);
  playback.pause();
  const from = e.shiftKey && range.head !== null ? range.head : playback.tick;
  let next;
  if (e.altKey) next = from + dir;
  else if (e.ctrlKey || e.metaKey) next = stepBoundary(sequenceBoundaries(p), from, dir);
  else next = stepTick(from, frameTicks(s.tickRate, s.fps), dir);
  if (next === null) return;
  next = Math.max(0, Math.min(next, dur));
  if (e.shiftKey) range.set(range.anchor ?? playback.tick, next);
  playback.seek(next);                                   // seek clamps to 0..duration-1
}

// ---- keyboard ----
// Ctrl chords map to toolbar buttons and just click them, so the enable rules, the guard and the
// handlers are the same as for the mouse. They run before the "typing" check, so the browser's own
// Ctrl+O etc. never fires while the JSON panel has focus. A disabled button swallows the key too.
function chord(e, key) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (key === 'o' && !e.shiftKey) return importBtn;
  if (key === 'e') return e.shiftKey ? exportBtn : (exportAgainBtn.disabled ? exportBtn : exportAgainBtn);
  if (key === 'c' && e.shiftKey) return capBtn;
  if (key === 'r' && e.shiftKey) return rectBtn;
  // if (key === 'i' && e.shiftKey) return imgBtn;
  return null;
}

addEventListener('keydown', e => {
  if (!e.key) return;                                   // synthetic keydown (datalist/autofill picks) has no key
  if (document.querySelector('dialog[open]')) return;   // the dialog owns the keyboard
  const key = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  const btn = chord(e, key);
  if (btn) { e.preventDefault(); if (!btn.disabled) btn.click(); return; }
  const tag = e.target.tagName;
  const typing = (tag === 'INPUT' && e.target.type !== 'range') || (tag === 'TEXTAREA' && !e.target.readOnly) || tag === 'SELECT'
    || e.target.isContentEditable;
  // Native text editing keeps its own undo; controls without one (checkbox, swatch, select) pass the app's.
  const appUndo = mod && (key === 'z' || key === 'y') && !hasNativeUndo(e.target);
  if (typing && !appUndo) return;
  if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && key === 'y') { e.preventDefault(); redo(); }
  else if (key === ' ' && tag !== 'BUTTON') { e.preventDefault(); playback.toggle(); }
  else if (!mod && key === 's') { e.preventDefault(); splitSelected(); }
  else if (key === 'delete' || key === 'backspace') { e.preventDefault(); deleteKey(); }
  else if (key === 'escape') { if (!stage.cancelDrag() && !cropMode.set(false) && !timeline.cancelDrag() && !range.clear()) selection.clear(); }
  else if (key === 'arrowleft' || key === 'arrowright') {
    e.preventDefault();
    arrowStep(key === 'arrowleft' ? -1 : 1, e);
  }
  else if (key === 'home' || key === 'end') {
    e.preventDefault();
    playback.pause();
    const dur = projectDuration(getProject());
    if (e.shiftKey) range.set(range.anchor ?? playback.tick, key === 'home' ? 0 : dur);   // before the seek
    playback.seek(key === 'home' ? 0 : dur - 1);
  }
});

// Closing or reloading the tab destroys the document and nothing is saved yet: let Chrome ask first.
// Only when there is something to lose (undoable edits or an unapplied panel draft), so reloading right
// after an import, which is the dev loop, stays prompt-free.
addEventListener('beforeunload', e => {
  if (rawHistory.canUndo || panel.isDirty()) { e.preventDefault(); e.returnValue = ''; }
});

// ---- drop anywhere ----
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', e => { if (e.relatedTarget === null) document.body.classList.remove('dragging'); });
addEventListener('drop', e => {
  e.preventDefault(); document.body.classList.remove('dragging');
  const f = e.dataTransfer.files[0]; if (f) importFile(f);
});

// ---- startup ----
setText(envText, envInfo.ok ? 'env ok' + (envInfo.warnings.length ? ` (${envInfo.warnings.join('; ')})` : '')
  : 'ENV PROBLEMS: ' + envInfo.problems.join('; '));
setClass(envText, 'bad', !envInfo.ok);
updateDoc(); updateEdit(); updateTransport(); updateCrop(); timeline.update(getProject()); preview.invalidate(); stage.update();
// console handle (raw, ungated history/selection for debugging)
window.zloep = { session, history: rawHistory, playback, preview, selection: rawSelection, timeline, panel, guard, exportJob, range };
