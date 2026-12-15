const fs = require('fs');
const archiver = require('archiver');
const { resolveSafe } = require('./safePath');

function toArray(value) {
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value]).filter((v) => v !== '');
}

async function validateFiles(baseDir, names) {
  if (names.length === 0) return { status: 400, error: 'Не выбрано ни одного файла' };

  const entries = [];
  for (const name of names) {
    const fullPath = resolveSafe(baseDir, name);
    if (!fullPath) return { status: 400, error: `Недопустимое имя файла: ${name}` };

    try {
      const stat = await fs.promises.stat(fullPath);
      if (!stat.isFile()) return { status: 404, error: `Файл не найден: ${name}` };
    } catch {
      return { status: 404, error: `Файл не найден: ${name}` };
    }
    entries.push({ name, fullPath });
  }
  return { entries };
}

async function sendZip(res, entries) {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="bundle.zip"');

  const archive = archiver('zip', { zlib: { level: 9 } });

  archive.on('error', (err) => {
    console.error('Ошибка архивации:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Ошибка сборки архива' });
    else res.end();
  });

  res.on('close', () => {
    if (!res.writableFinished) archive.abort();
  });

  archive.pipe(res);

  const manifest =
    `Дата сборки: ${new Date().toISOString()}\n` +
    `Файлов в архиве: ${entries.length}\n` +
    entries.map((e) => `- ${e.name}`).join('\n') + '\n';
  archive.append(manifest, { name: 'manifest.txt' });

  for (const { name, fullPath } of entries) {
    archive.file(fullPath, { name });
  }

  await archive.finalize();
}

module.exports = { toArray, validateFiles, sendZip };