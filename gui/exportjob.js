// Export job: save-file picker first (needs the click's user gesture), then render and encode a SNAPSHOT
// of the committed project with progress and cancel, then write the file. The destination is only touched
// at the very end (createWritable swaps in on close), so a cancel or failure never damages an existing file.
import { exportWebP } from '../lib/exporter.js';
import { projectDuration } from '../engine/project.js';

// <source stem>_edit.webp: never suggests the source's own name (avoids overwriting an original).
function suggestedName(project) {
  const seq = project.clips.find(c => c.kind === 'sequence');
  const m = seq && project.media.find(x => x.sha256 === seq.mediaHash);
  const stem = (m?.name ?? 'zloep').replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'zloep';
  return `${stem}_edit.webp`;
}
// onProgress's argument shape is unverified: "(i, n)" is shown as i/n, anything else as JSON.
const progressText = (a, b) => (typeof a === 'number' && typeof b === 'number') ? `${a}/${b}` : JSON.stringify(a);
const mb = n => (n / 1048576).toFixed(1);

export function createExportJob({ getProject, env, say, onStart = () => {}, onState = () => {} }) {
  let ctrl = null;

  async function start() {
    if (ctrl) return;
    const project = getProject();                       // snapshot at click time
    if (projectDuration(project) === 0) return;
    if (!window.showSaveFilePicker) { say('export needs the File System Access API (Chrome)'); return; }
    const mine = ctrl = new AbortController();
    onState();
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: suggestedName(project),
        types: [{ description: 'Animated WebP', accept: { 'image/webp': ['.webp'] } }],
      });
      onStart();
      say('rendering…');
      const out = await exportWebP(project, env, {
        signal: mine.signal,
        minDelayMs: project.settings.output.minDelayMs,
        onProgress: (...a) => say(`exporting ${progressText(...a)}`),
      });
      say(`writing ${mb(out.bytes.length)} MB…`);
      const w = await handle.createWritable();
      try { await w.write(out.bytes); await w.close(); }
      catch (e) { await w.abort().catch(() => {}); throw e; }
      const st = out.stats;
      say(`exported ${handle.name} · ${st.emitted} frames · ${mb(st.bytes)} MB · ${(st.ms / 1000).toFixed(1)} s`);
    } catch (err) {
      if (mine.signal.aborted || err?.name === 'AbortError') say('export cancelled');   // cancel or picker dismissed
      else { console.error(err); say('export failed: ' + String(err?.message ?? err)); }
    } finally { ctrl = null; onState(); }
  }

  return { start, cancel() { ctrl?.abort(); }, get running() { return ctrl !== null; } };
}
