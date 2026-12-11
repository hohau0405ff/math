const DEFAULT_AUTH = 'https://edushare.vn-ai.cloud/api/login';
const FALLBACK_AUTH = 'http://127.0.0.1:5500/api/login';

function clip(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max);
}

export function loginTargets() {
  const configured = process.env.EDUSHARE_AUTH_URL || DEFAULT_AUTH;
  const targets = [configured];
  if (configured === DEFAULT_AUTH && FALLBACK_AUTH !== configured) targets.push(FALLBACK_AUTH);
  return targets;
}

export function edushareBaseUrl() {
  if (process.env.EDUSHARE_BASE_URL) return process.env.EDUSHARE_BASE_URL.replace(/\/$/, '');
  const auth = process.env.EDUSHARE_AUTH_URL || DEFAULT_AUTH;
  return new URL(auth).origin;
}

export function extractAuthError(data) {
  if (!data || typeof data !== 'object') return 'Đăng nhập không thành công';
  const message = [data.detail, data.message, data.error].find((value) => typeof value === 'string' && value.trim());
  return message ? message.trim().slice(0, 400) : 'Đăng nhập không thành công';
}

export function extractToken(data) {
  if (!data || typeof data !== 'object') return null;
  const token = data.token || data.accessToken || data.access_token || null;
  return typeof token === 'string' && token.length > 0 && token.length < 4000 ? token : null;
}

export function normalizeEduUser(payload) {
  const raw = payload?.user || payload?.data?.user || null;
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  if (!/^[A-Za-z0-9_:\-]{1,64}$/.test(id)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) return null;
  const avatar = typeof raw.avatar === 'string' && raw.avatar.length <= 2000 ? raw.avatar : null;
  return {
    id,
    email,
    name: clip(raw.name || email, 255) || email,
    role: clip(raw.role || 'user', 50) || 'user',
    isSystemAdmin: Boolean(raw.isSystemAdmin),
    roleTitle: raw.roleTitle ? clip(raw.roleTitle, 100) : null,
    subInfo: raw.subInfo ? clip(raw.subInfo, 100) : null,
    avatar,
  };
}

async function postJson(url, body, { token } = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const text = await response.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text.slice(0, 300) };
    }
  }
  return { status: response.status, data, url };
}

export async function loginWithEduShare(email, password) {
  const targets = loginTargets();
  let lastError = null;
  for (let index = 0; index < targets.length; index += 1) {
    try {
      const result = await postJson(targets[index], { email, password });
      if (result.status >= 500 && index < targets.length - 1) continue;
      return result;
    } catch (error) {
      lastError = error;
      if (index === targets.length - 1) throw error;
    }
  }
  throw lastError || new Error('EduShare không phản hồi');
}

export async function verifySso(token) {
  return postJson(`${edushareBaseUrl()}/api/sso/verify`, { token });
}

export async function postRoomMessage(roomId, payload, token) {
  return postJson(`${edushareBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/messages`, payload, { token });
}

export async function upsertEduUser(pool, user) {
  await pool.execute(
    `INSERT INTO users (id, email, name, avatar, role, role_title, sub_info, is_system_admin, last_login)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON DUPLICATE KEY UPDATE
       email = VALUES(email),
       name = VALUES(name),
       avatar = VALUES(avatar),
       role = VALUES(role),
       role_title = VALUES(role_title),
       sub_info = VALUES(sub_info),
       is_system_admin = VALUES(is_system_admin),
       last_login = CURRENT_TIMESTAMP`,
    [
      user.id,
      user.email,
      user.name,
      user.avatar,
      user.role,
      user.roleTitle,
      user.subInfo,
      user.isSystemAdmin ? 1 : 0,
    ],
  );
}
