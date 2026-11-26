// In-memory media library: holds Files, hashes once, probes with ImageDecoder.
// Not part of project/history. inspect() does NOT store; add() does. Typical wiring:
//   const rec = await lib.inspect(file);  ...decide via resolveUpload...  lib.add(rec);
//   frames.addMedia(rec.entry.sha256, rec.blob, rec.entry.type);
import { sha256hex } from './util.js';

export function sniffType(u8) {
  const s = (o, str) => [...str].every((c, i) => u8[o + i] === c.charCodeAt(0));
  if (s(0, 'RIFF') && s(8, 'WEBP')) return 'image/webp';
  if (s(0, 'GIF8')) return 'image/gif';
  if (u8[0] === 0x89 && s(1, 'PNG')) return 'image/png';      // APNG is also image/png (unverified for ImageDecoder)
  if (u8[0] === 0xFF && u8[1] === 0xD8) return 'image/jpeg';
  return null;
}

// Decodes every frame once to read exact durations (µs) and dimensions. Costly for big files
// (about 41 ms/frame at 1080p lossless); a WebP-container parse could replace it later.
export async function probeMedia(buf, type, { signal, onProgress } = {}) {
  if (typeof ImageDecoder === 'undefined') throw new Error('ImageDecoder unavailable (use Chrome)');
  if (!(await ImageDecoder.isTypeSupported(type))) throw new Error(`unsupported image type: ${type}`);
  const d = new ImageDecoder({ data: buf, type });
  try {
    await d.tracks.ready; await d.completed;
    const frameCount = d.tracks.selectedTrack.frameCount;
    const durationsUs = []; let dimensions = null;
    for (let i = 0; i < frameCount; i++) {
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
      const { image } = await d.decode({ frameIndex: i });
      durationsUs.push(image.duration ?? null);
      dimensions ??= [image.displayWidth, image.displayHeight];
      image.close();
      onProgress?.(i + 1, frameCount);
    }
    return { frameCount, durationsUs, dimensions, animated: d.tracks.selectedTrack.animated };
  } finally { d.close(); }
}

export function createLibrary() {
  const files = new Map();   // sha256 -> {blob, entry, durationsUs}
  const lib = {
    // -> {blob, entry, durationsUs, duplicate}. Does not store.
    async inspect(file, opts = {}) {
      const buf = await file.arrayBuffer();
      const hash = await sha256hex(buf);
      const have = files.get(hash);
      if (have) return { ...have, duplicate: true };
      const type = sniffType(new Uint8Array(buf, 0, Math.min(16, buf.byteLength))) || file.type;
      if (!type) throw new Error('cannot determine image type');
      const p = await probeMedia(buf, type, opts);
      return {
        blob: file, durationsUs: p.durationsUs, duplicate: false,
        entry: { sha256: hash, name: file.name, size: file.size, type, dimensions: p.dimensions, frameCount: p.frameCount },
      };
    },
    add(rec) { files.set(rec.entry.sha256, { blob: rec.blob, entry: rec.entry, durationsUs: rec.durationsUs }); return rec; },
    has: h => files.has(h),
    get: h => files.get(h),
    hashes: () => [...files.keys()],
    remove: h => files.delete(h),
    clear: () => files.clear(),
    // Manifest entries whose file isn't in the library (the ⚠ stubs).
    stubs: project => project.media.filter(m => !files.has(m.sha256)),
  };
  return lib;
}
