// spikes/diaglib.js — shared helpers for diagnostics pages
import { mkCanvas } from './fixture.js';
export { mkCanvas };

export function analyze(exp, got, w) {
  let px = 0, maxD = 0, aDiff = 0, aMin = 256, aMax = -1;
  const samples = [];
  for (let i = 0; i < exp.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(exp[i + c] - got[i + c]));
    if (!d) continue;
    px++; maxD = Math.max(maxD, d);
    if (exp[i + 3] !== got[i + 3]) aDiff++;
    aMin = Math.min(aMin, exp[i + 3]); aMax = Math.max(aMax, exp[i + 3]);
    if (samples.length < 4) { const p = i / 4; samples.push(`(${p % w},${(p / w) | 0}) exp=[${[...exp.slice(i, i + 4)]}] got=[${[...got.slice(i, i + 4)]}]`); }
  }
  return { px, maxD, aDiff, aRange: px ? [aMin, aMax] : null, samples };
}
export const fmt = a => `px=${a.px} maxDelta=${a.maxD} alphaDiffs=${a.aDiff} alphaOfDiffering=${JSON.stringify(a.aRange)}`;

export const toU8 = async canvas =>
  new Uint8Array(await (await new Promise(r => canvas.toBlob(r, 'image/webp', 1.0))).arrayBuffer());

// Decode frame `idx` of a webp and return its canvas-space RGBA (via drawImage + getImageData).
export async function decodePixels(u8, idx, w, h) {
  const dec = new ImageDecoder({ data: u8, type: 'image/webp' });
  await dec.tracks.ready; await dec.completed;
  const { image } = await dec.decode({ frameIndex: idx });
  const x = mkCanvas(w, h).getContext('2d', { willReadFrequently: true });
  x.drawImage(image, 0, 0); image.close(); dec.close();
  return x.getImageData(0, 0, w, h).data;
}

// All frames' pixels exactly as the decoder reports them (VideoFrame.copyTo, no canvas involved).
// Assumes tightly packed 4 bytes/pixel; swizzles BGRA->RGBA. Unverified API behaviour: logs format.
export async function fileFrames(u8, w, h) {
  const dec = new ImageDecoder({ data: u8, type: 'image/webp' });
  await dec.tracks.ready; await dec.completed;
  const n = dec.tracks.selectedTrack.frameCount, frames = [];
  let t = 0, format = '?';
  for (let j = 0; j < n; j++) {
    const { image } = await dec.decode({ frameIndex: j });
    format = image.format;
    const buf = new Uint8Array(image.allocationSize());
    await image.copyTo(buf);
    if (buf.length !== w * h * 4) throw new Error(`unexpected layout: ${buf.length} bytes for ${w}x${h}, format ${format}`);
    const px = new Uint8Array(w * h * 4), bgr = format.startsWith('BGR'), opaque = format.endsWith('X');
    for (let i = 0; i < px.length; i += 4) {
      px[i] = bgr ? buf[i + 2] : buf[i]; px[i + 1] = buf[i + 1]; px[i + 2] = bgr ? buf[i] : buf[i + 2];
      px[i + 3] = opaque ? 255 : buf[i + 3];
    }
    frames.push({ startMs: Math.round(t / 1000), px });
    t += image.duration; image.close();
  }
  dec.close();
  return { frames, format, totalMs: Math.round(t / 1000) };
}
