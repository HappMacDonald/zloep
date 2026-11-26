// Pure decision logic for an uploaded file vs. the manifest's missing media (stubs).
// project: current project; entry: media entry of the inspected upload;
// hasFile(hash): does the library hold it; targetHash: the stub the user clicked, or null.
//
// kind -> what the GUI does:
//   plain        : add to library, nothing else
//   offerBind    : dialog "this matches stub X, bind?"  yes -> add to library; no -> discard (stub unchanged)
//   satisfy      : add to library immediately
//   matchesOther : file matches a different stub than the clicked one; offer as offerBind for `hash`
//   mismatch     : dialog "replace anyway / cancel". replace -> add to library + history.do rebindMedia{from: target, entry};
//                  cancel -> discard (file never enters the library). `diff` helps the user decide.
export function resolveUpload(project, entry, hasFile, { targetHash = null } = {}) {
  const manifest = new Map(project.media.map(m => [m.sha256, m]));
  const isStub = h => manifest.has(h) && !hasFile(h);
  if (targetHash == null)
    return isStub(entry.sha256) ? { kind: 'offerBind', hash: entry.sha256 } : { kind: 'plain' };
  if (!isStub(targetHash)) throw new Error('targetHash is not an outstanding stub');
  if (entry.sha256 === targetHash) return { kind: 'satisfy', hash: targetHash };
  if (isStub(entry.sha256)) return { kind: 'matchesOther', hash: entry.sha256, target: targetHash };
  const old = manifest.get(targetHash);
  const sameDims = old.dimensions[0] === entry.dimensions[0] && old.dimensions[1] === entry.dimensions[1];
  return {
    kind: 'mismatch', target: targetHash,
    diff: { frameCount: [old.frameCount, entry.frameCount], dimensions: [old.dimensions, entry.dimensions],
            sameDims, sameFrameCount: old.frameCount === entry.frameCount },
  };
}
