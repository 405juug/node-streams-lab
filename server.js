const express = require('express');
const fs = require('fs');
const path = require('path');

const { resolveSafe } = require('./services/safePath');
const { streamFile } = require('./services/mediaStream');
const { toArray, validateFiles, sendZip } = require('./services/archive');

const app = express();
const PORT = process.env.PORT || 3000;

const MEDIA_DIR = path.join(__dirname, 'media');
const FILES_DIR = path.join(__dirname, 'files');

app.use(express.static(path.join(__dirname, 'public')));

async function listFiles(dir) {
  const dirents = await fs.promises.readdir(dir, { withFileTypes: true });
  const result = [];
  for (const d of dirents) {
    if (!d.isFile() || d.name.startsWith('.')) continue;
    const { size } = await fs.promises.stat(path.join(dir, d.name));
    result.push({ name: d.name, size });
  }
  return result;
}

app.get('/api/media', async (req, res) => {
  try {
    res.json(await listFiles(MEDIA_DIR));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/files', async (req, res) => {
  try {
    res.json(await listFiles(FILES_DIR));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/stream/:filename', async (req, res) => {
  const filePath = resolveSafe(MEDIA_DIR, req.params.filename);
  if (!filePath) return res.status(400).json({ error: 'Недопустимое имя файла' });

  let stat;
  try {
    stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) throw new Error('not a file');
  } catch {
    return res.status(404).json({ error: 'Файл не найден' });
  }

  try {
    await streamFile(req, res, filePath, stat.size);
  } catch (err) {
    console.error('Ошибка стриминга:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Ошибка чтения файла' });
    else res.destroy();
  }
});

app.get('/api/archive', async (req, res) => {
  const names = toArray(req.query.files);
  const result = await validateFiles(FILES_DIR, names);
  if (result.error) return res.status(result.status).json({ error: result.error });

  try {
    await sendZip(res, result.entries);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: 'Ошибка сборки архива' });
  }
});

app.listen(PORT, () => console.log(`Сервер: http://localhost:${PORT}`));