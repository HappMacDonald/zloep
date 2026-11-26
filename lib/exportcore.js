// lib/exportcore.js — pure, no DOM. The export loop, with rendering and encoding injected.
//
// renderPixels(planFrame, index) -> Promise<Uint32Array>   width*height RGBA pixels of the
//     (already cropped) output region. Must be a FRESH array each call (we keep the previous one).
// encodeRegion(box, index)       -> Promise<any>           box = {x0,y0,x1,y1} (x1,y1 exclusive).
//     CONTRACT: it must capture the pixels SYNCHRONOUSLY before returning (the render surface is
//     overwritten by the next frame); only the compression may be async. Result is opaque here.
//
// Output frames are no-blend/dispose-none rectangles, so each frame REPLACES its rectangle.
// - First emitted frame is always full-canvas (even if blank).
// - Frames identical to the previous one are folded into the previous frame's duration.
// - keyframeInterval K>0: every K-th EMITTED frame (0, K, 2K, ...) is full-canvas.
//   (Unit = output frames, not ms. Flagged decision.)
// - At most `concurrency` encodes are in flight.

import { diffBBox, alignEven } from './webp.js';

const MAX_DURATION = 0xFFFFFF;

export async function buildOutputFrames({
  plan, width, height, renderPixels, encodeRegion,
  keyframeInterval = 0, concurrency = 4, signal, onProgress,
}) {
  if (!plan.frames.length) throw new Error('empty plan');
  const out = [];
  const inflight = new Set();
  const full = { x0: 0, y0: 0, x1: width, y1: height };
  let prev = null, merged = 0, fullCount = 0, failure = null;

  for (let i = 0; i < plan.frames.length; i++) {
    signal?.throwIfAborted();
    if (failure) throw failure;
    const pf = plan.frames[i];
    const cur = await renderPixels(pf, i);
    if (cur.length !== width * height) throw new Error(`renderPixels returned ${cur.length} px, expected ${width * height}`);

    let box;
    if (!prev) box = full;
    else {
      const bb = diffBBox(prev, cur, width, height);
      if (!bb) {                                   // identical: extend previous frame
        out[out.length - 1].duration += pf.durationMs;
        merged++;
        onProgress?.({ done: i + 1, total: plan.frames.length, emitted: out.length });
        continue;
      }
      box = (keyframeInterval > 0 && out.length % keyframeInterval === 0) ? full : alignEven(bb);
    }
    if (box === full) fullCount++;

    while (inflight.size >= concurrency) await Promise.race(inflight);
    if (failure) throw failure;

    const data = Promise.resolve(encodeRegion(box, i));   // pixels captured synchronously by contract
    data.then(() => {}, e => { failure ??= e; });
    const tracker = data.then(() => {}, () => {}).then(() => inflight.delete(tracker));
    inflight.add(tracker);

    out.push({ x: box.x0, y: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0, duration: pf.durationMs, data });
    prev = cur;
    onProgress?.({ done: i + 1, total: plan.frames.length, emitted: out.length });
  }

  const datas = await Promise.all(out.map(f => f.data));
  for (const f of out) {
    if (f.duration > MAX_DURATION) throw new Error(`hold of ${f.duration} ms exceeds the WebP limit (~4.6 h)`);
  }
  return {
    frames: out.map((f, k) => ({ ...f, data: datas[k] })),
    stats: { planned: plan.frames.length, emitted: out.length, merged, full: fullCount },
  };
}
