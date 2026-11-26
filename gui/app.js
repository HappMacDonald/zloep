// Wiring for index.html. Skeleton is built once; update functions patch nodes in place.
import { h, setText, setClass } from './dom.js';
import { checkEnv } from '../lib/env.js';
import { createSession } from './session.js';
import { createPreview } from './preview.js';
import { createPlayback } from './playback.js';
import { createSelection } from './selection.js';
import { createTimeline } from './timeline.js';
import { msForTick } from './clock.js';
import { projectDuration } from '../engine/project.js';
import { frameTicks } from '../engine/time.js';
import { addCaption, addRect } from '../tools/clips.js';

const envInfo = checkEnv();
const session = createSession();
const { history } = session;
const selection = createSelection();
const getProject = () => history.current;   // preview/drag aware
let importing = false;

// ---- controllers ----
const canvas = h('canvas', { width: 16, height: 16 });
const preview = createPreview({
  canvas, env: session.env, getProject,
  onStatus: r => setText(renderStatus, r.error ? `render error: ${r.error}`
    : (r.missing.length || r.outOfRange.length) ? `render: missing ${r.missing.length}, outOfRange ${r.outOfRange.length}` : ''),
});
const playback = createPlayback({
  getProject,
  onTick: t => { preview.show(t); timeline.setPlayhead(t); updateTransport(); },
  onState: () => updateTransport(),
});
const timeline = createTimeline({ getProject, selection, playback });

// ---- skeleton ----
const fileInput = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' },
  onChange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); } });
const importBtn = h('button', { onClick: () => fileInput.click() }, 'Import…');
const capBtn = h('button', { onClick: () => addOverlay('caption') }, 'Add caption');
const rectBtn = h('button', { onClick: () => addOverlay('rect') }, 'Add rect');
const undoBtn = h('button', { onClick: () => undo() }, 'Undo');
const redoBtn = h('button', { onClick: () => redo() }, 'Redo');
const envText = h('span', { class: 'env' });
const status = h('span', { class: 'status' });
const renderStatus = h('span', { class: 'status dim' });
const empty = h('div', { class: 'empty' }, 'Drop an image or animation here, or click Import…');
const playBtn = h('button', { disabled: true, onClick: () => playback.toggle() }, 'Play');
const scrub = h('input', { type: 'range', min: 0, max: 0, value: 0, disabled: true,
  onInput: e => { playback.pause(); playback.seek(+e.target.value); } });
const posLabel = h('span', { class: 'pos' });
const info = h('div', { class: 'info' });

document.getElementById('app').append(
  h('div', { class: 'bar' }, fileInput, importBtn, capBtn, rectBtn, undoBtn, redoBtn, envText),
  h('div', { class: 'stage' }, canvas, empty),
  h('div', { class: 'bar' }, playBtn, scrub, posLabel),
  timeline.el,
  h('div', { class: 'bar' }, status, renderStatus),
  info,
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
  importBtn.disabled = importing || !envInfo.ok;
  capBtn.disabled = rectBtn.disabled = importing || !hasSeq;
  undoBtn.disabled = !history.canUndo; undoBtn.title = history.undoLabel ?? '';
  redoBtn.disabled = !history.canRedo; redoBtn.title = history.redoLabel ?? '';
  setClass(empty, 'hidden', hasSeq);
}

history.subscribe(() => {
  playback.clamp();
  selection.reconcile(history.present);
  updateDoc(); updateTransport();
  timeline.update(getProject());
  preview.invalidate();
});

// ---- actions ----
const say = msg => setText(status, msg);
const undo = () => { if (history.canUndo) history.undo(); };
const redo = () => { if (history.canRedo) history.redo(); };

function addOverlay(kind) {
  try {
    const p = history.present, tick = playback.tick;
    const cmd = kind === 'caption' ? addCaption(p, { tick }) : addRect(p, { tick });
    history.do(cmd, { label: kind === 'caption' ? 'Add caption' : 'Add rect' });
    say('');
  } catch (err) { say(String(err.message ?? err)); }
}

async function importFile(file) {
  if (importing || !envInfo.ok) return;
  importing = true; updateDoc();
  playback.pause();
  try {
    say('inspecting…');
    const t = performance.now();
    const { entry, fpsSource } = await session.importFile(file, {
      onProgress: (i, n) => say(`probing frame ${i}/${n}`),
    });
    playback.seek(0);
    const s = history.present.settings;
    setText(info, `${entry.name} · ${entry.type} · ${entry.dimensions.join('×')} · ${entry.frameCount} frames · `
      + `fps ${s.fps.join('/')} (${fpsSource}) · tickRate ${s.tickRate}`);
    say(`imported in ${(performance.now() - t).toFixed(0)} ms`);
  } catch (err) { console.error(err); say('import failed: ' + String(err.message ?? err)); }
  finally { importing = false; updateDoc(); }
}

// ---- keyboard ----
addEventListener('keydown', e => {
  const tag = e.target.tagName;
  const typing = (tag === 'INPUT' && e.target.type !== 'range') || tag === 'TEXTAREA' || tag === 'SELECT'
    || e.target.isContentEditable;
  if (typing) return;                        // native text editing keeps its own undo
  const key = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && key === 'y') { e.preventDefault(); redo(); }
  else if (key === ' ' && tag !== 'BUTTON') { e.preventDefault(); playback.toggle(); }
  else if (key === 'escape') selection.clear();
  else if (key === 'arrowleft' || key === 'arrowright') {
    e.preventDefault();
    const s = getProject().settings;
    const step = Math.max(1, Math.round(frameTicks(s.tickRate, s.fps)));
    playback.pause();
    playback.seek(playback.tick + (key === 'arrowleft' ? -step : step));
  }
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
updateDoc(); updateTransport(); timeline.update(getProject()); preview.invalidate();
window.zloep = { session, history, playback, preview, selection, timeline };   // console handle for debugging
