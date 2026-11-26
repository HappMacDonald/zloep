// Preview canvas driver. Renders (project, tick) into a back buffer, then blits synchronously.
// Never clears the visible canvas across an await.
import { renderFrame } from '../engine/render.js';

export function createPreview({ canvas, env, getProject, onStatus = () => {} }) {
  const ctx = canvas.getContext('2d');
  const back = document.createElement('canvas');
  const bctx = back.getContext('2d');
  let want = 0, ver = 0, busy = false;
  let shown = { tick: -1, ver: -1 };

  async function pump() {
    if (busy) return;
    busy = true;
    try {
      while (shown.tick !== want || shown.ver !== ver) {
        const tick = want, v = ver, project = getProject();
        const { width, height } = project.settings;
        if (back.width !== width || back.height !== height) { back.width = width; back.height = height; }
        bctx.clearRect(0, 0, width, height);
        let res;
        try {
          res = await renderFrame(bctx, project, tick, env);
        } catch (err) {
          console.error(err);
          onStatus({ error: err, missing: [], outOfRange: [] });
          shown = { tick, ver: v };            // do not retry the same failing request forever
          continue;
        }
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        ctx.clearRect(0, 0, width, height);   // clear + blit happen synchronously together
        ctx.drawImage(back, 0, 0);
        shown = { tick, ver: v };
        onStatus(res);
      }
    } finally { busy = false; }
  }

  return {
    show(tick) { want = tick; pump(); },       // seek / playback
    invalidate() { ver++; pump(); },           // project changed: redraw the current tick
    get shownTick() { return shown.tick; },
  };
}
