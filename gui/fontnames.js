// Pure: the family names from queryLocalFonts() entries ({family, style, fullName, postscriptName}),
// trimmed, de-duplicated case-insensitively (first spelling wins) and sorted.
export function uniqueFamilies(faces) {
  const seen = new Map();
  for (const f of faces) {
    const name = typeof f?.family === 'string' ? f.family.trim() : '';
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}
