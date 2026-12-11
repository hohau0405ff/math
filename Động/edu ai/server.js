const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { createStoreManager, PROVIDER_DEFAULTS } = require("./lib/store");
const { createRedisManager } = require("./lib/redis");
const { createMariaDbManager } = require("./lib/mariadb");
const { createChatRepo } = require("./lib/chatRepo");
const {
  parseCookies,
  getSessionUser,
  signSession,
  makeSessionCookieHeader,
  makeClearSessionCookieHeader,
  checkLocalAdminCredentials,
  authenticateWithEduShare,
  verifyEduShareSso,
  deriveSsoUrl,
} = require("./lib/auth");

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const DIST_DIR = path.join(__dirname, "dist");
const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_BODY_BYTES = 20 * 1024 * 1024; // 20 MB

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function sendJson(res, statusCode, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Dữ liệu gửi lên vượt quá giới hạn 20MB."), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error("JSON không hợp lệ."), { statusCode: 400 }));
      }
    });

    req.on("error", (err) => {
      reject(Object.assign(err, { statusCode: 400 }));
    });
  });
}

function normalizeProvider(raw) {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "gemini";
  return ["gemini", "openai", "anthropic"].includes(val) ? val : null;
}

function normalizeBaseUrl(provider, rawBaseUrl) {
  const candidate =
    typeof rawBaseUrl === "string" && rawBaseUrl.trim()
      ? rawBaseUrl.trim()
      : PROVIDER_DEFAULTS[provider];
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw Object.assign(new Error("Base URL không hợp lệ."), { statusCode: 400 });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw Object.assign(new Error("Base URL phải dùng http:// hoặc https://."), { statusCode: 400 });
  }
  return candidate.replace(/\/+$/, "");
}

function resolveAuthHeaders(provider, apiKey) {
  const trimmed = typeof apiKey === "string" ? apiKey.trim() : "";
  if (provider === "gemini") {
    return trimmed ? { "x-goog-api-key": trimmed } : {};
  }
  if (provider === "openai") {
    return trimmed ? { Authorization: `Bearer ${trimmed}` } : {};
  }
  if (provider === "anthropic") {
    return {
      ...(trimmed ? { "x-api-key": trimmed } : {}),
      "anthropic-version": "2023-06-01",
    };
  }
  return {};
}

function buildUpstreamUrl(provider, baseUrl, action, { model = "", stream = false } = {}) {
  if (provider === "gemini") {
    if (action === "models") return `${baseUrl}/models`;
    const cleanModel = String(model || "gemini-3.8-flash").trim().replace(/^models\//, "");
    if (!/^[a-zA-Z0-9._-]+$/.test(cleanModel)) {
      throw Object.assign(new Error("Tên model Gemini không hợp lệ."), { statusCode: 400 });
    }
    const method = stream ? "streamGenerateContent?alt=sse" : "generateContent";
    return `${baseUrl}/models/${encodeURIComponent(cleanModel)}:${method}`;
  }
  if (provider === "openai") {
    if (action === "models") {
      return baseUrl.endsWith("/models") ? baseUrl : `${baseUrl}/models`;
    }
    return baseUrl.endsWith("/chat/completions") ? baseUrl : `${baseUrl}/chat/completions`;
  }
  if (provider === "anthropic") {
    if (action === "models") {
      return baseUrl.endsWith("/models") ? baseUrl : `${baseUrl}/models`;
    }
    return baseUrl.endsWith("/messages") ? baseUrl : `${baseUrl}/messages`;
  }
  throw Object.assign(new Error("Provider không được hỗ trợ."), { statusCode: 400 });
}

function parseUpstreamErrorMessage(data, status) {
  if (!data) return `API trả về lỗi ${status}`;
  if (typeof data.error === "string") return data.error;
  if (data.error?.message) return data.error.message;
  if (data.detail) return data.detail;
  if (data.message) return data.message;
  return `API trả về lỗi ${status}`;
}

async function fetchModelsFromUpstream(provider, baseUrl, apiKey) {
  const normalizedBase = normalizeBaseUrl(provider, baseUrl);
  const targetUrl = buildUpstreamUrl(provider, normalizedBase, "models");
  const headers = resolveAuthHeaders(provider, apiKey);

  const upstream = await fetch(targetUrl, { method: "GET", headers });
  const data = await upstream.json();
  if (!upstream.ok) {
    throw Object.assign(new Error(parseUpstreamErrorMessage(data, upstream.status)), {
      statusCode: upstream.status,
      details: data,
    });
  }

  if (provider === "gemini") {
    return (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent")
      )
      .map((m) => ({
        id: (m.name || "").replace(/^models\//, ""),
        displayName: m.displayName || m.name,
      }));
  }
  if (provider === "openai") {
    const list = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : [];
    return list
      .map((m) => ({ id: m.id || m.name, displayName: m.id || m.name }))
      .filter((m) => Boolean(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
  if (provider === "anthropic") {
    const list = Array.isArray(data.data) ? data.data : [];
    return list
      .map((m) => ({ id: m.id, displayName: m.display_name || m.id }))
      .filter((m) => Boolean(m.id));
  }
  return [];
}

function resolveChatOwner(req, sessionUser) {
  if (sessionUser?.id) {
    return { ownerId: sessionUser.id, isGuest: false, setCookieHeader: null };
  }
  const cookies = parseCookies(req);
  if (cookies.giasu_guest_id && /^[a-zA-Z0-9_-]{8,64}$/.test(cookies.giasu_guest_id)) {
    return { ownerId: cookies.giasu_guest_id, isGuest: true, setCookieHeader: null };
  }
  const guestId = `guest_${crypto.randomBytes(8).toString("hex")}`;
  return {
    ownerId: guestId,
    isGuest: true,
    setCookieHeader: `giasu_guest_id=${guestId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`,
  };
}

function createServer(options = {}) {
  const redis = options.redis || createRedisManager(options.redisOptions);
  const db = options.db || createMariaDbManager(options.dbOptions);
  const storeManager = createStoreManager(options.dataDir, db);
  const chatRepo = createChatRepo({ redis, db });

  async function initServices() {
    await Promise.all([redis.init(), db.init()]);
    await storeManager.init();
  }

  function getStaticRoot() {
    const distIndex = path.join(DIST_DIR, "index.html");
    if (fs.existsSync(distIndex)) return DIST_DIR;
    return PUBLIC_DIR;
  }

  function serveStatic(reqPath, res) {
    const staticRoot = getStaticRoot();
    const cleanPath = reqPath === "/" ? "/index.html" : reqPath;
    let decoded;
    try {
      decoded = decodeURIComponent(cleanPath);
    } catch {
      res.writeHead(400);
      res.end("Bad Request");
      return;
    }

    const resolved = path.resolve(staticRoot, `.${decoded}`);
    if (resolved !== staticRoot && !resolved.startsWith(staticRoot + path.sep)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    fs.stat(resolved, (err, stat) => {
      let targetFile = resolved;
      if (err || !stat.isFile()) {
        // SPA fallback for client routes without file extensions
        if (!path.extname(decoded)) {
          targetFile = path.join(staticRoot, "index.html");
          if (!fs.existsSync(targetFile)) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Not Found");
            return;
          }
        } else {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not Found");
          return;
        }
      }

      const ext = path.extname(targetFile).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(targetFile).pipe(res);
    });
  }

  function requireAdmin(req, res) {
    const store = storeManager.getStore();
    const user = getSessionUser(req, store.sessionSecret);
    if (!user) {
      sendJson(res, 401, { error: "Vui lòng đăng nhập để truy cập trang quản trị." });
      return null;
    }
    if (!user.isAdmin) {
      sendJson(res, 403, { error: "Tài khoản này không có quyền Quản trị viên (Admin)." });
      return null;
    }
    return user;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;
    const store = storeManager.getStore();
    const sessionUser = getSessionUser(req, store.sessionSecret);

    // Health check
    if (req.method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        uiMode: getStaticRoot() === DIST_DIR ? "react-dist" : "public-fallback",
        supportedProviders: ["gemini", "openai", "anthropic"],
        edushareAuthConfigured: Boolean(store.auth.edushareAuthUrl),
        redis: redis.getStatus(),
        mariadb: db.getStatus(),
      });
      return;
    }

    // Auth endpoints
    if (req.method === "GET" && pathname === "/api/auth/me") {
      sendJson(res, 200, {
        user: sessionUser,
        authConfig: {
          allowGuest: Boolean(store.auth.allowGuest),
          edushareAuthUrl: store.auth.edushareAuthUrl,
        },
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/auth/login") {
      try {
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim();
        const password = String(body.password || "");
        const customUrl = typeof body.edushareUrl === "string" ? body.edushareUrl.trim() : "";

        if (!email || !password) {
          sendJson(res, 400, { detail: "Vui lòng nhập đầy đủ Email và mật khẩu." });
          return;
        }

        // Check local admin fallback first if matching admin credentials
        let user = checkLocalAdminCredentials(email, password);
        if (!user) {
          const authUrl = customUrl || store.auth.edushareAuthUrl;
          user = await authenticateWithEduShare({ email, password, authUrl });
        }

        const token = signSession(user, store.sessionSecret);
        sendJson(
          res,
          200,
          { status: "success", user },
          { "Set-Cookie": makeSessionCookieHeader(token) }
        );
      } catch (err) {
        sendJson(res, err.statusCode || 401, {
          detail: err.message,
          error: err.message,
        });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/auth/sso") {
      try {
        const body = await readJsonBody(req);
        const ssoToken = String(body.token || "").trim();
        if (!ssoToken) {
          sendJson(res, 400, { detail: "Thiếu sso_token." });
          return;
        }
        const ssoUrl = deriveSsoUrl(store.auth.edushareAuthUrl, store.auth.edushareSsoUrl);
        const user = await verifyEduShareSso({ token: ssoToken, ssoUrl });
        const sessionToken = signSession(user, store.sessionSecret);
        sendJson(
          res,
          200,
          { status: "success", user },
          { "Set-Cookie": makeSessionCookieHeader(sessionToken) }
        );
      } catch (err) {
        sendJson(res, err.statusCode || 401, { detail: err.message, error: err.message });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/auth/logout") {
      sendJson(
        res,
        200,
        { ok: true },
        { "Set-Cookie": makeClearSessionCookieHeader() }
      );
      return;
    }

    // Public configuration for chat UI (no secret API keys leaked)
    if (req.method === "GET" && pathname === "/api/config/public") {
      sendJson(res, 200, {
        profiles: storeManager.getPublicProfiles(),
        ai: store.ai,
        auth: {
          allowGuest: Boolean(store.auth.allowGuest),
          allowUserCustomKey: Boolean(store.auth.allowUserCustomKey),
          edushareAuthUrl: store.auth.edushareAuthUrl,
        },
      });
      return;
    }

    // Public model list endpoint (by profileId OR BYOK)
    if (req.method === "GET" && pathname === "/api/models") {
      const profileId = url.searchParams.get("profileId");
      let provider;
      let baseUrl;
      let apiKey;

      if (profileId) {
        const prof = storeManager.getProfileById(profileId);
        if (!prof || (!prof.enabled && !sessionUser?.isAdmin)) {
          sendJson(res, 404, { error: "Không tìm thấy API profile." });
          return;
        }
        provider = prof.provider;
        baseUrl = prof.baseUrl;
        apiKey = prof.apiKey;
      } else {
        provider = normalizeProvider(url.searchParams.get("provider") || "gemini");
        if (!provider) {
          sendJson(res, 400, { error: "Provider không hợp lệ." });
          return;
        }
        baseUrl = url.searchParams.get("baseUrl");
        apiKey = req.headers["x-custom-api-key"] || "";
      }

      try {
        const models = await fetchModelsFromUpstream(provider, baseUrl, apiKey);
        sendJson(res, 200, { models });
      } catch (err) {
        sendJson(res, err.statusCode || 502, { error: err.message });
      }
      return;
    }

    // Generate endpoint (supports server-managed profileId OR BYOK if allowed)
    if (req.method === "POST" && pathname === "/api/generate") {
      if (!store.auth.allowGuest && !sessionUser) {
        sendJson(res, 401, { error: "Vui lòng đăng nhập tài khoản EduShare để sử dụng." });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
        return;
      }

      if (!body.payload || typeof body.payload !== "object") {
        sendJson(res, 400, { error: "Thiếu payload gửi tới API." });
        return;
      }

      const customKey = typeof req.headers["x-custom-api-key"] === "string"
        ? req.headers["x-custom-api-key"].trim()
        : "";

      let provider;
      let baseUrl;
      let apiKey;
      let model = String(body.model || "").trim();
      let profileId = body.profileId ? String(body.profileId) : "";

      if (profileId && !customKey) {
        const prof = storeManager.getProfileById(profileId);
        if (!prof || !prof.enabled) {
          sendJson(res, 404, { error: "API Profile không tồn tại hoặc đang bị tắt bởi Admin." });
          return;
        }
        provider = prof.provider;
        baseUrl = prof.baseUrl;
        apiKey = prof.apiKey;
        if (!model) model = prof.defaultModel;
      } else {
        if (customKey && !store.auth.allowUserCustomKey && !sessionUser?.isAdmin) {
          sendJson(res, 403, { error: "Admin đã tắt tính năng tự nhập API Key cá nhân." });
          return;
        }
        provider = normalizeProvider(body.provider || "gemini");
        if (!provider) {
          sendJson(res, 400, { error: "Provider không hợp lệ." });
          return;
        }
        baseUrl = body.baseUrl || PROVIDER_DEFAULTS[provider];
        if (customKey) {
          apiKey = customKey;
          profileId = "byok";
        } else {
          // Fallback to default enabled profile for that provider
          const fallbackProf =
            store.profiles.find((p) => p.enabled && p.provider === provider && p.isDefault) ||
            store.profiles.find((p) => p.enabled && p.provider === provider);
          if (!fallbackProf) {
            sendJson(res, 400, { error: `Chưa có API Profile nào được bật cho ${provider}.` });
            return;
          }
          profileId = fallbackProf.id;
          baseUrl = fallbackProf.baseUrl;
          apiKey = fallbackProf.apiKey;
          if (!model) model = fallbackProf.defaultModel;
        }
      }

      const useStream = Boolean(body.stream);
      let endpoint;
      try {
        const normalizedBase = normalizeBaseUrl(provider, baseUrl);
        endpoint = buildUpstreamUrl(provider, normalizedBase, "generate", {
          model,
          stream: useStream,
        });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
        return;
      }

      const startedAt = Date.now();
      const headers = {
        "Content-Type": "application/json",
        ...resolveAuthHeaders(provider, apiKey),
      };

      try {
        const upstream = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(body.payload),
        });

        if (!upstream.ok) {
          const errorText = await upstream.text();
          let parsed;
          try {
            parsed = JSON.parse(errorText);
          } catch {
            parsed = { raw: errorText };
          }
          const errMsg = parseUpstreamErrorMessage(parsed, upstream.status);
          storeManager.recordUsage({
            user: sessionUser,
            profileId,
            provider,
            model,
            status: "error",
            durationMs: Date.now() - startedAt,
            error: errMsg,
          });
          sendJson(res, upstream.status, { error: errMsg, details: parsed });
          return;
        }

        const contentType = upstream.headers.get("content-type") || "";
        if (useStream && upstream.body && contentType.includes("text/event-stream")) {
          res.writeHead(200, {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
          });

          const reader = upstream.body.getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              res.write(Buffer.from(value));
            }
          } finally {
            res.end();
            storeManager.recordUsage({
              user: sessionUser,
              profileId,
              provider,
              model,
              status: "ok",
              durationMs: Date.now() - startedAt,
            });
          }
          return;
        }

        const resultText = await upstream.text();
        storeManager.recordUsage({
          user: sessionUser,
          profileId,
          provider,
          model,
          status: "ok",
          durationMs: Date.now() - startedAt,
        });
        res.writeHead(200, {
          "Content-Type": contentType || "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.end(resultText);
      } catch (err) {
        storeManager.recordUsage({
          user: sessionUser,
          profileId,
          provider,
          model,
          status: "error",
          durationMs: Date.now() - startedAt,
          error: err.message,
        });
        if (!res.headersSent) {
          sendJson(res, 502, {
            error: `Không thể kết nối tới ${provider} API: ${err.message}`,
          });
        } else {
          res.end();
        }
      }
      return;
    }

    // ==================== CHATS (REDIS RAM + MARIADB) ====================
    if (pathname === "/api/chats" || pathname.startsWith("/api/chats/")) {
      if (!store.auth.allowGuest && !sessionUser) {
        sendJson(res, 401, { error: "Vui lòng đăng nhập để sử dụng lịch sử trò chuyện." });
        return;
      }

      const { ownerId, isGuest, setCookieHeader } = resolveChatOwner(req, sessionUser);
      const extraHeaders = setCookieHeader ? { "Set-Cookie": setCookieHeader } : {};

      if (req.method === "GET" && pathname === "/api/chats") {
        try {
          const chats = await chatRepo.listChats(ownerId, { isGuest });
          sendJson(res, 200, {
            chats,
            storage: {
              redis: redis.getStatus(),
              mariadb: db.getStatus(),
            },
          }, extraHeaders);
        } catch (err) {
          sendJson(res, 500, { error: `Không thể tải danh sách trò chuyện: ${err.message}` });
        }
        return;
      }

      if (req.method === "POST" && pathname === "/api/chats") {
        try {
          const body = await readJsonBody(req);
          if (!body || !body.id) {
            sendJson(res, 400, { error: "Thiếu chat.id" });
            return;
          }
          const saved = await chatRepo.saveChat(ownerId, body, { isGuest });
          sendJson(res, 200, { chat: saved }, extraHeaders);
        } catch (err) {
          sendJson(res, err.statusCode || 500, { error: `Không thể lưu trò chuyện: ${err.message}` });
        }
        return;
      }

      if (req.method === "DELETE" && pathname === "/api/chats") {
        try {
          await chatRepo.clearChats(ownerId, { isGuest });
          sendJson(res, 200, { ok: true }, extraHeaders);
        } catch (err) {
          sendJson(res, 500, { error: err.message });
        }
        return;
      }

      const chatIdMatch = pathname.match(/^\/api\/chats\/([^/]+)$/);
      if (chatIdMatch) {
        const chatId = decodeURIComponent(chatIdMatch[1]);
        if (req.method === "GET") {
          try {
            const chat = await chatRepo.getChat(ownerId, chatId, { isGuest });
            if (!chat) {
              sendJson(res, 404, { error: "Không tìm thấy cuộc trò chuyện." }, extraHeaders);
              return;
            }
            sendJson(res, 200, { chat }, extraHeaders);
          } catch (err) {
            sendJson(res, 500, { error: err.message });
          }
          return;
        }
        if (req.method === "DELETE") {
          try {
            await chatRepo.deleteChat(ownerId, chatId, { isGuest });
            sendJson(res, 200, { ok: true }, extraHeaders);
          } catch (err) {
            sendJson(res, 500, { error: err.message });
          }
          return;
        }
      }

      sendJson(res, 405, { error: "Method Not Allowed" });
      return;
    }

    // ==================== ADMIN API ROUTES ====================
    if (pathname.startsWith("/api/admin")) {
      const adminUser = requireAdmin(req, res);
      if (!adminUser) return;

      if (req.method === "GET" && pathname === "/api/admin/state") {
        sendJson(res, 200, {
          profiles: storeManager.getAdminProfiles(),
          auth: store.auth,
          ai: store.ai,
          stats: store.stats,
          logs: store.logs,
          defaultSystemPrompt: storeManager.DEFAULT_SYSTEM_PROMPT,
          infrastructure: {
            redis: redis.getStatus(),
            mariadb: db.getStatus(),
          },
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/admin/profiles") {
        try {
          const body = await readJsonBody(req);
          const saved = await storeManager.upsertProfile(body);
          sendJson(res, 200, {
            profile: storeManager.getAdminProfiles().find((p) => p.id === saved.id),
            profiles: storeManager.getAdminProfiles(),
          });
        } catch (err) {
          sendJson(res, err.statusCode || 400, { error: err.message });
        }
        return;
      }

      const deleteMatch = pathname.match(/^\/api\/admin\/profiles\/([^/]+)$/);
      if (req.method === "DELETE" && deleteMatch) {
        const id = decodeURIComponent(deleteMatch[1]);
        const ok = await storeManager.deleteProfile(id);
        if (!ok) {
          sendJson(res, 404, { error: "Không tìm thấy profile để xóa." });
          return;
        }
        sendJson(res, 200, { ok: true, profiles: storeManager.getAdminProfiles() });
        return;
      }

      const testMatch = pathname.match(/^\/api\/admin\/profiles\/([^/]+)\/test$/);
      if (req.method === "POST" && testMatch) {
        const id = decodeURIComponent(testMatch[1]);
        const prof = storeManager.getProfileById(id);
        if (!prof) {
          sendJson(res, 404, { error: "Không tìm thấy profile." });
          return;
        }
        try {
          const models = await fetchModelsFromUpstream(prof.provider, prof.baseUrl, prof.apiKey);
          if (models.length > 0) {
            const ids = models.map((m) => m.id);
            prof.models = Array.from(new Set([prof.defaultModel, ...ids])).slice(0, 50);
            if (db.isReady()) {
              await db.upsertProfile(prof);
            }
            storeManager.persist();
          }
          sendJson(res, 200, {
            ok: true,
            modelCount: models.length,
            models,
            profiles: storeManager.getAdminProfiles(),
          });
        } catch (err) {
          sendJson(res, err.statusCode || 502, { ok: false, error: err.message });
        }
        return;
      }

      if (req.method === "PUT" && pathname === "/api/admin/settings") {
        try {
          const body = await readJsonBody(req);
          if (body.auth && typeof body.auth === "object") {
            if (typeof body.auth.edushareAuthUrl === "string") {
              store.auth.edushareAuthUrl = body.auth.edushareAuthUrl.trim();
            }
            if (typeof body.auth.edushareSsoUrl === "string") {
              store.auth.edushareSsoUrl = body.auth.edushareSsoUrl.trim();
            }
            if (typeof body.auth.allowGuest === "boolean") {
              store.auth.allowGuest = body.auth.allowGuest;
            }
            if (typeof body.auth.allowUserCustomKey === "boolean") {
              store.auth.allowUserCustomKey = body.auth.allowUserCustomKey;
            }
          }
          if (body.ai && typeof body.ai === "object") {
            if (typeof body.ai.temperature === "number") {
              store.ai.temperature = Math.min(1, Math.max(0, body.ai.temperature));
            }
            if (typeof body.ai.maxTokens === "number") {
              store.ai.maxTokens = Math.min(32768, Math.max(256, body.ai.maxTokens));
            }
            if (typeof body.ai.systemPrompt === "string") {
              store.ai.systemPrompt =
                body.ai.systemPrompt.trim() || storeManager.DEFAULT_SYSTEM_PROMPT;
            }
          }
          await storeManager.saveSettings();
          sendJson(res, 200, { ok: true, auth: store.auth, ai: store.ai });
        } catch (err) {
          sendJson(res, err.statusCode || 400, { error: err.message });
        }
        return;
      }

      if (req.method === "POST" && pathname === "/api/admin/test-edushare") {
        try {
          const body = await readJsonBody(req);
          const testUrl = String(body.edushareAuthUrl || store.auth.edushareAuthUrl || "").trim();
          const parsed = new URL(testUrl);
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          try {
            const probe = await fetch(parsed.toString(), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({}),
              signal: controller.signal,
            });
            clearTimeout(timer);
            sendJson(res, 200, {
              ok: true,
              status: probe.status,
              message: `Máy chủ EduShare phản hồi (HTTP ${probe.status}). Kết nối sẵn sàng!`,
            });
          } catch (err) {
            clearTimeout(timer);
            sendJson(res, 502, {
              ok: false,
              error: `Không thể kết nối tới ${testUrl}: ${err.message}`,
            });
          }
        } catch (err) {
          sendJson(res, 400, { ok: false, error: `URL không hợp lệ: ${err.message}` });
        }
        return;
      }

      if (req.method === "DELETE" && pathname === "/api/admin/logs") {
        await storeManager.clearLogs();
        sendJson(res, 200, { ok: true, stats: store.stats, logs: store.logs });
        return;
      }

      sendJson(res, 404, { error: "Admin endpoint không tồn tại." });
      return;
    }

    // Static assets / SPA
    if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(pathname, res);
      return;
    }

    sendJson(res, 405, { error: "Method Not Allowed" });
  });

  return { server, storeManager, redis, db, chatRepo, initServices };
}

function getLanUrls(port) {
  const urls = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const info of entries || []) {
      if (info.family === "IPv4" && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

if (require.main === module) {
  const { server, redis, db, initServices } = createServer();
  initServices()
    .then(() => {
      server.listen(PORT, HOST, () => {
        const rStatus = redis.getStatus();
        const mStatus = db.getStatus();
        console.log("==================================================");
        console.log("  Gia Su AI - EduShare + Redis + MariaDB Server");
        console.log(`  May tinh : http://localhost:${PORT}`);
        for (const lanUrl of getLanUrls(PORT)) {
          console.log(`  Dien thoai (cung Wi-Fi): ${lanUrl}`);
        }
        console.log(`  Redis RAM: ${rStatus.mode} (${rStatus.url})`);
        console.log(`  MariaDB  : ${mStatus.mode} (${mStatus.host})`);
        console.log("==================================================");
      });
    })
    .catch((err) => {
      console.error("Loi khoi dong server:", err);
      process.exit(1);
    });
}

module.exports = {
  createServer,
  buildUpstreamUrl,
  resolveAuthHeaders,
  normalizeBaseUrl,
};
