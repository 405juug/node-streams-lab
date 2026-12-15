const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

const CHUNK_SIZE = 1024 * 1024;

const MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

const getMimeType = (filePath) =>
  MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';

function parseRange(rangeHeader, fileSize) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
  if (!match || (match[1] === '' && match[2] === '')) return null;

  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    start = Math.max(fileSize - suffix, 0);
    end = fileSize - 1;
  } else {
    start = Number(match[1]);
    const requestedEnd = match[2] ? Number(match[2]) : start + CHUNK_SIZE - 1;
    end = Math.min(requestedEnd, fileSize - 1);
  }

  if (start >= fileSize || start > end) return null;
  return { start, end };
}

async function streamFile(req, res, filePath, fileSize) {
  const mimeType = getMimeType(filePath);
  const rangeHeader = req.headers.range;
  let stream;

  if (rangeHeader) {
    const range = parseRange(rangeHeader, fileSize);
    if (!range) {
      return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
    }
    const { start, end } = range;
    const contentLength = end - start + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': contentLength,
      'Content-Type': mimeType,
    });
    stream = fs.createReadStream(filePath, { start, end });
  } else {
    res.writeHead(200, {
      'Accept-Ranges': 'bytes',
      'Content-Length': fileSize,
      'Content-Type': mimeType,
    });
    stream = fs.createReadStream(filePath);
  }

  try {
    await pipeline(stream, res);
  } catch (err) {
    if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw err;
  }
}

module.exports = { streamFile, parseRange, getMimeType };