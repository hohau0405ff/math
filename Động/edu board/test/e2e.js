import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const exec = promisify(execFile);

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3080';
const users = {
  'teacher@school.edu.vn': {
    id: 'usr_teacher0001',
    email: 'teacher@school.edu.vn',
    name: 'Cô Lan',
    role: 'user',
    isSystemAdmin: false,
    roleTitle: 'Giáo viên',
    subInfo: 'Toán 12',
    avatar: 'https://example.com/lan.png',
  },
  'student@school.edu.vn': {
    id: 'usr_student0001',
    email: 'student@school.edu.vn',
    name: 'Minh',
    role: 'user',
    isSystemAdmin: false,
    roleTitle: 'Thành viên học tập',
    subInfo: 'Lớp 12A1',
    avatar: 'https://example.com/minh.png',
  },
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

async function startMock() {
  const server = createServer(async (req, res) => {
    const body = await readBody(req);
    const send = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (req.url === '/api/login' && req.method === 'POST') {
      const user = users[String(body.email || '').toLowerCase()];
      if (!user || body.password !== 'secret-pass') {
        return send(401, { detail: 'Email hoặc mật khẩu không đúng' });
      }
      return send(200, { status: 'success', user, token: `token-${user.id}` });
    }
    if (req.url === '/api/sso/verify' && req.method === 'POST') {
      if (body.token !== 'good-token') return send(401, { detail: 'Mã SSO hết hạn' });
      return send(200, { status: 'success', user: users['teacher@school.edu.vn'] });
    }
    if (req.method === 'POST' && /^\/api\/rooms\/[^/]+\/messages$/.test(req.url)) {
      if (!String(body.content || '').includes('http')) return send(400, { detail: 'Thiếu link bảng' });
      return send(200, { status: 'success' });
    }
    send(404, { detail: 'Không có API giả lập' });
  });
  server.listen(5599, '0.0.0.0');
  await once(server, 'listening');
  return server;
}

async function json(path, options = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function cookieHeader(response) {
  const raw = response.headers.getSetCookie?.() || [];
  return raw.map((item) => item.split(';')[0]).join('; ');
}

function connect(cookie) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, {
      transports: ['websocket'],
      extraHeaders: cookie ? { cookie } : {},
      reconnection: false,
      timeout: 8000,
    });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}

function emit(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout ${event}`)), 8000);
    socket.emit(event, payload, (ack) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

async function main() {
  const mock = await startMock();
  try {
    const health = await json('/api/health');
    if (!health.response.ok) throw new Error(`health ${health.response.status}`);

    const bad = await json('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'teacher@school.edu.vn', password: 'nope' }),
    });
    if (bad.response.status !== 401 || !String(bad.data.detail).includes('mật khẩu')) {
      throw new Error(`bad login: ${bad.response.status} ${JSON.stringify(bad.data)}`);
    }

    const sso = await json('/api/auth/sso', {
      method: 'POST',
      body: JSON.stringify({ token: 'good-token' }),
    });
    if (!sso.response.ok || sso.data.user?.name !== 'Cô Lan') throw new Error('SSO thất bại');

    const login = await json('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'teacher@school.edu.vn', password: 'secret-pass' }),
    });
    if (!login.response.ok) throw new Error(`login ${JSON.stringify(login.data)}`);
    const teacherCookie = cookieHeader(login.response);

    const created = await json('/api/boards', {
      method: 'POST',
      headers: { cookie: teacherCookie },
      body: JSON.stringify({ title: 'Tiết hình học', theme: 'chalk_green' }),
    });
    if (created.response.status !== 201) throw new Error(`create ${JSON.stringify(created.data)}`);
    const board = created.data.board;

    const teacher = await connect(teacherCookie);
    const joined = await emit(teacher, 'join', { ref: board.id });
    if (!joined.ok) throw new Error(`join ${JSON.stringify(joined)}`);
    const stroke = {
      id: 'stk_aabbccddeeff0011',
      tool: 'chalk',
      color: '#f6d365',
      size: 7,
      opacity: 1,
      points: [{ x: 10, y: 20, p: 0.5, s: 4 }, { x: 40, y: 55, p: 0.8, s: 20 }],
    };
    const drawn = await emit(teacher, 'stroke_end', { stroke });
    if (!drawn.ok) throw new Error(`stroke ${JSON.stringify(drawn)}`);

    const shared = await json(`/api/boards/${board.id}`, {
      method: 'PATCH',
      headers: { cookie: teacherCookie },
      body: JSON.stringify({ sharePermission: 'view', allowClone: true }),
    });
    if (!shared.response.ok) throw new Error(`share ${JSON.stringify(shared.data)}`);

    const anon = await connect('');
    const view = await emit(anon, 'join', { ref: shared.data.board.shareToken });
    if (!view.ok || view.board.permission !== 'view') throw new Error(`viewer ${JSON.stringify(view)}`);
    if (!view.state.canvas.strokes.some((item) => item.id === stroke.id)) throw new Error('viewer không thấy nét phấn');
    const blocked = await emit(anon, 'op', {
      op: { type: 'stroke.add', stroke: { ...stroke, id: 'stk_1122334455667788' } },
    });
    if (blocked.ok) throw new Error('viewer đã sửa được bảng');

    const student = await json('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'student@school.edu.vn', password: 'secret-pass' }),
    });
    const studentCookie = cookieHeader(student.response);
    const cloned = await json(`/api/boards/open/${shared.data.board.shareToken}/clone`, {
      method: 'POST',
      headers: { cookie: studentCookie },
      body: '{}',
    });
    if (cloned.response.status !== 201) throw new Error(`clone ${JSON.stringify(cloned.data)}`);

    const sent = await json(`/api/boards/${board.shareToken}/edushare`, {
      method: 'POST',
      headers: { cookie: teacherCookie },
      body: JSON.stringify({ roomId: 'lop-12a1' }),
    });
    if (!sent.response.ok) throw new Error(`edushare ${JSON.stringify(sent.data)}`);

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const form = new FormData();
    form.set('file', new Blob([png], { type: 'image/png' }), 'dot.png');
    const upload = await fetch(`${BASE}/api/upload?boardId=${board.id}`, {
      method: 'POST',
      headers: { cookie: teacherCookie },
      body: form,
    });
    const uploaded = await upload.json();
    if (!upload.ok || !uploaded.src?.startsWith('/uploads/')) throw new Error(`upload ${JSON.stringify(uploaded)}`);

    const listed = await json('/api/boards?q=h%C3%ACnh', { headers: { cookie: teacherCookie } });
    if (!listed.response.ok || !listed.data.boards?.some((item) => item.id === board.id)) {
      throw new Error(`search ${JSON.stringify(listed.data)}`);
    }

    await new Promise((resolve) => setTimeout(resolve, 4500));
    const again = await json(`/api/boards/open/${board.id}`, { headers: { cookie: teacherCookie } });
    if (!again.data.state.canvas.strokes.some((item) => item.id === stroke.id)) {
      throw new Error('nét vẽ không còn trong trạng thái bảng');
    }
    const password = process.env.MARIADB_PASSWORD || 'eduboard_pass';
    const database = process.env.MARIADB_DATABASE || 'eduboard';
    const user = process.env.MARIADB_USER || 'eduboard';
    const query = await exec('docker', [
      'compose', 'exec', '-T', 'eduboard-mariadb',
      'mariadb', `-u${user}`, `-p${password}`, database,
      '-N', '-e', `SELECT canvas_data FROM boards WHERE id='${board.id}'`,
    ], { cwd: fileURLToPath(new URL('..', import.meta.url)) });
    if (!String(query.stdout).includes(stroke.id)) {
      throw new Error(`MariaDB chưa lưu nét phấn: ${String(query.stdout).slice(0, 180)}`);
    }
    teacher.close();
    anon.close();
    console.log('E2E đạt: đăng nhập, SSO, vẽ đồng bộ, quyền xem, bản sao, EduShare, upload.');
  } finally {
    mock.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
