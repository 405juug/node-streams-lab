const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');
const { once } = require('events');
const { execFileSync } = require('child_process');

const TMP = path.join(__dirname, 'tmp');
const SRC = path.join(TMP, 'big.log');
const OUT_BUFFER = path.join(TMP, 'big-buffer.gz');
const OUT_STREAM = path.join(TMP, 'big-stream.gz');
const TARGET_SIZE = 60 * 1024 * 1024;

const rssMb = () => (process.memoryUsage().rss / 1024 / 1024).toFixed(2);
const fmtMb = (bytes) => (bytes / 1024 / 1024).toFixed(2);

async function generateBigLog() {
  const ws = fs.createWriteStream(SRC);
  let written = 0;
  let i = 0;
  while (written < TARGET_SIZE) {
    const line = `${new Date().toISOString()} INFO request #${i++} processed in ${i % 500}ms user=${i % 1000}\n`;
    written += Buffer.byteLength(line);
    if (!ws.write(line)) await once(ws, 'drain');
  }
  ws.end();
  await once(ws, 'finish');
  return written;
}

async function compressBuffered() {
  const before = rssMb();
  let peak = Number(before);
  const t0 = Date.now();

  const data = await fs.promises.readFile(SRC);
  peak = Math.max(peak, Number(rssMb()));
  const gz = zlib.gzipSync(data);
  peak = Math.max(peak, Number(rssMb()));
  await fs.promises.writeFile(OUT_BUFFER, gz);

  report('Буферизация (readFile + gzipSync)', before, rssMb(), peak, Date.now() - t0);
}

async function compressStreamed() {
  const before = rssMb();
  let peak = Number(before);
  const timer = setInterval(() => { peak = Math.max(peak, Number(rssMb())); }, 10);
  const t0 = Date.now();

  await pipeline(
    fs.createReadStream(SRC),
    zlib.createGzip(),
    fs.createWriteStream(OUT_STREAM)
  );

  clearInterval(timer);
  peak = Math.max(peak, Number(rssMb()));
  report('Потоки (pipeline: read -> gzip -> write)', before, rssMb(), peak, Date.now() - t0);
}

function report(title, before, after, peak, ms) {
  console.log(`\n${title}`);
  console.log(`  Время:        ${ms} мс`);
  console.log(`  RSS до:       ${before} МБ`);
  console.log(`  RSS после:    ${after} МБ`);
  console.log(`  RSS пик:      ${peak.toFixed(2)} МБ  (прирост ${(peak - before).toFixed(2)} МБ)`);
}

async function main() {
  const mode = process.argv[2];
  if (mode === '--buffer') return compressBuffered();
  if (mode === '--stream') return compressStreamed();

  fs.mkdirSync(TMP, { recursive: true });
  console.log('Генерация tmp/big.log ...');
  const size = await generateBigLog();
  console.log(`Готово: ${fmtMb(fs.statSync(SRC).size)} МБ (записано байт: ${size})`);

  execFileSync(process.execPath, [__filename, '--buffer'], { stdio: 'inherit' });
  execFileSync(process.execPath, [__filename, '--stream'], { stdio: 'inherit' });

  const a = fs.statSync(OUT_BUFFER).size;
  const b = fs.statSync(OUT_STREAM).size;
  console.log('\n Проверка результата');
  console.log(`  big-buffer.gz: ${a} байт`);
  console.log(`  big-stream.gz: ${b} байт`);
  console.log(`  Размеры ${a === b ? 'совпадают' : 'различаются'}`);
}

main().catch((err) => { console.error(err); process.exit(1); });