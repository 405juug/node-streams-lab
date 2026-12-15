const path = require('path');

function resolveSafe(baseDir, filename) {
  if (typeof filename !== 'string' || filename.length === 0) return null;
  if (filename.includes('\0')) return null;

  if (filename !== path.posix.basename(filename)) return null;
  if (filename !== path.win32.basename(filename)) return null;

  const base = path.resolve(baseDir);
  const full = path.resolve(base, filename);

  if (!full.startsWith(base + path.sep)) return null;
  return full;
}

module.exports = { resolveSafe };