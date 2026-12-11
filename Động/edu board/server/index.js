import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createPool, createRedis, duplicateRedis, waitForReady } from './config/db.js';
import { edushareBaseUrl } from './lib/edushare.js';
import { createSession } from './lib/session.js';
import { createAuthRouter } from './routes/auth.js';
import { createBoardRouter } from './routes/boards.js';
import { attachBoardSync } from './sockets/boardSync.js';
import { startFlushWorker } from './workers/flushWorker.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 0) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(path.join(root, '.env'));

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('JWT_SECRET thiếu hoặc ngắn hơn 16 ký tự');
  process.exit(1);
}

const uploadDir = process.env.UPLOAD_DIR || path.join(root, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(cookieParser());
app.use(express.json({ limit: '30mb' }));

const pool = createPool();
const redis = createRedis();
const session = createSession(pool);
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  maxHttpBufferSize: 3e6,
});

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    const pong = await redis.ping();
    res.json({ ok: true, db: true, redis: pong === 'PONG', service: 'eduboard' });
  } catch (error) {
    res.status(503).json({ ok: false, detail: 'Chưa sẵn sàng', error: error.message });
  }
});

app.get('/api/config', (_req, res) => {
  res.json({
    edushareAuthUrl: process.env.EDUSHARE_AUTH_URL || 'https://edushare.vn-ai.cloud/api/login',
    edushareBaseUrl: edushareBaseUrl(),
  });
});

app.use('/api', session.attach);
app.use('/api/auth', createAuthRouter({ pool, session }));
app.use('/api', createBoardRouter({ pool, redis, io, uploadDir }));
app.use('/api', (_req, res) => {
  res.status(404).json({ detail: 'Không tìm thấy API' });
});

app.use('/uploads', express.static(uploadDir, { maxAge: '1h', fallthrough: false }));
app.use('/uploads', (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  res.status(404).json({ detail: 'Không thấy tệp' });
});
app.use('/shared', express.static(path.join(root, 'shared')));
app.use(express.static(path.join(root, 'public'), { index: 'index.html' }));
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (
    req.path.startsWith('/api')
    || req.path.startsWith('/uploads')
    || req.path.startsWith('/shared')
    || req.path.startsWith('/socket.io')
  ) {
    return next();
  }
  res.sendFile(path.join(root, 'public', 'index.html'));
});

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  if (error?.type === 'entity.parse.failed' || error instanceof SyntaxError) {
    res.status(400).json({ detail: 'JSON không hợp lệ' });
    return;
  }
  console.error(error);
  res.status(500).json({ detail: 'Có lỗi máy chủ' });
});

const port = Number(process.env.PORT || 3080);
let worker = null;

async function start() {
  await waitForReady(pool, redis);
  const pub = duplicateRedis(redis);
  const sub = duplicateRedis(redis);
  await Promise.all([pub.connect(), sub.connect()]);
  io.adapter(createAdapter(pub, sub));
  attachBoardSync({ io, pool, redis, session });
  worker = startFlushWorker({ redis, pool });
  await new Promise((resolve) => {
    server.listen(port, '0.0.0.0', resolve);
  });
  console.log(`EduBoard đang nghe cổng ${port}`);
}

async function shutdown() {
  console.log('Đang lưu bảng và tắt EduBoard…');
  try {
    if (worker) {
      worker.stop();
      await worker.flushAll();
    }
  } catch (error) {
    console.error(error.message);
  }
  await new Promise((resolve) => server.close(resolve));
  try { await redis.quit(); } catch { /* already closed */ }
  try { await pool.end(); } catch { /* already closed */ }
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
