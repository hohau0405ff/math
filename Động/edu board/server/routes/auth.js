import { Router } from 'express';
import {
  extractAuthError,
  extractToken,
  loginWithEduShare,
  normalizeEduUser,
  upsertEduUser,
  verifySso,
} from '../lib/edushare.js';
import { publicUser } from '../lib/session.js';

const attempts = new Map();

function allowAttempt(ip) {
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 30) {
    attempts.set(ip, recent);
    return false;
  }
  recent.push(now);
  attempts.set(ip, recent);
  return true;
}

function readCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || email.length > 255 || !email.includes('@')) return { error: 'Nhập email hợp lệ' };
  if (!password || password.length > 200) return { error: 'Nhập mật khẩu' };
  return { email, password };
}

async function establishSession(res, pool, session, result) {
  if (result.status === 400 || result.status === 401) {
    return res.status(result.status).json({ detail: extractAuthError(result.data) });
  }
  if (result.status !== 200) {
    return res.status(502).json({ detail: extractAuthError(result.data) || 'EduShare từ chối đăng nhập' });
  }
  if (result.data?.status && result.data.status !== 'success') {
    return res.status(401).json({ detail: extractAuthError(result.data) });
  }
  const user = normalizeEduUser(result.data);
  if (!user) return res.status(502).json({ detail: 'EduShare trả về tài khoản không hợp lệ' });
  await upsertEduUser(pool, user);
  session.setSession(res, user, extractToken(result.data));
  return res.json({ status: 'success', user: publicUser(user) });
}

export function createAuthRouter({ pool, session }) {
  const router = Router();

  router.post('/login', async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'local';
      if (!allowAttempt(ip)) {
        return res.status(429).json({ detail: 'Bạn thử quá nhiều lần. Đợi một phút rồi đăng nhập lại.' });
      }
      const credentials = readCredentials(req.body);
      if (credentials.error) return res.status(400).json({ detail: credentials.error });
      const result = await loginWithEduShare(credentials.email, credentials.password);
      return establishSession(res, pool, session, result);
    } catch (error) {
      console.error('EduShare login:', error.message);
      return res.status(503).json({
        detail: 'Không kết nối được EduShare. Kiểm tra mạng hoặc EDUSHARE_AUTH_URL.',
      });
    }
  });

  router.post('/sso', async (req, res) => {
    try {
      const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
      if (!token || token.length > 2000) return res.status(400).json({ detail: 'Thiếu mã đăng nhập một lần' });
      const result = await verifySso(token);
      return establishSession(res, pool, session, result);
    } catch (error) {
      console.error('EduShare SSO:', error.message);
      return res.status(503).json({ detail: 'Không xác thực được mã SSO với EduShare.' });
    }
  });

  router.post('/logout', (req, res) => {
    session.clearSession(res);
    res.json({ status: 'success' });
  });

  router.get('/me', (req, res) => {
    if (!req.user) return res.status(401).json({ detail: 'Chưa đăng nhập' });
    return res.json({ user: publicUser(req.user) });
  });

  return router;
}
