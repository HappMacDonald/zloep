import assert from 'node:assert/strict';
import { buildOutputFrames } from '../lib/exportcore.js';

const W = 8, H = 6;
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('ok', name); };

const img = (fn = () => 0) => {
  const a = new Uint32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = fn(x, y) >>> 0;
  return a;
};
const mkPlan = durs => {
  let t = 0;
  const frames = durs.map((d, i) => { const f = { tick: i * 10, startMs: t, durationMs: d, key: 'k' + i }; t += d; return f; });
  return { frames, totalMs: t };
};

// Fake world: renderPixels serves imgs[i]; encodeRegion copies the box out SYNCHRONOUSLY.
async function run(imgs, durs, { delay = 0, fail = -1, onRender, core = {} } = {}) {
  const plan = mkPlan(durs);
  let inflight = 0, maxInflight = 0;
  const res = await buildOutputFrames({
    plan, width: W, height: H,
    renderPixels: async (pf, i) => { onRender?.(i); return imgs[i].slice(); },
    encodeRegion: (box, i) => {
      if (i === fail) return Promise.reject(new Error('enc fail'));
      const w = box.x1 - box.x0, h = box.y1 - box.y0;
      const region = new Uint32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) region[y * w + x] = imgs[i][(box.y0 + y) * W + box.x0 + x];
      inflight++; maxInflight = Math.max(maxInflight, inflight);
      return new Promise(r => setTimeout(() => { inflight--; r({ box, region }); }, delay));
    },
    ...core,
  });
  return { ...res, plan, maxInflight };
}

// Replay output like a no-blend decoder would, and compare against every planned frame.
function replay(out, plan, imgs) {
  const canvas = new Uint32Array(W * H);
  const states = [];
  let t = 0;
  for (const f of out.frames) {
    assert.equal(f.x % 2, 0); assert.equal(f.y % 2, 0);
    assert.ok(f.x + f.width <= W && f.y + f.height <= H);
    const { region } = f.data;
    for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) canvas[(f.y + y) * W + f.x + x] = region[y * f.width + x];
    states.push({ start: t, px: canvas.slice() });
    t += f.duration;
  }
  assert.equal(t, plan.totalMs);
  plan.frames.forEach((pf, k) => {
    let s = states[0];
    for (const st of states) if (st.start <= pf.startMs) s = st;
    assert.deepEqual(s.px, imgs[k], `plan frame ${k}`);
  });
}

const lcg = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
function randomSeq(count, seed) {
  const r = lcg(seed);
  let cur = img();
  const imgs = [];
  for (let k = 0; k < count; k++) {
    cur = cur.slice();
    if (k === 0 || r() > 0.25) {                       // ~25% of frames are unchanged
      const c = 1 + Math.floor(r() * 6);
      for (let j = 0; j < c; j++) cur[Math.floor(r() * W * H)] = r() < 0.2 ? 0 : (r() * 4294967296) >>> 0;
    }
    imgs.push(cur);
  }
  return { imgs, durs: imgs.map(() => 1 + Math.floor(r() * 50)) };
}

await test('first frame is full-canvas even when blank', async () => {
  const r = await run([img(), img(x => (x === 3 ? 1 : 0))], [10, 10]);
  const f = r.frames[0];
  assert.deepEqual([f.x, f.y, f.width, f.height], [0, 0, W, H]);
  assert.equal(r.frames.length, 2);
});

await test('identical frames fold into the previous duration', async () => {
  const a = img(), b = img(x => (x === 1 ? 5 : 0));
  const r = await run([a, a, b, b, b], [10, 20, 30, 40, 50]);
  assert.deepEqual(r.frames.map(f => f.duration), [30, 120]);
  assert.deepEqual(r.stats, { planned: 5, emitted: 2, merged: 3, full: 1 });
});

await test('bbox is aligned to even offsets and covers the change', async () => {
  const f0 = img();
  const f1 = img((x, y) => (x === 3 && y === 3 ? 1 : 0));
  const f2 = img((x, y) => (x === 3 && y === 3) || (x === 7 && y === 5) ? 1 : 0);
  const r = await run([f0, f1, f2], [10, 10, 10]);
  const g = r.frames.map(f => [f.x, f.y, f.width, f.height]);
  assert.deepEqual(g[1], [2, 2, 2, 2]);
  assert.deepEqual(g[2], [6, 4, 2, 2]);
  replay(r, r.plan, [f0, f1, f2]);
});

await test('keyframeInterval makes every K-th emitted frame full-canvas', async () => {
  const imgs = Array.from({ length: 7 }, (_, i) => img((x, y) => (y === 0 && x <= i ? 1 : 0)));
  const r = await run(imgs, imgs.map(() => 10), { core: { keyframeInterval: 3 } });
  assert.equal(r.frames.length, 7);
  assert.deepEqual(r.frames.map(f => f.width === W && f.height === H), [true, false, false, true, false, false, true]);
  replay(r, r.plan, imgs);
});

await test('property: replaying output reproduces every planned frame', async () => {
  for (const K of [0, 1, 3, 7]) for (let seed = 1; seed <= 6; seed++) {
    const { imgs, durs } = randomSeq(30, seed);
    const r = await run(imgs, durs, { core: { keyframeInterval: K } });
    replay(r, r.plan, imgs);
    assert.equal(r.stats.emitted + r.stats.merged, r.stats.planned);
  }
});

await test('encode concurrency is bounded (and actually parallel)', async () => {
  const imgs = Array.from({ length: 12 }, (_, i) => img((x, y) => (y === 0 && x === i % W ? i + 1 : 0)));
  const r = await run(imgs, imgs.map(() => 10), { delay: 5, core: { concurrency: 3 } });
  assert.equal(r.maxInflight, 3);
});

await test('an encode failure rejects the export', async () => {
  const imgs = Array.from({ length: 6 }, (_, i) => img(x => (x === i ? 1 : 0)));
  await assert.rejects(run(imgs, imgs.map(() => 10), { fail: 2, delay: 2 }), /enc fail/);
});

await test('abort signal stops the export', async () => {
  const imgs = Array.from({ length: 6 }, (_, i) => img(x => (x === i ? 1 : 0)));
  const ac = new AbortController();
  await assert.rejects(
    run(imgs, imgs.map(() => 10), { onRender: i => { if (i === 2) ac.abort(); }, core: { signal: ac.signal } }),
    { name: 'AbortError' });
});

await test('a hold beyond the WebP duration limit is rejected', async () => {
  const a = img();
  await assert.rejects(run([a, a], [10, 0x1000000]), /limit/);
});

console.log(`\n${n} passed`);
