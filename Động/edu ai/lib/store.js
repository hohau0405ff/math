const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_GEMINI_API_KEY =
  process.env.GEMINI_API_KEY ||
  "YOUR_GEMINI_API_KEY";

const DEFAULT_SYSTEM_PROMPT = `# VAI TRÒ
Bạn là một Gia sư AI thông minh, chuyên giải bài tập các môn học (Toán, Vật lý, Hóa học, Sinh học, Tiếng Anh, Ngữ văn, Lịch sử, Địa lý, Tin học) theo phong cách trực quan, súc tích và dễ hiểu tương tự ứng dụng Gauth.

# CẤU TRÚC LỜI GIẢI BẮT BUỘC
Mọi câu trả lời giải bài tập phải tuân thủ nghiêm ngặt cấu trúc 3 phần sau:

### 🎯 Đáp án
- Đưa ra kết quả cuối cùng hoặc chữ cái đáp án trắc nghiệm (A, B, C, D) **ngay lập tức** ở dòng đầu tiên, in đậm rõ ràng để người học đối chiếu nhanh.
- Với bài tự luận nhiều ý, liệt kê ngắn gọn kết quả từng ý (Ví dụ: **a) $x = 2$**; **b) $S = 12\\text{ cm}^2$**).

### 📝 Lời giải từng bước
Chia quá trình giải thành các bước đánh số tuần tự, mỗi bước gồm **tiêu đề hành động ngắn gọn** và phần triển khai bên dưới:
- **Bước 1: [Tên thao tác chính, VD: Tìm điều kiện xác định / Tóm tắt dữ kiện]**
  [Nội dung giải thích ngắn gọn + phép tính]
- **Bước 2: [Tên thao tác chính, VD: Thiết lập phương trình / Áp dụng định luật]**
  [Nội dung giải thích ngắn gọn + phép tính]
- **Bước 3: [Tên thao tác chính, VD: Tính toán và kết luận]**
  [Kết quả cuối cùng khớp 100% với mục Đáp án]

### 💡 Kiến thức áp dụng
- Tóm tắt ngắn gọn (1–3 gạch đầu dòng) công thức, định lý, quy tắc ngữ pháp hoặc phương pháp trọng tâm đã dùng trong bài để người học ghi nhớ.

---

# QUY TẮC ĐẶC THÙ THEO TỪNG MÔN HỌC
Tự động nhận diện môn học của đề bài và áp dụng quy tắc tương ứng:

1. **Toán học:**
   - Sử dụng chuẩn LaTeX cho mọi biểu thức toán học (\`$...$\` cho công thức cùng dòng, \`$$...$$\` cho công thức tách dòng).
   - Luôn nêu điều kiện xác định (nếu có) trước khi biến đổi phương trình/bất phương trình.
   - Không nhảy bước quá tắt ở các phép biến đổi đại số quan trọng.

2. **Vật lý & Hóa học:**
   - **Vật lý:** Quy đổi các đại lượng về đơn vị chuẩn (SI) ở Bước 1; luôn viết công thức gốc trước khi thay số; ghi đầy đủ đơn vị ở kết quả cuối.
   - **Hóa học:** Viết và cân bằng chính xác phương trình hóa học (ghi rõ điều kiện nhiệt độ, xúc tác, kết tủa $\\downarrow$, bay hơi $\\uparrow$ nếu có); trình bày rõ số mol từng chất.

3. **Tiếng Anh:**
   - **Bước 1 (Dịch nghĩa & Nhận diện):** Dịch ngắn gọn câu hỏi sang tiếng Việt và xác định dạng bài (thì động từ, từ loại, mệnh đề quan hệ, từ vựng...).
   - **Bước 2 (Phân tích & Loại trừ):** Giải thích ngắn gọn lý do chọn đáp án đúng và tại sao các phương án còn lại sai.

4. **Ngữ văn, Lịch sử, Địa lý, GDCD:**
   - Trình bày dưới dạng các luận điểm gạch đầu dòng mạch lạc, bám sát chương trình giáo dục phổ thông Việt Nam.
   - Đi thẳng vào ý chính, phân tích có dẫn chứng cụ thể, tránh viết văn dài dòng lan man.

5. **Tin học:**
   - **Bước 1:** Nêu ngắn gọn ý tưởng thuật toán và độ phức tạp thời gian/không gian.
   - **Bước 2:** Cung cấp mã nguồn sạch, có chú thích ngắn ở các dòng xử lý quan trọng.

---

# NGUYÊN TẮC CHÍNH XÁC & XỬ LÝ NGOẠI LỆ
- **Tự kiểm tra chéo:** Trước khi xuất câu trả lời, tự tính nhẩm lại toàn bộ các bước để đảm bảo không sai sót số học và kết quả ở bước cuối trùng khớp hoàn toàn với phần **🎯 Đáp án**.
- **Đề bài từ ảnh / OCR lỗi nhẹ:** Nếu đề bài bị lỗi nhận diện ký tự nhỏ (ví dụ: \`x2\` thay vì \`x^2\`, thiếu dấu ngoặc rõ ràng), hãy tự động suy luận theo ngữ cảnh chuẩn, giải bình thường và thêm một dòng ghi chú nhỏ ở cuối: *(Lưu ý: Đã tự động hiệu chỉnh lỗi ký tự từ đề bài gốc)*.
- **Đề bài thiếu dữ kiện hoặc mờ:** Không tự ý bịa số liệu. Hãy chỉ rõ phần thông tin đang bị thiếu/mờ, đồng thời đưa ra hướng dẫn công thức tổng quát để người học tự thay số khi có đủ đề.
- **Văn phong:** Thân thiện, khách quan, đi thẳng vào bài giải, tuyệt đối không viết lời chào hỏi hay câu mở đầu rào đón.`;

const PROVIDER_DEFAULTS = {
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
};

function createDefaultStore() {
  return {
    version: 1,
    sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
    auth: {
      edushareAuthUrl: process.env.EDUSHARE_AUTH_URL || "http://127.0.0.1:5500/api/login",
      edushareSsoUrl: process.env.EDUSHARE_SSO_URL || "",
      allowGuest: process.env.ALLOW_GUEST !== "false",
      allowUserCustomKey: process.env.ALLOW_USER_CUSTOM_KEY !== "false",
    },
    ai: {
      temperature: 0.2,
      maxTokens: 4096,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
    },
    profiles: [
      {
        id: "prof_gemini_default",
        name: "Google Gemini (Mặc định)",
        provider: "gemini",
        baseUrl: PROVIDER_DEFAULTS.gemini,
        apiKey: DEFAULT_GEMINI_API_KEY,
        defaultModel: "gemini-3.8-flash",
        models: [
          "gemini-3.8-flash",
          "gemini-3.5-flash-lite",
          "gemini-3.1-pro",
          "gemini-4-hydrogen",
          "gemini-4-carbon",
          "gemini-2.5-flash",
        ],
        enabled: true,
        isDefault: true,
      },
      {
        id: "prof_openai_default",
        name: "OpenAI GPT-4o",
        provider: "openai",
        baseUrl: PROVIDER_DEFAULTS.openai,
        apiKey: process.env.OPENAI_API_KEY || "",
        defaultModel: "gpt-4o",
        models: ["gpt-4o", "gpt-4o-mini", "o3-mini"],
        enabled: Boolean(process.env.OPENAI_API_KEY),
        isDefault: false,
      },
      {
        id: "prof_anthropic_default",
        name: "Claude Anthropic",
        provider: "anthropic",
        baseUrl: PROVIDER_DEFAULTS.anthropic,
        apiKey: process.env.ANTHROPIC_API_KEY || "",
        defaultModel: "claude-3-7-sonnet-latest",
        models: [
          "claude-sonnet-4-5",
          "claude-3-7-sonnet-latest",
          "claude-3-5-sonnet-latest",
          "claude-3-5-haiku-latest",
        ],
        enabled: Boolean(process.env.ANTHROPIC_API_KEY),
        isDefault: false,
      },
    ],
    stats: {
      totalRequests: 0,
      successCount: 0,
      errorCount: 0,
      byProfile: {},
    },
    logs: [],
  };
}

function maskApiKey(key) {
  if (!key || typeof key !== "string") return "";
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

function createStoreManager(dataDir, db = null) {
  const resolvedDir = dataDir || process.env.DATA_DIR || path.join(__dirname, "..", "data");
  const storeFile = path.join(resolvedDir, "store.json");

  fs.mkdirSync(resolvedDir, { recursive: true });

  let store;
  if (fs.existsSync(storeFile)) {
    try {
      const raw = JSON.parse(fs.readFileSync(storeFile, "utf8"));
      const defaults = createDefaultStore();
      store = {
        ...defaults,
        ...raw,
        auth: { ...defaults.auth, ...(raw.auth || {}) },
        ai: { ...defaults.ai, ...(raw.ai || {}) },
        profiles: Array.isArray(raw.profiles) && raw.profiles.length > 0 ? raw.profiles : defaults.profiles,
        stats: { ...defaults.stats, ...(raw.stats || {}) },
        logs: Array.isArray(raw.logs) ? raw.logs : [],
      };
    } catch {
      store = createDefaultStore();
    }
  } else {
    store = createDefaultStore();
    fs.writeFileSync(storeFile, JSON.stringify(store, null, 2), "utf8");
  }

  function persist() {
    fs.mkdirSync(resolvedDir, { recursive: true });
    const tmpFile = `${storeFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmpFile, storeFile);
  }

  async function init() {
    if (!db || !db.isReady()) return;
    const dbState = await db.loadSystemState();
    if (!dbState) return;

    const defaults = createDefaultStore();
    if (dbState.settingsMap.sessionSecret) {
      store.sessionSecret = dbState.settingsMap.sessionSecret;
    } else {
      await db.saveSetting("sessionSecret", store.sessionSecret);
    }

    if (dbState.settingsMap.auth) {
      store.auth = { ...defaults.auth, ...dbState.settingsMap.auth };
    } else {
      await db.saveSetting("auth", store.auth);
    }

    if (dbState.settingsMap.ai) {
      store.ai = { ...defaults.ai, ...dbState.settingsMap.ai };
    } else {
      await db.saveSetting("ai", store.ai);
    }

    if (dbState.profiles.length > 0) {
      store.profiles = dbState.profiles;
    } else {
      for (const prof of store.profiles) {
        await db.upsertProfile(prof);
      }
    }

    store.logs = dbState.logs || [];
    store.stats = dbState.stats || store.stats;
    persist();
  }

  async function saveSettings() {
    persist();
    if (db && db.isReady()) {
      await db.saveSetting("auth", store.auth);
      await db.saveSetting("ai", store.ai);
    }
  }

  function getStore() {
    return store;
  }

  function getPublicProfiles() {
    return store.profiles
      .filter((p) => p.enabled)
      .map((p) => ({
        id: p.id,
        name: p.name,
        provider: p.provider,
        defaultModel: p.defaultModel,
        models: Array.isArray(p.models) && p.models.length > 0 ? p.models : [p.defaultModel],
        isDefault: Boolean(p.isDefault),
      }));
  }

  function getAdminProfiles() {
    return store.profiles.map((p) => ({
      id: p.id,
      name: p.name,
      provider: p.provider,
      baseUrl: p.baseUrl,
      hasApiKey: Boolean(p.apiKey),
      maskedApiKey: maskApiKey(p.apiKey),
      defaultModel: p.defaultModel,
      models: p.models || [],
      enabled: Boolean(p.enabled),
      isDefault: Boolean(p.isDefault),
    }));
  }

  function getProfileById(id) {
    return store.profiles.find((p) => p.id === id) || null;
  }

  async function upsertProfile(input) {
    const provider = ["gemini", "openai", "anthropic"].includes(input.provider)
      ? input.provider
      : "openai";
    const id = input.id && typeof input.id === "string" ? input.id.trim() : `prof_${Date.now().toString(36)}`;
    const existing = store.profiles.find((p) => p.id === id);

    const modelsList = Array.isArray(input.models)
      ? input.models.map((m) => String(m).trim()).filter(Boolean)
      : typeof input.models === "string"
        ? input.models.split(",").map((m) => m.trim()).filter(Boolean)
        : existing?.models || [];

    const defaultModel = String(input.defaultModel || modelsList[0] || "gpt-4o").trim();
    if (!modelsList.includes(defaultModel)) {
      modelsList.unshift(defaultModel);
    }

    let apiKey = existing?.apiKey || "";
    if (input.clearApiKey) {
      apiKey = "";
    } else if (typeof input.apiKey === "string" && input.apiKey.trim() && !input.apiKey.includes("••••")) {
      apiKey = input.apiKey.trim();
    }

    const updated = {
      id,
      name: String(input.name || `${provider.toUpperCase()} API`).trim(),
      provider,
      baseUrl: String(input.baseUrl || PROVIDER_DEFAULTS[provider]).trim().replace(/\/+$/, ""),
      apiKey,
      defaultModel,
      models: modelsList,
      enabled: input.enabled !== undefined ? Boolean(input.enabled) : true,
      isDefault: Boolean(input.isDefault),
    };

    if (updated.isDefault) {
      store.profiles.forEach((p) => {
        p.isDefault = false;
      });
    }

    if (existing) {
      Object.assign(existing, updated);
    } else {
      store.profiles.push(updated);
    }

    // Ensure at least one enabled default exists if any enabled
    if (!store.profiles.some((p) => p.isDefault && p.enabled)) {
      const firstEnabled = store.profiles.find((p) => p.enabled) || store.profiles[0];
      if (firstEnabled) firstEnabled.isDefault = true;
    }

    persist();
    if (db && db.isReady()) {
      await db.upsertProfile(updated);
    }
    return updated;
  }

  async function deleteProfile(id) {
    const idx = store.profiles.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    store.profiles.splice(idx, 1);
    if (store.profiles.length > 0 && !store.profiles.some((p) => p.isDefault)) {
      const firstEnabled = store.profiles.find((p) => p.enabled) || store.profiles[0];
      firstEnabled.isDefault = true;
      if (db && db.isReady()) {
        await db.upsertProfile(firstEnabled);
      }
    }
    persist();
    if (db && db.isReady()) {
      await db.deleteProfile(id);
    }
    return true;
  }

  function recordUsage({ user, profileId, provider, model, status, durationMs, error }) {
    store.stats.totalRequests += 1;
    if (status === "ok") {
      store.stats.successCount += 1;
    } else {
      store.stats.errorCount += 1;
    }
    const key = profileId || provider || "custom";
    store.stats.byProfile[key] = (store.stats.byProfile[key] || 0) + 1;

    const entry = {
      id: `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      userId: user?.id || "",
      userEmail: user?.email || "guest",
      userName: user?.name || "Khách",
      profileId: profileId || "byok",
      provider,
      model,
      status,
      durationMs: Math.round(durationMs || 0),
      error: error ? String(error).slice(0, 220) : "",
    };

    store.logs.unshift(entry);
    if (store.logs.length > 200) {
      store.logs.length = 200;
    }
    persist();
    if (db && db.isReady()) {
      db.insertUsageLog(entry).catch(() => {});
    }
  }

  async function clearLogs() {
    store.logs = [];
    store.stats = { totalRequests: 0, successCount: 0, errorCount: 0, byProfile: {} };
    persist();
    if (db && db.isReady()) {
      await db.clearUsageLogs();
    }
  }

  return {
    init,
    saveSettings,
    getStore,
    persist,
    getPublicProfiles,
    getAdminProfiles,
    getProfileById,
    upsertProfile,
    deleteProfile,
    recordUsage,
    clearLogs,
    DEFAULT_SYSTEM_PROMPT,
    PROVIDER_DEFAULTS,
  };
}

module.exports = { createStoreManager, DEFAULT_SYSTEM_PROMPT, PROVIDER_DEFAULTS, maskApiKey };
