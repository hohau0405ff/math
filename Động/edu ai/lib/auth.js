const crypto = require("crypto");

const SESSION_COOKIE_NAME = "giasu_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const DEFAULT_ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@local";
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const map = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  }
  return map;
}

function signSession(user, secret) {
  const payload = {
    user,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySessionToken(token, secret) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");

  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return parsed.user || null;
  } catch {
    return null;
  }
}

function getSessionUser(req, secret) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  return verifySessionToken(token, secret);
}

function makeSessionCookieHeader(token, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000)) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

function makeClearSessionCookieHeader() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function normalizeEduShareUser(rawUser, extra = {}) {
  const id = String(rawUser.id || rawUser.userId || rawUser.email || "");
  const email = String(rawUser.email || "");
  const role = String(rawUser.role || "user");
  const isSystemAdmin = Boolean(
    rawUser.isSystemAdmin || role === "admin" || role === "superadmin"
  );
  return {
    id,
    email,
    name: String(rawUser.name || email.split("@")[0] || "Học viên"),
    role,
    isSystemAdmin,
    isAdmin: isSystemAdmin,
    roleTitle: String(rawUser.roleTitle || (isSystemAdmin ? "Quản trị viên" : "Thành viên học tập")),
    subInfo: String(rawUser.subInfo || ""),
    avatar: String(
      rawUser.avatar ||
        `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(rawUser.name || email || "U")}`
    ),
    authSource: extra.authSource || "edushare",
    hasAccessToken: Boolean(extra.accessToken),
  };
}

function checkLocalAdminCredentials(email, password) {
  if (
    typeof email === "string" &&
    typeof password === "string" &&
    email.trim().toLowerCase() === DEFAULT_ADMIN_EMAIL.toLowerCase() &&
    password === DEFAULT_ADMIN_PASSWORD
  ) {
    return {
      id: "admin_local",
      email: DEFAULT_ADMIN_EMAIL,
      name: "Quản trị viên hệ thống",
      role: "admin",
      isSystemAdmin: true,
      isAdmin: true,
      roleTitle: "Quản trị viên API",
      subInfo: "Local Admin",
      avatar: "",
      authSource: "local_admin",
    };
  }
  return null;
}

function deriveSsoUrl(edushareAuthUrl, explicitSsoUrl) {
  if (explicitSsoUrl && explicitSsoUrl.trim()) return explicitSsoUrl.trim();
  if (!edushareAuthUrl) return "http://127.0.0.1:5500/api/sso/verify";
  return edushareAuthUrl.replace(/\/api\/login\/?$/i, "/api/sso/verify");
}

async function authenticateWithEduShare({ email, password, authUrl }) {
  let parsedUrl;
  try {
    parsedUrl = new URL(authUrl);
  } catch {
    throw Object.assign(new Error("Địa chỉ EduShare API URL không hợp lệ."), { statusCode: 400 });
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw Object.assign(new Error("EduShare API URL phải dùng http:// hoặc https://."), { statusCode: 400 });
  }

  let upstream;
  try {
    upstream = await fetch(authUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch (err) {
    throw Object.assign(
      new Error(`Không thể kết nối tới máy chủ EduShare (${authUrl}): ${err.message}`),
      { statusCode: 502 }
    );
  }

  let data = null;
  try {
    data = await upstream.json();
  } catch {
    data = null;
  }

  if (!upstream.ok) {
    const msg =
      data?.detail ||
      data?.message ||
      data?.error ||
      `Đăng nhập EduShare thất bại (HTTP ${upstream.status}).`;
    throw Object.assign(new Error(msg), { statusCode: upstream.status });
  }

  const rawUser = data?.user;
  if (!rawUser || !(rawUser.id || rawUser.userId) || !rawUser.email) {
    throw Object.assign(
      new Error("Phản hồi từ EduShare thiếu thông tin user.id hoặc user.email."),
      { statusCode: 502 }
    );
  }

  return normalizeEduShareUser(rawUser, {
    authSource: "edushare",
    accessToken: data?.access_token,
  });
}

async function verifyEduShareSso({ token, ssoUrl }) {
  let upstream;
  try {
    upstream = await fetch(ssoUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  } catch (err) {
    throw Object.assign(new Error(`Không thể xác thực SSO EduShare: ${err.message}`), {
      statusCode: 502,
    });
  }

  const data = await upstream.json().catch(() => null);
  if (!upstream.ok || !data?.user) {
    throw Object.assign(
      new Error(data?.detail || data?.message || "SSO Token không hợp lệ hoặc đã hết hạn."),
      { statusCode: upstream.status || 401 }
    );
  }
  return normalizeEduShareUser(data.user, {
    authSource: "edushare_sso",
    accessToken: data?.access_token,
  });
}

module.exports = {
  parseCookies,
  getSessionUser,
  signSession,
  makeSessionCookieHeader,
  makeClearSessionCookieHeader,
  checkLocalAdminCredentials,
  authenticateWithEduShare,
  verifyEduShareSso,
  deriveSsoUrl,
  DEFAULT_ADMIN_EMAIL,
};
