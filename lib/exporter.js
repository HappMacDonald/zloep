// lib/exporter.js — browser only. planOutput -> renderFrame -> diff/merge (exportcore) -> toBlob -> mux.
import { planOutput } from '../engine/changepoints.js';
import { renderFrame } from '../engine/render.js';
import { muxAnimWebP } from './webp.js';
import { buildOutputFrames } from './exportcore.js';
import { canvasProbe } from './env.js';

const domCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// True if the RIFF/WebP file contains a chunk with this fourcc (VP8L = lossless).
function hasChunk(u8, fourcc) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = 12;
  while (p + 8 <= u8.length) {
    if (String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]) === fourcc) return true;
    const size = dv.getUint32(p + 4, true);
    p += 8 + size + (size & 1);
  }
  return false;
}

/**
 * opts: {concurrency=4, signal, onProgress, strict=true (throw on missing media/out-of-range),
 *        readback='cpu'|'gpu' (render-surface mode; 'cpu' = willReadFrequently), minDelayMs, probe}
 * -> {bytes, plan, crop, stats}
 */
export async function exportWebP(project, env, {
  concurrency = 4, signal, onProgress, strict = true, readback = 'cpu',
  minDelayMs, probe = canvasProbe, makeCanvas = domCanvas,
} = {}) {
  const t0 = performance.now();
  const pr = await probe();
  if (!pr.ok) throw new Error('canvasProbe failed: ' + JSON.stringify(pr));

  const s = project.settings;
  const plan = planOutput(project, { quantumMs: 1, minDelayMs });
  if (!plan.frames.length) throw new Error('nothing to export (empty timeline)');
  const crop = s.crop ?? { x: 0, y: 0, width: s.width, height: s.height };

  const rc = makeCanvas(s.width, s.height);
  const rctx = rc.getContext('2d', readback === 'cpu' ? { willReadFrequently: true } : {});
  const free = Array.from({ length: concurrency }, () => makeCanvas(1, 1));   // encode slots

  const renderPixels = async pf => {
    const r = await renderFrame(rctx, project, pf.tick, env);
    if (strict && (r.missing.length || r.outOfRange.length))
      throw new Error(`export blocked at tick ${pf.tick}: missing=${r.missing} outOfRange=${r.outOfRange}`);
    const id = rctx.getImageData(crop.x, crop.y, crop.width, crop.height);   // fresh buffer each call
    return new Uint32Array(id.data.buffer);
  };

  // Copies the region SYNCHRONOUSLY (render surface is reused), then compresses asynchronously.
  const encodeRegion = box => {
    const slot = free.pop();
    if (!slot) throw new Error('encode slot underflow');
    const w = box.x1 - box.x0, h = box.y1 - box.y0;
    slot.width = w; slot.height = h;                       // resets context state
    const sctx = slot.getContext('2d');
    sctx.globalCompositeOperation = 'copy';                // exact premultiplied copy, no blending
    sctx.drawImage(rc, crop.x + box.x0, crop.y + box.y0, w, h, 0, 0, w, h);
    return new Promise((res, rej) => slot.toBlob(b => (b ? res(b) : rej(new Error('toBlob returned null'))), 'image/webp', 1.0))
      .then(async b => {
        const u8 = new Uint8Array(await b.arrayBuffer());
        if (!hasChunk(u8, 'VP8L')) throw new Error('encoder produced lossy output (no VP8L chunk)');
        return u8;
      })
      .finally(() => free.push(slot));   // slot reused only after the blob is fully produced (conservative)
  };

  const res = await buildOutputFrames({
    plan, width: crop.width, height: crop.height, renderPixels, encodeRegion,
    keyframeInterval: s.output.keyframeInterval ?? 0, concurrency, signal, onProgress,
  });
  const bytes = muxAnimWebP({
    width: crop.width, height: crop.height, loop: s.output.loop ?? 0, alpha: true, background: 0,
    frames: res.frames.map(f => ({ x: f.x, y: f.y, width: f.width, height: f.height, duration: f.duration, data: f.data })),
  });
  return { bytes, plan, crop, stats: { ...res.stats, totalMs: plan.totalMs, bytes: bytes.length, ms: Math.round(performance.now() - t0) } };
}
