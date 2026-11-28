// Export job: save-file picker first (needs the click's user gesture), then render and encode a SNAPSHOT
// of the committed project (an immutable object captured at click time; history is never consulted again)
// with progress and cancel, then write the file. The destination is only touched at the very end
// (createWritable swaps in on close), so a cancel or failure never damages an existing file.
// The chosen file handle is remembered until forget() (a new document), so the next export's picker
// opens in the same folder with the same name.
import { exportWebP } from '../lib/exporter.js';
import { projectDuration } from '../engine/project.js';

// <source stem>_edit.webp: never suggests the source's own name (avoids overwriting an original).
function suggestedName(project) {
  const seq = project.clips.find(c => c.kind === 'sequence');
  const m = seq && project.media.find(x => x.sha256 === seq.mediaHash);
  const stem = (m?.name ?? 'zloep').replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'zloep';
  return `${stem}_edit.webp`;
}
// onProgress receives {done, total, emitted}.
function progressText(p) {
  if (p && typeof p.total === 'number') {
    const pct = p.total ? Math.floor((100 * p.done) / p.total) : 0;
    return `exporting ${pct}% · ${p.done}/${p.total} frames · ${p.emitted} emitted`;
  }
  return `exporting ${JSON.stringify(p)}`;
}
const mb = n => (n / 1048576).toFixed(1);

export function createExportJob({ getProject, env, say, onProgress = () => {}, onStart = () => {}, onState = () => {} }) {
  let ctrl = null, last = null;

// again: overwrite the remembered file without a picker (permission and existence are probed first,
  // so a stale handle fails now rather than after the long encode).
  async function start({ again = false } = {}) {
    if (ctrl) return;
    if (again && !last) return;
    const project = getProject();                       // snapshot at click time
    if (projectDuration(project) === 0) return;
    if (!again && !window.showSaveFilePicker) { say('export needs the File System Access API (Chrome)'); return; }
    const mine = ctrl = new AbortController();
    onState();
    try {
      let handle;
      if (again) {
        handle = last;
        const perm = { mode: 'readwrite' };
        if ((await handle.queryPermission(perm)) !== 'granted' && (await handle.requestPermission(perm)) !== 'granted') {
          throw new Error(`write permission for ${handle.name} was not granted`);
        }
        const probe = await handle.createWritable();
        await probe.abort();
      } else {
        const pick = {
          suggestedName: last?.name ?? suggestedName(project),
          types: [{ description: 'Animated WebP', accept: { 'image/webp': ['.webp'] } }],
        };
        if (last) pick.startIn = last;
        handle = await window.showSaveFilePicker(pick);
        last = handle;
      }
      onStart();
      say('exporting…');
      const out = await exportWebP(project, env, {
        signal: mine.signal,
        minDelayMs: project.settings.output.minDelayMs,
        onProgress: p => onProgress(progressText(p)),
      });
      onProgress('');
      say(`writing ${mb(out.bytes.length)} MB…`);
      const w = await handle.createWritable();
      try { await w.write(out.bytes); await w.close(); }
      catch (e) { await w.abort().catch(() => {}); throw e; }
      const st = out.stats;
      say(`exported ${handle.name} · ${st.emitted} frames · ${mb(st.bytes)} MB · ${(st.ms / 1000).toFixed(1)} s`);
    } catch (err) {
      if (mine.signal.aborted || err?.name === 'AbortError') say('export cancelled');   // cancel or picker dismissed
      else { console.error(err); say('export failed: ' + String(err?.message ?? err)); }
    } finally { ctrl = null; onProgress(''); onState(); }
  }

  return {
    start,
    cancel() { ctrl?.abort(); },
    forget() { last = null; },                  // the document was replaced: drop the remembered file
    get target() { return last?.name ?? null; },
    get running() { return ctrl !== null; },
  };
}
