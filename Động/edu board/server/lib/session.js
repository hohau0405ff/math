import jwt from 'jsonwebtoken';

const COOKIE = 'eduboard_session';
const ACCESS = 'edushare_access';

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatar: row.avatar,
    role: row.role,
    roleTitle: row.role_title,
    subInfo: row.sub_info,
    isSystemAdmin: Boolean(row.is_system_admin),
  };
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatar: user.avatar || null,
    role: user.role || 'user',
    isSystemAdmin: Boolean(user.isSystemAdmin),
    roleTitle: user.roleTitle || null,
    subInfo: user.subInfo || null,
  };
}

export function readCookie(header, name) {
  if (!header) return null;
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

export function createSession(pool) {
  function secret() {
    const value = process.env.JWT_SECRET;
    if (!value || value.length < 16) {
      throw new Error('JWT_SECRET phải dài ít nhất 16 ký tự');
    }
    return value;
  }

  function sign(user) {
    return jwt.sign({ sub: user.id }, secret(), { expiresIn: '7d', algorithm: 'HS256' });
  }

  function setSession(res, user, edushareToken) {
    res.cookie(COOKIE, sign(user), cookieOptions());
    if (edushareToken) res.cookie(ACCESS, edushareToken, cookieOptions());
  }

  function clearSession(res) {
    res.clearCookie(COOKIE, { path: '/' });
    res.clearCookie(ACCESS, { path: '/' });
  }

  async function userFromToken(token) {
    if (!token || typeof token !== 'string') return null;
    try {
      const payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
      if (!payload?.sub) return null;
      const [rows] = await pool.execute(
        `SELECT id, email, name, avatar, role, role_title, sub_info, is_system_admin
         FROM users WHERE id = ?`,
        [payload.sub],
      );
      return mapUser(rows[0]);
    } catch {
      return null;
    }
  }

  async function attach(req, _res, next) {
    try {
      req.user = await userFromToken(req.cookies?.[COOKIE]);
      req.edushareToken = req.cookies?.[ACCESS] || null;
      next();
    } catch (error) {
      next(error);
    }
  }

  return { sign, setSession, clearSession, userFromToken, attach, COOKIE };
}
