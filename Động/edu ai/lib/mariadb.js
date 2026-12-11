function createMariaDbManager(options = {}) {
  const host = options.host ?? process.env.MARIADB_HOST ?? "";
  const port = Number(options.port ?? process.env.MARIADB_PORT ?? 3306);
  const user = options.user ?? process.env.MARIADB_USER ?? "giasu";
  const password = options.password ?? process.env.MARIADB_PASSWORD ?? "giasu123";
  const database = options.database ?? process.env.MARIADB_DATABASE ?? "giasu_ai";

  let pool = null;
  let connected = false;
  let lastError = "";

  async function ensureSchema() {
    if (!pool) return;

    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        setting_key VARCHAR(64) PRIMARY KEY,
        setting_value LONGTEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS api_profiles (
        id VARCHAR(64) PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        provider VARCHAR(32) NOT NULL,
        base_url VARCHAR(500) NOT NULL,
        api_key TEXT NOT NULL,
        default_model VARCHAR(150) NOT NULL,
        models_json LONGTEXT NOT NULL,
        enabled TINYINT(1) NOT NULL DEFAULT 1,
        is_default TINYINT(1) NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id VARCHAR(64) PRIMARY KEY,
        owner_id VARCHAR(128) NOT NULL,
        title VARCHAR(255) NOT NULL,
        subject VARCHAR(64) NOT NULL DEFAULT 'Tự động',
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        INDEX idx_conv_owner_updated (owner_id, updated_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id VARCHAR(64) PRIMARY KEY,
        conversation_id VARCHAR(64) NOT NULL,
        role VARCHAR(20) NOT NULL,
        content LONGTEXT NOT NULL,
        images_json LONGTEXT NULL,
        subject VARCHAR(64) NULL,
        model_label VARCHAR(160) NULL,
        error_text TEXT NULL,
        seq INT NOT NULL,
        created_at BIGINT NOT NULL,
        INDEX idx_msg_conv_seq (conversation_id, seq),
        CONSTRAINT fk_msg_conv FOREIGN KEY (conversation_id)
          REFERENCES conversations(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS usage_logs (
        id VARCHAR(64) PRIMARY KEY,
        created_at BIGINT NOT NULL,
        user_id VARCHAR(128) NULL,
        user_email VARCHAR(190) NULL,
        user_name VARCHAR(190) NULL,
        profile_id VARCHAR(64) NULL,
        provider VARCHAR(32) NOT NULL,
        model VARCHAR(150) NOT NULL,
        status VARCHAR(16) NOT NULL,
        duration_ms INT NOT NULL DEFAULT 0,
        error_text TEXT NULL,
        INDEX idx_logs_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  async function init() {
    if (!host) {
      return getStatus();
    }

    let mysql;
    try {
      mysql = require("mysql2/promise");
    } catch {
      lastError = "Chưa cài gói npm 'mysql2'; đang dùng tệp JSON dự phòng.";
      return getStatus();
    }

    try {
      pool = mysql.createPool({
        host,
        port,
        user,
        password,
        database,
        waitForConnections: true,
        connectionLimit: 10,
        charset: "utf8mb4",
      });

      await pool.query("SELECT 1");
      await ensureSchema();
      connected = true;
      lastError = "";
    } catch (err) {
      connected = false;
      lastError = err.message;
      try {
        await pool?.end();
      } catch {
        // ignore
      }
      pool = null;
    }

    return getStatus();
  }

  function isReady() {
    return Boolean(pool && connected);
  }

  function getStatus() {
    return {
      configured: Boolean(host),
      mode: isReady() ? "mariadb" : "json-fallback",
      connected: isReady(),
      host: host ? `${host}:${port}/${database}` : "local://data/store.json",
      error: lastError,
    };
  }

  // Settings & Profiles
  async function loadSystemState() {
    if (!isReady()) return null;
    const [settingsRows] = await pool.query("SELECT setting_key, setting_value FROM app_settings");
    const [profileRows] = await pool.query("SELECT * FROM api_profiles ORDER BY is_default DESC, name ASC");
    const [logRows] = await pool.query("SELECT * FROM usage_logs ORDER BY created_at DESC LIMIT 200");
    const [statRows] = await pool.query(`
      SELECT
        COUNT(*) AS totalRequests,
        SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS successCount,
        SUM(CASE WHEN status <> 'ok' THEN 1 ELSE 0 END) AS errorCount
      FROM usage_logs
    `);

    const settingsMap = {};
    for (const row of settingsRows) {
      try {
        settingsMap[row.setting_key] = JSON.parse(row.setting_value);
      } catch {
        // ignore malformed row
      }
    }

    const profiles = profileRows.map((r) => ({
      id: r.id,
      name: r.name,
      provider: r.provider,
      baseUrl: r.base_url,
      apiKey: r.api_key,
      defaultModel: r.default_model,
      models: JSON.parse(r.models_json || "[]"),
      enabled: Boolean(r.enabled),
      isDefault: Boolean(r.is_default),
    }));

    const logs = logRows.map((r) => ({
      id: r.id,
      timestamp: Number(r.created_at),
      userId: r.user_id || "",
      userEmail: r.user_email || "guest",
      userName: r.user_name || "Khách",
      profileId: r.profile_id || "byok",
      provider: r.provider,
      model: r.model,
      status: r.status,
      durationMs: Number(r.duration_ms || 0),
      error: r.error_text || "",
    }));

    const statRow = statRows[0] || {};
    return {
      settingsMap,
      profiles,
      logs,
      stats: {
        totalRequests: Number(statRow.totalRequests || 0),
        successCount: Number(statRow.successCount || 0),
        errorCount: Number(statRow.errorCount || 0),
        byProfile: {},
      },
    };
  }

  async function saveSetting(key, value) {
    if (!isReady()) return;
    await pool.query(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [key, JSON.stringify(value)]
    );
  }

  async function upsertProfile(profile) {
    if (!isReady()) return;
    if (profile.isDefault) {
      await pool.query("UPDATE api_profiles SET is_default = 0");
    }
    await pool.query(
      `INSERT INTO api_profiles
         (id, name, provider, base_url, api_key, default_model, models_json, enabled, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         provider = VALUES(provider),
         base_url = VALUES(base_url),
         api_key = VALUES(api_key),
         default_model = VALUES(default_model),
         models_json = VALUES(models_json),
         enabled = VALUES(enabled),
         is_default = VALUES(is_default)`,
      [
        profile.id,
        profile.name,
        profile.provider,
        profile.baseUrl,
        profile.apiKey || "",
        profile.defaultModel,
        JSON.stringify(profile.models || []),
        profile.enabled ? 1 : 0,
        profile.isDefault ? 1 : 0,
      ]
    );
  }

  async function deleteProfile(id) {
    if (!isReady()) return;
    await pool.query("DELETE FROM api_profiles WHERE id = ?", [id]);
  }

  async function insertUsageLog(entry) {
    if (!isReady()) return;
    await pool.query(
      `INSERT INTO usage_logs
         (id, created_at, user_id, user_email, user_name, profile_id, provider, model, status, duration_ms, error_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.timestamp,
        entry.userId || null,
        entry.userEmail || "guest",
        entry.userName || "Khách",
        entry.profileId || "byok",
        entry.provider,
        entry.model,
        entry.status,
        entry.durationMs || 0,
        entry.error || null,
      ]
    );
  }

  async function clearUsageLogs() {
    if (!isReady()) return;
    await pool.query("DELETE FROM usage_logs");
  }

  // Conversations & Messages CRUD
  async function listConversations(ownerId) {
    if (!isReady()) return null;
    const [rows] = await pool.query(
      `SELECT id, owner_id, title, subject, created_at, updated_at
       FROM conversations
       WHERE owner_id = ?
       ORDER BY updated_at DESC
       LIMIT 100`,
      [ownerId]
    );
    return rows.map((r) => ({
      id: r.id,
      ownerId: r.owner_id,
      title: r.title,
      subject: r.subject,
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      isTemporary: false,
    }));
  }

  async function getConversation(ownerId, conversationId) {
    if (!isReady()) return null;
    const [convRows] = await pool.query(
      `SELECT id, owner_id, title, subject, created_at, updated_at
       FROM conversations
       WHERE id = ? AND owner_id = ?
       LIMIT 1`,
      [conversationId, ownerId]
    );
    if (convRows.length === 0) return null;

    const conv = convRows[0];
    const [msgRows] = await pool.query(
      `SELECT id, role, content, images_json, subject, model_label, error_text, seq, created_at
       FROM messages
       WHERE conversation_id = ?
       ORDER BY seq ASC`,
      [conversationId]
    );

    return {
      id: conv.id,
      ownerId: conv.owner_id,
      title: conv.title,
      subject: conv.subject,
      createdAt: Number(conv.created_at),
      updatedAt: Number(conv.updated_at),
      isTemporary: false,
      messages: msgRows.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.content,
        images: m.images_json ? JSON.parse(m.images_json) : [],
        subject: m.subject || "Tự động",
        modelLabel: m.model_label || "",
        error: m.error_text || null,
      })),
    };
  }

  async function saveConversation(ownerId, chat) {
    if (!isReady()) return;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const now = Date.now();
      const createdAt = Number(chat.createdAt || chat.updatedAt || now);
      const updatedAt = Number(chat.updatedAt || now);

      await conn.query(
        `INSERT INTO conversations (id, owner_id, title, subject, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           subject = VALUES(subject),
           updated_at = VALUES(updated_at)`,
        [
          chat.id,
          ownerId,
          String(chat.title || "Bài tập mới").slice(0, 255),
          String(chat.subject || "Tự động").slice(0, 64),
          createdAt,
          updatedAt,
        ]
      );

      await conn.query("DELETE FROM messages WHERE conversation_id = ?", [chat.id]);

      const msgs = Array.isArray(chat.messages) ? chat.messages : [];
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        await conn.query(
          `INSERT INTO messages
             (id, conversation_id, role, content, images_json, subject, model_label, error_text, seq, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            m.id,
            chat.id,
            m.role,
            m.text || "",
            Array.isArray(m.images) && m.images.length > 0 ? JSON.stringify(m.images) : null,
            m.subject || null,
            m.modelLabel || null,
            m.error || null,
            i,
            now,
          ]
        );
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async function deleteConversation(ownerId, conversationId) {
    if (!isReady()) return;
    await pool.query("DELETE FROM conversations WHERE id = ? AND owner_id = ?", [
      conversationId,
      ownerId,
    ]);
  }

  async function clearConversations(ownerId) {
    if (!isReady()) return;
    await pool.query("DELETE FROM conversations WHERE owner_id = ?", [ownerId]);
  }

  async function close() {
    if (pool) {
      await pool.end();
      pool = null;
      connected = false;
    }
  }

  return {
    init,
    isReady,
    getStatus,
    loadSystemState,
    saveSetting,
    upsertProfile,
    deleteProfile,
    insertUsageLog,
    clearUsageLogs,
    listConversations,
    getConversation,
    saveConversation,
    deleteConversation,
    clearConversations,
    close,
  };
}

module.exports = { createMariaDbManager };
