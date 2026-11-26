// App model: history + library + frame source + text cache. No DOM except the canvas factory.
import { createHistory } from '../engine/history.js';
import { createProject } from '../engine/project.js';
import { projectFromImport } from '../engine/importer.js';
import { createLibrary } from '../lib/library.js';
import { createFrameSource } from '../lib/framesource.js';
import { createGeneratedCache } from '../lib/textraster.js';

const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function createSession() {
  const history = createHistory(createProject({ width: 640, height: 360 }));  // empty initial document
  const lib = createLibrary();
  const frames = createFrameSource({});
  const generated = createGeneratedCache({ makeCanvas: mkCanvas });
  const env = { frames, generated };

  // Import = new document: replaces the project and discards history. Never consults stubs.
  async function importFile(file, { onProgress, signal } = {}) {
    const rec = await lib.inspect(file, { onProgress, signal });
    lib.add(rec);
    frames.addMedia(rec.entry.sha256, rec.blob, rec.entry.type);
    const r = projectFromImport(rec.entry, rec.durationsUs);
    history.reset(r.project);
    return { entry: rec.entry, fpsSource: r.fpsSource };
  }

  return { history, lib, frames, generated, env, importFile };
}
