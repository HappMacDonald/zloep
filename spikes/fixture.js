// spikes/fixture.js — builds the ball + caption + rect test project from an animated WebP.
// (Temporary: the real library/import module replaces this.)
import { sha256hex } from '../lib/util.js';
import { createFrameSource } from '../lib/framesource.js';
import { createGeneratedCache } from '../lib/textraster.js';
import { validateProject } from '../engine/project.js';

export const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export async function buildFixture(file, log = () => {}) {
  const type = file.type || 'image/webp';
  const hash = await sha256hex(file);
  const frames = createFrameSource();
  frames.addMedia(hash, file, type);
  const info = await frames.info(hash);
  const durs = []; let W = 0, H = 0;
  for (let i = 0; i < info.frameCount; i++) {
    const l = await frames.acquire(hash, i);
    if (!l) throw new Error('decode failed at frame ' + i);
    W = l.image.displayWidth; H = l.image.displayHeight; durs.push(l.image.duration); l.release();
  }
  const seq = durs.map((us, i) => ({ sourceFrame: i, durationTicks: Math.max(1, Math.round((us ?? 100000) / 1000)) }));
  const total = seq.reduce((a, f) => a + f.durationTicks, 0);
  const project = {
    version: 1, idSeq: 4,
    media: [{ sha256: hash, name: file.name, size: file.size, type, dimensions: [W, H], frameCount: info.frameCount }],
    settings: { width: W, height: H, fps: [10, 1], tickRate: 1000, crop: null, dilation: [1, 1],
                output: { loop: 0, minDelayMs: 15, keyframeInterval: 0 } },
    clips: [
      { id: 'c1', kind: 'sequence', mediaHash: hash, frames: seq, start: 0, x: 0, y: 0, alpha: 1 },
      { id: 'c2', kind: 'rect', start: Math.floor(total / 4), duration: Math.floor(total / 2), x: 10, y: 10,
        width: Math.round(W / 3), height: Math.round(H / 4), fill: '#ff0000', alpha: 0.5 },
      { id: 'c3', kind: 'text', start: 0, duration: total, x: 20, y: Math.round(H / 2),
        text: 'Hello, wörld\nsecond line', fontFamily: 'Arial', fontSize: Math.max(16, Math.round(H / 8)), fontWeight: 700,
        fill: '#ffffff', outline: { color: '#000000', width: 6 }, shadow: { color: 'rgba(0,0,0,0.6)', blur: 6, dx: 3, dy: 3 }, alpha: 1 },
    ],
  };
  const v = validateProject(project);
  if (v.errors.length) throw new Error('fixture invalid: ' + v.errors.join(' | '));
  log(`${file.name}: ${info.frameCount} frames, ${W}x${H}, ${total} ms`);
  const gen = createGeneratedCache({ makeCanvas: mkCanvas });
  return { file, type, hash, project, frames, gen, env: { frames, generated: gen }, W, H, total };
}
