const DEFAULT_GEMINI_API_KEY = "YOUR_GEMINI_API_KEY";

const PROVIDERS = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    shortLabel: "Gemini",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-3.8-flash",
    defaultApiKey: DEFAULT_GEMINI_API_KEY,
    suggestedModels: [
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-pro",
      "gemini-4-hydrogen",
      "gemini-4-carbon",
      "gemini-2.5-flash",
    ],
    presets: [
      { label: "Google AI Studio", url: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-3.8-flash" },
    ],
    baseUrlHint: "Mặc định dùng endpoint chính thức của Google Gemini API (v1beta).",
    apiKeyHint: "Đã tích hợp sẵn Gemini API key mặc định của bạn.",
  },
  openai: {
    id: "openai",
    label: "OpenAI-Compatible",
    shortLabel: "OpenAI",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o",
    defaultApiKey: "",
    suggestedModels: [
      "gpt-4o",
      "gpt-4o-mini",
      "o3-mini",
      "deepseek-chat",
      "deepseek-reasoner",
      "llama-3.3-70b-versatile",
    ],
    presets: [
      { label: "OpenAI", url: "https://api.openai.com/v1", model: "gpt-4o" },
      { label: "OpenRouter", url: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
      { label: "DeepSeek", url: "https://api.deepseek.com/v1", model: "deepseek-chat" },
      { label: "Groq", url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
      { label: "Ollama (Local)", url: "http://localhost:11434/v1", model: "qwen2.5:latest" },
    ],
    baseUrlHint: "Hỗ trợ mọi API chuẩn OpenAI (/chat/completions): OpenAI, OpenRouter, DeepSeek, Groq, Ollama, LM Studio...",
    apiKeyHint: "Nhập API key của dịch vụ tương ứng (có thể để trống nếu chạy Ollama/LM Studio nội bộ).",
  },
  anthropic: {
    id: "anthropic",
    label: "Claude Anthropic",
    shortLabel: "Claude",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-3-7-sonnet-latest",
    defaultApiKey: "",
    suggestedModels: [
      "claude-sonnet-4-5",
      "claude-3-7-sonnet-latest",
      "claude-3-5-sonnet-latest",
      "claude-3-5-haiku-latest",
    ],
    presets: [
      { label: "Anthropic Official", url: "https://api.anthropic.com/v1", model: "claude-3-7-sonnet-latest" },
    ],
    baseUrlHint: "Hỗ trợ Anthropic Messages API (/v1/messages) hoặc các proxy tương thích Claude.",
    apiKeyHint: "Nhập Anthropic API Key (bắt đầu bằng sk-ant-...). Khuyến nghị chạy qua server.js để tránh lỗi CORS.",
  },
};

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

const STORAGE_KEYS = {
  SETTINGS: "giasu_ai_settings_v1",
  CHATS: "giasu_ai_chats_v1",
  THEME: "giasu_ai_theme_v1",
};

function createDefaultProviderConfigs() {
  return {
    gemini: {
      apiKey: PROVIDERS.gemini.defaultApiKey,
      baseUrl: PROVIDERS.gemini.defaultBaseUrl,
      model: PROVIDERS.gemini.defaultModel,
      fetchedModels: [],
    },
    openai: {
      apiKey: "",
      baseUrl: PROVIDERS.openai.defaultBaseUrl,
      model: PROVIDERS.openai.defaultModel,
      fetchedModels: [],
    },
    anthropic: {
      apiKey: "",
      baseUrl: PROVIDERS.anthropic.defaultBaseUrl,
      model: PROVIDERS.anthropic.defaultModel,
      fetchedModels: [],
    },
  };
}

const state = {
  useProxy: false,
  settings: {
    activeProvider: "gemini",
    temperature: 0.2,
    maxTokens: 4096,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    providers: createDefaultProviderConfigs(),
  },
  editingProvider: "gemini",
  draftProviders: null,
  selectedSubject: "Tự động",
  attachments: [], // { id, mimeType, base64, dataUrl, name }
  chats: [], // { id, title, subject, updatedAt, messages: [{ id, role, text, images, subject, model, error }] }
  activeChatId: null,
  isGenerating: false,
  abortController: null,
};

// DOM References
const el = {
  sidebar: document.getElementById("sidebar"),
  sidebarBackdrop: document.getElementById("sidebarBackdrop"),
  openSidebarBtn: document.getElementById("openSidebarBtn"),
  closeSidebarBtn: document.getElementById("closeSidebarBtn"),
  newChatBtn: document.getElementById("newChatBtn"),
  mobileNewChatBtn: document.getElementById("mobileNewChatBtn"),
  clearHistoryBtn: document.getElementById("clearHistoryBtn"),
  historyList: document.getElementById("historyList"),

  activeSubjectBadge: document.getElementById("activeSubjectBadge"),
  quickProviderSelect: document.getElementById("quickProviderSelect"),
  quickModelSelect: document.getElementById("quickModelSelect"),
  apiStatusDot: document.getElementById("apiStatusDot"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  themeIconSun: document.getElementById("themeIconSun"),
  themeIconMoon: document.getElementById("themeIconMoon"),
  openSettingsBtn: document.getElementById("openSettingsBtn"),
  openSettingsSidebarBtn: document.getElementById("openSettingsSidebarBtn"),

  chatContainer: document.getElementById("chatContainer"),
  welcomeView: document.getElementById("welcomeView"),
  messagesList: document.getElementById("messagesList"),
  welcomeCameraBtn: document.getElementById("welcomeCameraBtn"),
  welcomeUploadBtn: document.getElementById("welcomeUploadBtn"),

  subjectChipsBar: document.getElementById("subjectChipsBar"),
  attachmentPreviewBar: document.getElementById("attachmentPreviewBar"),
  cameraInput: document.getElementById("cameraInput"),
  imageInput: document.getElementById("imageInput"),
  cameraBtn: document.getElementById("cameraBtn"),
  uploadBtn: document.getElementById("uploadBtn"),
  promptInput: document.getElementById("promptInput"),
  sendBtn: document.getElementById("sendBtn"),
  sendIcon: document.getElementById("sendIcon"),
  stopIcon: document.getElementById("stopIcon"),
  dropOverlay: document.getElementById("dropOverlay"),

  settingsModal: document.getElementById("settingsModal"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  cancelSettingsBtn: document.getElementById("cancelSettingsBtn"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  providerTabs: document.getElementById("providerTabs"),
  providerPresetsWrap: document.getElementById("providerPresetsWrap"),
  providerPresets: document.getElementById("providerPresets"),
  providerBaseUrlInput: document.getElementById("providerBaseUrlInput"),
  baseUrlHint: document.getElementById("baseUrlHint"),
  apiKeyLabel: document.getElementById("apiKeyLabel"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  apiKeyHint: document.getElementById("apiKeyHint"),
  toggleApiKeyVisBtn: document.getElementById("toggleApiKeyVisBtn"),
  resetApiKeyBtn: document.getElementById("resetApiKeyBtn"),
  customModelInput: document.getElementById("customModelInput"),
  refreshModelsBtn: document.getElementById("refreshModelsBtn"),
  modelStatusHint: document.getElementById("modelStatusHint"),
  maxTokensInput: document.getElementById("maxTokensInput"),
  temperatureInput: document.getElementById("temperatureInput"),
  temperatureVal: document.getElementById("temperatureVal"),
  systemPromptInput: document.getElementById("systemPromptInput"),
  resetPromptBtn: document.getElementById("resetPromptBtn"),

  lightboxModal: document.getElementById("lightboxModal"),
  closeLightboxBtn: document.getElementById("closeLightboxBtn"),
  lightboxImage: document.getElementById("lightboxImage"),
  toast: document.getElementById("toast"),
};

// Utilities
function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add("hidden");
  }, 2600);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRelativeTime(ts) {
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return new Date(ts).toLocaleDateString("vi-VN");
}

// Theme
function applyTheme(theme) {
  const target = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", target);
  el.themeIconSun.classList.toggle("hidden", target === "light");
  el.themeIconMoon.classList.toggle("hidden", target === "dark");
  localStorage.setItem(STORAGE_KEYS.THEME, target);
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.THEME);
  if (saved) {
    applyTheme(saved);
  } else {
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
    applyTheme(prefersDark ? "dark" : "light");
  }
}

function getActiveProviderId() {
  return PROVIDERS[state.settings.activeProvider] ? state.settings.activeProvider : "gemini";
}

function getProviderConfig(providerId = getActiveProviderId()) {
  return state.settings.providers[providerId] || state.settings.providers.gemini;
}

function syncQuickSelectors() {
  const providerId = getActiveProviderId();
  const cfg = getProviderConfig(providerId);
  const meta = PROVIDERS[providerId];

  el.quickProviderSelect.value = providerId;
  el.quickModelSelect.innerHTML = "";

  const candidates = new Set([
    ...(cfg.fetchedModels || []),
    ...meta.suggestedModels,
    cfg.model || meta.defaultModel,
  ]);

  for (const modelId of candidates) {
    if (!modelId) continue;
    const opt = document.createElement("option");
    opt.value = modelId;
    opt.textContent = modelId;
    el.quickModelSelect.appendChild(opt);
  }
  el.quickModelSelect.value = cfg.model || meta.defaultModel;
}

// Persistence
function loadSettings() {
  const defaults = createDefaultProviderConfigs();
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Support migration from v1 single-provider schema
      if (parsed.providers && typeof parsed.providers === "object") {
        const providers = createDefaultProviderConfigs();
        for (const id of Object.keys(PROVIDERS)) {
          const p = parsed.providers[id];
          if (p && typeof p === "object") {
            providers[id] = {
              apiKey: typeof p.apiKey === "string" ? p.apiKey : defaults[id].apiKey,
              baseUrl: p.baseUrl?.trim() || defaults[id].baseUrl,
              model: p.model?.trim() || defaults[id].model,
              fetchedModels: Array.isArray(p.fetchedModels) ? p.fetchedModels : [],
            };
          }
        }
        state.settings = {
          activeProvider: PROVIDERS[parsed.activeProvider] ? parsed.activeProvider : "gemini",
          temperature: typeof parsed.temperature === "number" ? parsed.temperature : 0.2,
          maxTokens: typeof parsed.maxTokens === "number" ? parsed.maxTokens : 4096,
          systemPrompt: parsed.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT,
          providers,
        };
      } else {
        defaults.gemini.apiKey = parsed.apiKey?.trim() || DEFAULT_GEMINI_API_KEY;
        defaults.gemini.model = parsed.model?.trim() || PROVIDERS.gemini.defaultModel;
        state.settings = {
          activeProvider: "gemini",
          temperature: typeof parsed.temperature === "number" ? parsed.temperature : 0.2,
          maxTokens: 4096,
          systemPrompt: parsed.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT,
          providers: defaults,
        };
      }
    }
  } catch {
    // keep defaults
  }
  syncQuickSelectors();
}

function saveSettings() {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
}

function loadChats() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        state.chats = parsed;
      }
    }
  } catch {
    state.chats = [];
  }
}

function saveChats() {
  try {
    localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(state.chats));
  } catch {
    // If localStorage quota exceeded due to many images, strip older image dataUrls and retry
    try {
      const compact = state.chats.slice(0, 20).map((chat, idx) => ({
        ...chat,
        messages: chat.messages.map((m) => ({
          ...m,
          images: idx > 2 ? [] : m.images,
        })),
      }));
      localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(compact));
    } catch {
      // ignore storage error
    }
  }
}

function ensureModelOption(modelId) {
  if (!modelId) return;
  const exists = Array.from(el.quickModelSelect.options).some((opt) => opt.value === modelId);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = modelId;
    opt.textContent = modelId;
    el.quickModelSelect.prepend(opt);
  }
}

// Detect Node Proxy Server
async function detectBackendProxy() {
  if (window.location.protocol === "file:") {
    state.useProxy = false;
    el.apiStatusDot.classList.add("offline");
    el.apiStatusDot.title = "Chế độ gọi trực tiếp từ trình duyệt";
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch("/api/health", { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      state.useProxy = true;
      el.apiStatusDot.classList.remove("offline");
      el.apiStatusDot.title = "Kết nối qua máy chủ cục bộ";
      return;
    }
  } catch {
    // fallback to direct mode
  }
  state.useProxy = false;
  el.apiStatusDot.classList.add("offline");
  el.apiStatusDot.title = "Chế độ gọi trực tiếp Gemini API";
}

// Sidebar & Mobile Drawer
function openSidebar() {
  el.sidebar.classList.add("open");
  el.sidebarBackdrop.classList.add("open");
}

function closeSidebar() {
  el.sidebar.classList.remove("open");
  el.sidebarBackdrop.classList.remove("open");
}

function getActiveChat() {
  return state.chats.find((c) => c.id === state.activeChatId) || null;
}

function renderHistoryList() {
  if (state.chats.length === 0) {
    el.historyList.innerHTML = `<div class="history-empty">Chưa có bài tập nào.<br/>Gửi đề bài hoặc chụp ảnh để bắt đầu!</div>`;
    return;
  }

  el.historyList.innerHTML = "";
  const sorted = [...state.chats].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const chat of sorted) {
    const item = document.createElement("div");
    item.className = `history-item ${chat.id === state.activeChatId ? "active" : ""}`;
    item.setAttribute("role", "button");
    item.tabIndex = 0;

    item.innerHTML = `
      <div class="history-item-content">
        <div class="history-item-title">${escapeHtml(chat.title || "Bài tập mới")}</div>
        <div class="history-item-meta">${escapeHtml(chat.subject || "Tự động")} • ${formatRelativeTime(chat.updatedAt)}</div>
      </div>
      <button type="button" class="history-delete-btn" title="Xóa" aria-label="Xóa bài này">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
        </svg>
      </button>
    `;

    item.addEventListener("click", (e) => {
      if (e.target.closest(".history-delete-btn")) return;
      selectChat(chat.id);
      closeSidebar();
    });

    item.querySelector(".history-delete-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      deleteChat(chat.id);
    });

    el.historyList.appendChild(item);
  }
}

function selectChat(chatId) {
  state.activeChatId = chatId;
  const chat = getActiveChat();
  if (chat?.subject) {
    setSubject(chat.subject);
  }
  renderHistoryList();
  renderMessages();
}

function startNewChat() {
  if (state.isGenerating) {
    state.abortController?.abort();
  }
  state.activeChatId = null;
  state.attachments = [];
  renderAttachmentPreviews();
  renderHistoryList();
  renderMessages();
  closeSidebar();
  el.promptInput.focus();
}

function deleteChat(chatId) {
  state.chats = state.chats.filter((c) => c.id !== chatId);
  if (state.activeChatId === chatId) {
    state.activeChatId = null;
  }
  saveChats();
  renderHistoryList();
  renderMessages();
}

function setSubject(subject) {
  state.selectedSubject = subject;
  el.activeSubjectBadge.textContent = subject;
  el.subjectChipsBar.querySelectorAll(".subject-chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.subject === subject);
  });
}

// Markdown + Math Rendering Pipeline
function protectMathAndCode(rawMarkdown) {
  const stash = [];
  const put = (val) => {
    const token = `@@MATHSTASH${stash.length}@@`;
    stash.push(val);
    return token;
  };

  let text = rawMarkdown;

  // 1. Protect fenced code blocks
  text = text.replace(/```[\s\S]*?```/g, (m) => put(m));
  // 2. Protect inline code
  text = text.replace(/`[^`\n]+`/g, (m) => put(m));
  // 3. Protect display math $$...$$ and \[...\]
  text = text.replace(/\$\$[\s\S]*?\$\$/g, (m) => put(m));
  text = text.replace(/\\\[[\s\S]*?\\\]/g, (m) => put(m));
  // 4. Protect inline math \(...\) and $...$
  text = text.replace(/\\\([\s\S]*?\\\)/g, (m) => put(m));
  text = text.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (m) => put(m));

  return { text, stash };
}

function restoreStashed(html, stash) {
  return html.replace(/@@MATHSTASH(\d+)@@/g, (_, idx) => {
    const original = stash[Number(idx)] ?? "";
    if (original.startsWith("```") || original.startsWith("`")) {
      return original;
    }
    return escapeHtml(original);
  });
}

function simpleFallbackMarkdown(md) {
  return md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\n\n/g, "</p><p>")
    .replace(/\n/g, "<br/>");
}

function renderSolutionMarkdown(rawText) {
  const { text, stash } = protectMathAndCode(rawText || "");
  let parsedHtml;
  if (window.marked && typeof window.marked.parse === "function") {
    // Restore code blocks right before marked, keep math protected
    const withCodeRestored = text.replace(/@@MATHSTASH(\d+)@@/g, (token, idx) => {
      const val = stash[Number(idx)] ?? "";
      return val.startsWith("```") || val.startsWith("`") ? val : token;
    });
    parsedHtml = window.marked.parse(withCodeRestored, {
      breaks: true,
      gfm: true,
    });
    parsedHtml = restoreStashed(parsedHtml, stash);
  } else {
    parsedHtml = `<p>${restoreStashed(simpleFallbackMarkdown(text), stash)}</p>`;
  }
  return parsedHtml;
}

function enhanceRenderedOutput(container) {
  // 1. Render LaTeX via KaTeX auto-render
  if (typeof window.renderMathInElement === "function") {
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
        strict: false,
      });
    } catch {
      // ignore partial streaming KaTeX edge cases
    }
  }

  // 2. Group Gauth 3-part sections (### 🎯 Đáp án, ### 📝 Lời giải từng bước, ### 💡 Kiến thức áp dụng)
  const children = Array.from(container.children);
  const hasGauthHeading = children.some(
    (node) =>
      node.tagName === "H3" &&
      /Đáp án|Lời giải|Kiến thức/i.test(node.textContent || "")
  );

  if (hasGauthHeading) {
    const fragment = document.createDocumentFragment();
    let currentSection = null;

    for (const node of children) {
      if (node.tagName === "H3") {
        const title = node.textContent || "";
        let variant = "";
        if (/Đáp án/i.test(title)) variant = "answer";
        else if (/Lời giải/i.test(title)) variant = "steps";
        else if (/Kiến thức/i.test(title)) variant = "knowledge";

        if (variant) {
          currentSection = document.createElement("div");
          currentSection.className = `gauth-section ${variant}`;
          node.classList.add("gauth-section-title");
          currentSection.appendChild(node);
          fragment.appendChild(currentSection);
          continue;
        } else {
          currentSection = null;
        }
      }

      if (node.tagName === "HR") {
        currentSection = null;
        continue;
      }

      if (currentSection) {
        currentSection.appendChild(node);
      } else {
        fragment.appendChild(node);
      }
    }

    container.innerHTML = "";
    container.appendChild(fragment);
  }

  // 3. Wrap <pre><code> blocks with header & copy button
  container.querySelectorAll("pre").forEach((pre) => {
    if (pre.parentElement?.classList.contains("code-block-wrap")) return;
    const codeEl = pre.querySelector("code");
    const langMatch = codeEl?.className?.match(/language-([a-zA-Z0-9_+-]+)/);
    const lang = langMatch ? langMatch[1] : "code";

    const wrap = document.createElement("div");
    wrap.className = "code-block-wrap";

    const header = document.createElement("div");
    header.className = "code-block-header";
    header.innerHTML = `<span>${escapeHtml(lang)}</span><button type="button" class="copy-code-btn">Sao chép</button>`;

    header.querySelector(".copy-code-btn").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(codeEl?.textContent || pre.textContent || "");
        btn.textContent = "Đã chép ✓";
        setTimeout(() => (btn.textContent = "Sao chép"), 1500);
      } catch {
        showToast("Không thể sao chép mã.");
      }
    });

    pre.parentNode.insertBefore(wrap, pre);
    wrap.appendChild(header);
    wrap.appendChild(pre);
  });
}

// Render Messages
function renderMessages() {
  const chat = getActiveChat();
  if (!chat || chat.messages.length === 0) {
    el.welcomeView.classList.remove("hidden");
    el.messagesList.innerHTML = "";
    return;
  }

  el.welcomeView.classList.add("hidden");
  el.messagesList.innerHTML = "";

  chat.messages.forEach((msg, index) => {
    const row = createMessageElement(msg, index === chat.messages.length - 1);
    el.messagesList.appendChild(row);
  });

  scrollToBottom();
}

function createMessageElement(msg, isLast) {
  const row = document.createElement("div");
  row.className = `message-row ${msg.role}`;
  row.dataset.messageId = msg.id;

  if (msg.role === "user") {
    const bubble = document.createElement("div");
    bubble.className = "user-bubble";

    if (msg.subject && msg.subject !== "Tự động") {
      const chip = document.createElement("div");
      chip.className = "user-subject-chip";
      chip.textContent = msg.subject;
      bubble.appendChild(chip);
    }

    if (Array.isArray(msg.images) && msg.images.length > 0) {
      const grid = document.createElement("div");
      grid.className = "user-images-grid";
      for (const img of msg.images) {
        const imageEl = document.createElement("img");
        imageEl.src = img.dataUrl;
        imageEl.alt = "Ảnh đề bài";
        imageEl.addEventListener("click", () => openLightbox(img.dataUrl));
        grid.appendChild(imageEl);
      }
      bubble.appendChild(grid);
    }

    if (msg.text) {
      const textEl = document.createElement("div");
      textEl.className = "user-text";
      textEl.textContent = msg.text;
      bubble.appendChild(textEl);
    }

    row.appendChild(bubble);
    return row;
  }

  // Assistant Card
  const card = document.createElement("div");
  card.className = "assistant-card";

  const header = document.createElement("div");
  header.className = "assistant-header";
  header.innerHTML = `
    <div class="assistant-identity">
      <div class="assistant-avatar">🎓</div>
      <span>Gia Sư AI</span>
    </div>
    <span class="assistant-model-tag">${escapeHtml(msg.modelLabel || msg.model || getProviderConfig().model)}</span>
  `;
  card.appendChild(header);

  const body = document.createElement("div");
  body.className = "assistant-body";

  if (msg.error) {
    body.innerHTML = `<div class="error-banner">${escapeHtml(msg.error)}</div>`;
  } else if (!msg.text && state.isGenerating && isLast) {
    body.innerHTML = `
      <div class="typing-indicator" aria-label="Đang giải bài...">
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
      </div>
    `;
  } else {
    body.innerHTML = renderSolutionMarkdown(msg.text);
    enhanceRenderedOutput(body);
  }

  card.appendChild(body);

  if (!state.isGenerating || !isLast) {
    const actions = document.createElement("div");
    actions.className = "assistant-actions";

    if (msg.text) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "action-chip-btn";
      copyBtn.textContent = "📋 Sao chép lời giải";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(msg.text);
          showToast("Đã sao chép lời giải!");
        } catch {
          showToast("Không thể sao chép.");
        }
      });
      actions.appendChild(copyBtn);

      const explainMoreBtn = document.createElement("button");
      explainMoreBtn.type = "button";
      explainMoreBtn.className = "action-chip-btn";
      explainMoreBtn.textContent = "💡 Giải thích kỹ hơn";
      explainMoreBtn.addEventListener("click", () => {
        submitUserMessage("Hãy giải thích chi tiết và dễ hiểu hơn các bước biến đổi ở trên.");
      });
      actions.appendChild(explainMoreBtn);
    }

    if (isLast) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "action-chip-btn";
      retryBtn.textContent = "🔄 Giải lại";
      retryBtn.addEventListener("click", () => regenerateLastResponse());
      actions.appendChild(retryBtn);
    }

    if (actions.children.length > 0) {
      card.appendChild(actions);
    }
  }

  row.appendChild(card);
  return row;
}

function updateStreamingMessageDOM(msg) {
  const row = el.messagesList.querySelector(`[data-message-id="${msg.id}"]`);
  if (!row) return;
  const body = row.querySelector(".assistant-body");
  if (!body) return;

  body.innerHTML = renderSolutionMarkdown(msg.text);
  enhanceRenderedOutput(body);
  scrollToBottom();
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    el.chatContainer.scrollTop = el.chatContainer.scrollHeight;
  });
}

// Image Attachment & Compression
async function compressImageFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });

  // If already small (< 350 KB), send original
  if (file.size < 350 * 1024 && /^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) {
    const [prefix, base64] = dataUrl.split(",");
    const mimeType = prefix.match(/data:(.*?);/)?.[1] || "image/jpeg";
    return { mimeType, base64, dataUrl };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      const compressedUrl = canvas.toDataURL("image/jpeg", 0.86);
      const base64 = compressedUrl.split(",")[1];
      resolve({ mimeType: "image/jpeg", base64, dataUrl: compressedUrl });
    };
    img.onerror = () => {
      const [prefix, base64] = dataUrl.split(",");
      const mimeType = prefix.match(/data:(.*?);/)?.[1] || "image/jpeg";
      resolve({ mimeType, base64, dataUrl });
    };
    img.src = dataUrl;
  });
}

async function addImageFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
  if (files.length === 0) return;

  for (const file of files) {
    if (state.attachments.length >= 4) {
      showToast("Tối đa 4 ảnh cho mỗi câu hỏi.");
      break;
    }
    try {
      const processed = await compressImageFile(file);
      state.attachments.push({
        id: uid("img"),
        name: file.name || "homework.jpg",
        ...processed,
      });
    } catch (err) {
      showToast(err.message || "Không thể xử lý ảnh.");
    }
  }
  renderAttachmentPreviews();
}

function renderAttachmentPreviews() {
  if (state.attachments.length === 0) {
    el.attachmentPreviewBar.classList.add("hidden");
    el.attachmentPreviewBar.innerHTML = "";
    return;
  }

  el.attachmentPreviewBar.classList.remove("hidden");
  el.attachmentPreviewBar.innerHTML = "";

  for (const att of state.attachments) {
    const thumb = document.createElement("div");
    thumb.className = "attachment-thumb";
    thumb.innerHTML = `
      <img src="${att.dataUrl}" alt="${escapeHtml(att.name)}" />
      <button type="button" class="attachment-remove" aria-label="Xóa ảnh">&times;</button>
    `;
    thumb.querySelector("img").addEventListener("click", () => openLightbox(att.dataUrl));
    thumb.querySelector(".attachment-remove").addEventListener("click", () => {
      state.attachments = state.attachments.filter((a) => a.id !== att.id);
      renderAttachmentPreviews();
    });
    el.attachmentPreviewBar.appendChild(thumb);
  }
}

// Multi-Provider Payload & Request Adapters
function formatUserMessageText(msg) {
  let userText = msg.text || "";
  if (msg.subject && msg.subject !== "Tự động") {
    userText = `[Môn học được chọn: ${msg.subject}]\n${userText}`.trim();
  }
  if (!userText && Array.isArray(msg.images) && msg.images.length > 0) {
    userText = "Hãy đọc đề bài trong ảnh và giải chi tiết theo đúng cấu trúc yêu cầu.";
  }
  return userText;
}

function buildProviderPayload(provider, cfg, chat, stream) {
  const systemPrompt = state.settings.systemPrompt || DEFAULT_SYSTEM_PROMPT;
  const temperature = Number(state.settings.temperature) ?? 0.2;
  const maxTokens = Math.max(256, Number(state.settings.maxTokens) || 4096);
  const validMsgs = chat.messages.filter((m) => !(m.role === "assistant" && (m.error || !m.text)));

  if (provider === "gemini") {
    const contents = validMsgs.map((msg) => {
      if (msg.role === "assistant") {
        return { role: "model", parts: [{ text: msg.text }] };
      }
      const parts = [];
      for (const img of msg.images || []) {
        parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
      }
      const userText = formatUserMessageText(msg);
      if (userText) parts.push({ text: userText });
      return { role: "user", parts };
    });

    return {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    };
  }

  if (provider === "openai") {
    const messages = [{ role: "system", content: systemPrompt }];
    for (const msg of validMsgs) {
      if (msg.role === "assistant") {
        messages.push({ role: "assistant", content: msg.text });
        continue;
      }
      const images = msg.images || [];
      const userText = formatUserMessageText(msg);
      if (images.length === 0) {
        messages.push({ role: "user", content: userText });
      } else {
        const content = [];
        if (userText) content.push({ type: "text", text: userText });
        for (const img of images) {
          content.push({ type: "image_url", image_url: { url: img.dataUrl } });
        }
        messages.push({ role: "user", content });
      }
    }

    return {
      model: cfg.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream,
    };
  }

  if (provider === "anthropic") {
    const messages = validMsgs.map((msg) => {
      if (msg.role === "assistant") {
        return { role: "assistant", content: msg.text };
      }
      const images = msg.images || [];
      const userText = formatUserMessageText(msg);
      if (images.length === 0) {
        return { role: "user", content: userText };
      }
      const content = [];
      for (const img of images) {
        content.push({
          type: "image",
          source: { type: "base64", media_type: img.mimeType, data: img.base64 },
        });
      }
      if (userText) content.push({ type: "text", text: userText });
      return { role: "user", content };
    });

    return {
      model: cfg.model,
      system: systemPrompt,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream,
    };
  }

  throw new Error(`Provider không được hỗ trợ: ${provider}`);
}

function extractStreamDelta(provider, parsed) {
  if (!parsed || typeof parsed !== "object") return "";
  if (provider === "gemini") {
    const parts = parsed?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return "";
    return parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
  }
  if (provider === "openai") {
    const delta = parsed?.choices?.[0]?.delta?.content;
    return typeof delta === "string" ? delta : "";
  }
  if (provider === "anthropic") {
    if (parsed.type === "error") {
      throw new Error(parsed.error?.message || "Claude API stream error");
    }
    if (parsed.type === "content_block_delta" && parsed.delta?.type === "text_delta") {
      return parsed.delta.text || "";
    }
    return "";
  }
  return "";
}

function extractOnceText(provider, data) {
  if (provider === "gemini") {
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("")
      : "";
    if (!text) {
      const reason = data?.candidates?.[0]?.finishReason;
      throw new Error(reason ? `Gemini không trả về nội dung (${reason}).` : "Gemini không trả về lời giải.");
    }
    return text;
  }

  if (provider === "openai") {
    const content = data?.choices?.[0]?.message?.content;
    const text = Array.isArray(content)
      ? content.map((c) => c.text || "").join("")
      : typeof content === "string"
        ? content
        : "";
    if (!text) {
      throw new Error("API chuẩn OpenAI không trả về nội dung.");
    }
    return text;
  }

  if (provider === "anthropic") {
    const blocks = data?.content;
    const text = Array.isArray(blocks)
      ? blocks.filter((b) => b.type === "text").map((b) => b.text).join("")
      : "";
    if (!text) {
      throw new Error("Claude API không trả về nội dung.");
    }
    return text;
  }

  return "";
}

function buildDirectRequest(provider, cfg, stream) {
  const base = (cfg.baseUrl || PROVIDERS[provider].defaultBaseUrl).replace(/\/+$/, "");
  const key = (cfg.apiKey || "").trim();

  if (provider === "gemini") {
    const cleanModel = (cfg.model || PROVIDERS.gemini.defaultModel).replace(/^models\//, "");
    const effectiveKey = key || DEFAULT_GEMINI_API_KEY;
    const suffix = stream ? "streamGenerateContent?alt=sse" : "generateContent";
    const sep = suffix.includes("?") ? "&" : "?";
    return {
      url: `${base}/models/${encodeURIComponent(cleanModel)}:${suffix}${sep}key=${encodeURIComponent(effectiveKey)}`,
      headers: { "Content-Type": "application/json" },
    };
  }

  if (provider === "openai") {
    const url = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    const headers = { "Content-Type": "application/json" };
    if (key) headers.Authorization = `Bearer ${key}`;
    return { url, headers };
  }

  if (provider === "anthropic") {
    const url = base.endsWith("/messages") ? base : `${base}/messages`;
    const headers = {
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    };
    if (key) headers["x-api-key"] = key;
    return { url, headers };
  }

  throw new Error("Provider không hợp lệ.");
}

async function sendProviderFetch(provider, cfg, payload, stream, signal) {
  if (state.useProxy) {
    const headers = { "Content-Type": "application/json" };
    const key = (cfg.apiKey || "").trim();
    if (key && !(provider === "gemini" && key === DEFAULT_GEMINI_API_KEY)) {
      headers["x-custom-api-key"] = key;
    }
    return fetch("/api/generate", {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify({
        provider,
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        stream,
        payload,
      }),
    });
  }

  const direct = buildDirectRequest(provider, cfg, stream);
  return fetch(direct.url, {
    method: "POST",
    headers: direct.headers,
    signal,
    body: JSON.stringify(payload),
  });
}

async function parseApiErrorResponse(response) {
  let errMsg = `Lỗi API (${response.status})`;
  try {
    const errData = await response.json();
    errMsg = errData?.error?.message || (typeof errData?.error === "string" ? errData.error : "") || errData?.message || errMsg;
  } catch {
    // ignore non-JSON body
  }
  return new Error(errMsg);
}

async function callProviderStream(provider, cfg, chat, signal, onChunk) {
  const payload = buildProviderPayload(provider, cfg, chat, true);
  const response = await sendProviderFetch(provider, cfg, payload, true, signal);

  if (!response.ok) {
    throw await parseApiErrorResponse(response);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json") && !contentType.includes("text/event-stream")) {
    const data = await response.json();
    const text = extractOnceText(provider, data);
    if (text) onChunk(text);
    return Boolean(text);
  }

  if (!response.body) {
    throw new Error("Trình duyệt không hỗ trợ đọc stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let emittedAny = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === "[DONE]") continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const chunkText = extractStreamDelta(provider, parsed);
        if (chunkText) {
          emittedAny = true;
          onChunk(chunkText);
        }
      } catch (e) {
        if (e.message && e.message.includes("Claude API stream error")) throw e;
      }
    }
  }

  return emittedAny;
}

async function callProviderOnce(provider, cfg, chat, signal) {
  const payload = buildProviderPayload(provider, cfg, chat, false);
  const response = await sendProviderFetch(provider, cfg, payload, false, signal);

  if (!response.ok) {
    throw await parseApiErrorResponse(response);
  }

  const data = await response.json();
  return extractOnceText(provider, data);
}

function setGeneratingState(generating) {
  state.isGenerating = generating;
  el.sendBtn.classList.toggle("generating", generating);
  el.sendIcon.classList.toggle("hidden", generating);
  el.stopIcon.classList.toggle("hidden", !generating);
  el.sendBtn.title = generating ? "Dừng tạo lời giải" : "Giải bài tập";
}

async function submitUserMessage(overrideText = null) {
  if (state.isGenerating) {
    state.abortController?.abort();
    return;
  }

  const text = (overrideText !== null ? overrideText : el.promptInput.value).trim();
  const images = overrideText !== null ? [] : [...state.attachments];

  if (!text && images.length === 0) {
    showToast("Hãy nhập đề bài hoặc đính kèm ảnh bài tập.");
    el.promptInput.focus();
    return;
  }

  let chat = getActiveChat();
  if (!chat) {
    const titleSource = text || "Bài tập từ hình ảnh";
    chat = {
      id: uid("chat"),
      title: titleSource.replace(/\s+/g, " ").slice(0, 48),
      subject: state.selectedSubject,
      updatedAt: Date.now(),
      messages: [],
    };
    state.chats.unshift(chat);
    state.activeChatId = chat.id;
  } else {
    chat.updatedAt = Date.now();
    chat.subject = state.selectedSubject;
  }

  const userMsg = {
    id: uid("msg"),
    role: "user",
    text,
    images,
    subject: state.selectedSubject,
  };
  chat.messages.push(userMsg);

  if (overrideText === null) {
    el.promptInput.value = "";
    autoResizeTextarea();
    state.attachments = [];
    renderAttachmentPreviews();
  }

  await runAssistantTurn(chat);
}

async function regenerateLastResponse() {
  if (state.isGenerating) return;
  const chat = getActiveChat();
  if (!chat || chat.messages.length === 0) return;

  const last = chat.messages[chat.messages.length - 1];
  if (last.role === "assistant") {
    chat.messages.pop();
  }
  await runAssistantTurn(chat);
}

async function runAssistantTurn(chat) {
  const provider = getActiveProviderId();
  const cfg = { ...getProviderConfig(provider) };
  const assistantMsg = {
    id: uid("msg"),
    role: "assistant",
    text: "",
    model: cfg.model,
    modelLabel: `${PROVIDERS[provider].shortLabel} • ${cfg.model}`,
    error: null,
  };
  chat.messages.push(assistantMsg);
  chat.updatedAt = Date.now();

  setGeneratingState(true);
  renderHistoryList();
  renderMessages();

  state.abortController = new AbortController();
  const { signal } = state.abortController;

  let lastRenderAt = 0;
  let pendingTimer = null;

  const scheduleRender = (force = false) => {
    const now = Date.now();
    if (force || now - lastRenderAt >= 85) {
      lastRenderAt = now;
      clearTimeout(pendingTimer);
      pendingTimer = null;
      updateStreamingMessageDOM(assistantMsg);
    } else if (!pendingTimer) {
      pendingTimer = setTimeout(() => {
        lastRenderAt = Date.now();
        pendingTimer = null;
        updateStreamingMessageDOM(assistantMsg);
      }, 85);
    }
  };

  try {
    let gotStream = false;
    try {
      gotStream = await callProviderStream(provider, cfg, chat, signal, (chunk) => {
        assistantMsg.text += chunk;
        scheduleRender(false);
      });
    } catch (streamErr) {
      if (streamErr.name === "AbortError") throw streamErr;
      if (!assistantMsg.text) {
        assistantMsg.text = await callProviderOnce(provider, cfg, chat, signal);
        gotStream = true;
      } else {
        throw streamErr;
      }
    }

    if (!gotStream && !assistantMsg.text) {
      assistantMsg.text = await callProviderOnce(provider, cfg, chat, signal);
    }
  } catch (err) {
    if (err.name === "AbortError") {
      if (!assistantMsg.text) {
        assistantMsg.text = "_(Đã dừng tạo lời giải)_";
      }
    } else {
      assistantMsg.error = `${err.message}\n\nGợi ý: Kiểm tra lại Base URL, API Key hoặc Model ID trong "Cài đặt API & Prompt".`;
    }
  } finally {
    clearTimeout(pendingTimer);
    setGeneratingState(false);
    state.abortController = null;
    chat.updatedAt = Date.now();
    saveChats();
    renderHistoryList();
    renderMessages();
  }
}

// Settings Modal
function saveCurrentTabToDraft() {
  if (!state.draftProviders || !state.editingProvider) return;
  const id = state.editingProvider;
  const meta = PROVIDERS[id];
  state.draftProviders[id] = {
    ...state.draftProviders[id],
    baseUrl: el.providerBaseUrlInput.value.trim() || meta.defaultBaseUrl,
    apiKey: el.apiKeyInput.value.trim(),
    model: el.customModelInput.value.trim() || meta.defaultModel,
  };
}

function renderSettingsProviderTab(providerId) {
  state.editingProvider = providerId;
  const meta = PROVIDERS[providerId];
  const draft = state.draftProviders[providerId];

  el.providerTabs.querySelectorAll(".provider-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.provider === providerId);
  });

  el.apiKeyLabel.textContent = `${meta.label} API Key`;
  el.providerBaseUrlInput.placeholder = meta.defaultBaseUrl;
  el.providerBaseUrlInput.value = draft.baseUrl || meta.defaultBaseUrl;
  el.apiKeyInput.value = draft.apiKey ?? meta.defaultApiKey;
  el.customModelInput.placeholder = meta.defaultModel;
  el.customModelInput.value = draft.model || meta.defaultModel;
  el.baseUrlHint.textContent = meta.baseUrlHint;
  el.apiKeyHint.textContent = meta.apiKeyHint;
  el.resetApiKeyBtn.classList.toggle("hidden", providerId !== "gemini");
  el.modelStatusHint.textContent = `Nhấn "Tải danh sách" để lấy các model từ ${meta.label}.`;

  // Render quick Base URL presets
  if (meta.presets.length > 0 && providerId !== "gemini") {
    el.providerPresetsWrap.classList.remove("hidden");
    el.providerPresets.innerHTML = "";
    for (const preset of meta.presets) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-chip";
      btn.textContent = preset.label;
      btn.addEventListener("click", () => {
        el.providerBaseUrlInput.value = preset.url;
        el.customModelInput.value = preset.model;
        showToast(`Đã điền cấu hình ${preset.label}`);
      });
      el.providerPresets.appendChild(btn);
    }
  } else {
    el.providerPresetsWrap.classList.add("hidden");
    el.providerPresets.innerHTML = "";
  }
}

function openSettingsModal() {
  state.draftProviders = JSON.parse(JSON.stringify(state.settings.providers));
  el.maxTokensInput.value = String(state.settings.maxTokens || 4096);
  el.temperatureInput.value = String(state.settings.temperature ?? 0.2);
  el.temperatureVal.textContent = String(state.settings.temperature ?? 0.2);
  el.systemPromptInput.value = state.settings.systemPrompt;
  renderSettingsProviderTab(getActiveProviderId());
  el.settingsModal.classList.remove("hidden");
  closeSidebar();
}

function closeSettingsModal() {
  state.draftProviders = null;
  el.settingsModal.classList.add("hidden");
}

async function fetchAvailableModels() {
  const providerId = state.editingProvider || getActiveProviderId();
  const meta = PROVIDERS[providerId];
  const baseUrl = (el.providerBaseUrlInput.value.trim() || meta.defaultBaseUrl).replace(/\/+$/, "");
  const tempKey = el.apiKeyInput.value.trim();

  el.refreshModelsBtn.disabled = true;
  el.refreshModelsBtn.textContent = "Đang tải...";
  el.modelStatusHint.textContent = `Đang kiểm tra danh sách model từ ${meta.label}...`;

  try {
    let models = [];
    if (state.useProxy) {
      const headers = {};
      if (tempKey && !(providerId === "gemini" && tempKey === DEFAULT_GEMINI_API_KEY)) {
        headers["x-custom-api-key"] = tempKey;
      }
      const query = new URLSearchParams({ provider: providerId, baseUrl });
      const res = await fetch(`/api/models?${query.toString()}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tải model.");
      models = data.models || [];
    } else if (providerId === "gemini") {
      const effectiveKey = tempKey || DEFAULT_GEMINI_API_KEY;
      const res = await fetch(`${baseUrl}/models?key=${encodeURIComponent(effectiveKey)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Không thể tải model.");
      models = (data.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m) => ({ id: (m.name || "").replace(/^models\//, "") }));
    } else if (providerId === "openai") {
      const url = baseUrl.endsWith("/models") ? baseUrl : `${baseUrl}/models`;
      const headers = tempKey ? { Authorization: `Bearer ${tempKey}` } : {};
      const res = await fetch(url, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Không thể tải model.");
      const list = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : [];
      models = list.map((m) => ({ id: m.id || m.name })).filter((m) => Boolean(m.id));
    } else if (providerId === "anthropic") {
      const url = baseUrl.endsWith("/models") ? baseUrl : `${baseUrl}/models`;
      const headers = {
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
        ...(tempKey ? { "x-api-key": tempKey } : {}),
      };
      const res = await fetch(url, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Không thể tải model.");
      models = (data.data || []).map((m) => ({ id: m.id })).filter((m) => Boolean(m.id));
    }

    if (models.length > 0) {
      const ids = models.map((m) => m.id);
      if (state.draftProviders?.[providerId]) {
        state.draftProviders[providerId].fetchedModels = ids;
      }
      state.settings.providers[providerId].fetchedModels = ids;
      if (!el.customModelInput.value.trim()) {
        el.customModelInput.value = ids[0];
      }
      if (providerId === getActiveProviderId()) {
        syncQuickSelectors();
      }
      el.modelStatusHint.textContent = `Đã tìm thấy ${models.length} model khả dụng.`;
      showToast(`Đã tải ${models.length} model (${meta.shortLabel})!`);
    } else {
      el.modelStatusHint.textContent = "Không tìm thấy model khả dụng.";
    }
  } catch (err) {
    el.modelStatusHint.textContent = `Lỗi: ${err.message}`;
  } finally {
    el.refreshModelsBtn.disabled = false;
    el.refreshModelsBtn.textContent = "Tải danh sách";
  }
}

// Lightbox
function openLightbox(src) {
  el.lightboxImage.src = src;
  el.lightboxModal.classList.remove("hidden");
}

function closeLightbox() {
  el.lightboxModal.classList.add("hidden");
  el.lightboxImage.src = "";
}

// Textarea Auto-Resize
function autoResizeTextarea() {
  el.promptInput.style.height = "auto";
  el.promptInput.style.height = `${Math.min(el.promptInput.scrollHeight, 150)}px`;
}

// Event Listeners
function bindEvents() {
  el.openSidebarBtn.addEventListener("click", openSidebar);
  el.closeSidebarBtn.addEventListener("click", closeSidebar);
  el.sidebarBackdrop.addEventListener("click", closeSidebar);

  el.newChatBtn.addEventListener("click", startNewChat);
  el.mobileNewChatBtn.addEventListener("click", startNewChat);

  el.clearHistoryBtn.addEventListener("click", () => {
    if (state.chats.length === 0) return;
    if (confirm("Bạn có chắc muốn xóa toàn bộ lịch sử giải bài?")) {
      state.chats = [];
      state.activeChatId = null;
      saveChats();
      renderHistoryList();
      renderMessages();
    }
  });

  el.themeToggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  el.quickProviderSelect.addEventListener("change", () => {
    const nextProvider = el.quickProviderSelect.value;
    if (!PROVIDERS[nextProvider]) return;
    state.settings.activeProvider = nextProvider;
    syncQuickSelectors();
    saveSettings();
    const cfg = getProviderConfig(nextProvider);
    if (!cfg.apiKey && nextProvider !== "gemini" && !cfg.baseUrl.includes("localhost")) {
      showToast(`Đã chọn ${PROVIDERS[nextProvider].shortLabel}. Hãy nhập API Key trong Cài đặt.`);
    } else {
      showToast(`Đã chuyển sang ${PROVIDERS[nextProvider].shortLabel} (${cfg.model})`);
    }
  });

  el.quickModelSelect.addEventListener("change", () => {
    const cfg = getProviderConfig();
    cfg.model = el.quickModelSelect.value;
    saveSettings();
    showToast(`Đã chuyển sang ${cfg.model}`);
  });

  // Subject chips
  el.subjectChipsBar.querySelectorAll(".subject-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      setSubject(chip.dataset.subject);
    });
  });

  // Sample homework cards
  document.querySelectorAll(".sample-card").forEach((card) => {
    card.addEventListener("click", () => {
      const subj = card.dataset.subject || "Tự động";
      const prompt = card.dataset.prompt || "";
      setSubject(subj);
      submitUserMessage(prompt);
    });
  });

  // Camera & Upload
  el.cameraBtn.addEventListener("click", () => el.cameraInput.click());
  el.welcomeCameraBtn.addEventListener("click", () => el.cameraInput.click());
  el.uploadBtn.addEventListener("click", () => el.imageInput.click());
  el.welcomeUploadBtn.addEventListener("click", () => el.imageInput.click());

  el.cameraInput.addEventListener("change", (e) => {
    addImageFiles(e.target.files);
    e.target.value = "";
  });
  el.imageInput.addEventListener("change", (e) => {
    addImageFiles(e.target.files);
    e.target.value = "";
  });

  // Paste image into prompt
  document.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles = [];
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      addImageFiles(imageFiles);
      showToast("Đã dán ảnh đề bài!");
    }
  });

  // Drag & Drop images
  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    if (e.dataTransfer?.types?.includes("Files")) {
      dragDepth++;
      el.dropOverlay.classList.remove("hidden");
    }
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) el.dropOverlay.classList.add("hidden");
  });
  window.addEventListener("dragover", (e) => {
    e.preventDefault();
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    el.dropOverlay.classList.add("hidden");
    if (e.dataTransfer?.files?.length) {
      addImageFiles(e.dataTransfer.files);
    }
  });

  // Input & Submit
  el.promptInput.addEventListener("input", autoResizeTextarea);
  el.promptInput.addEventListener("keydown", (e) => {
    // Enter submits on desktop, Shift+Enter makes newline; on touch devices Enter makes newline naturally or submits when hardware keyboard used
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      const isCoarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches;
      if (!isCoarsePointer) {
        e.preventDefault();
        submitUserMessage();
      }
    }
  });
  el.sendBtn.addEventListener("click", () => submitUserMessage());

  // Settings Modal
  el.openSettingsBtn.addEventListener("click", openSettingsModal);
  el.openSettingsSidebarBtn.addEventListener("click", openSettingsModal);
  el.closeSettingsBtn.addEventListener("click", closeSettingsModal);
  el.cancelSettingsBtn.addEventListener("click", closeSettingsModal);
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) closeSettingsModal();
  });

  el.providerTabs.querySelectorAll(".provider-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const next = tab.dataset.provider;
      if (!PROVIDERS[next] || next === state.editingProvider) return;
      saveCurrentTabToDraft();
      renderSettingsProviderTab(next);
    });
  });

  el.toggleApiKeyVisBtn.addEventListener("click", () => {
    const isPass = el.apiKeyInput.type === "password";
    el.apiKeyInput.type = isPass ? "text" : "password";
    el.toggleApiKeyVisBtn.textContent = isPass ? "Ẩn" : "Hiện";
  });

  el.resetApiKeyBtn.addEventListener("click", () => {
    el.apiKeyInput.value = DEFAULT_GEMINI_API_KEY;
    showToast("Đã khôi phục Gemini API Key mặc định.");
  });

  el.resetPromptBtn.addEventListener("click", () => {
    el.systemPromptInput.value = DEFAULT_SYSTEM_PROMPT;
    showToast("Đã khôi phục Prompt mặc định.");
  });

  el.temperatureInput.addEventListener("input", () => {
    el.temperatureVal.textContent = el.temperatureInput.value;
  });

  el.refreshModelsBtn.addEventListener("click", fetchAvailableModels);

  el.saveSettingsBtn.addEventListener("click", () => {
    saveCurrentTabToDraft();
    state.settings.activeProvider = state.editingProvider;
    state.settings.providers = state.draftProviders;
    state.settings.maxTokens = Math.max(256, Number(el.maxTokensInput.value) || 4096);
    state.settings.temperature = Number(el.temperatureInput.value) ?? 0.2;
    state.settings.systemPrompt = el.systemPromptInput.value.trim() || DEFAULT_SYSTEM_PROMPT;

    syncQuickSelectors();
    saveSettings();
    closeSettingsModal();
    const cfg = getProviderConfig();
    showToast(`Đã lưu! Đang dùng ${PROVIDERS[getActiveProviderId()].shortLabel} (${cfg.model})`);
  });

  // Lightbox
  el.closeLightboxBtn.addEventListener("click", closeLightbox);
  el.lightboxModal.addEventListener("click", (e) => {
    if (e.target === el.lightboxModal) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeLightbox();
      closeSettingsModal();
      closeSidebar();
    }
  });
}

// Init
async function init() {
  initTheme();
  loadSettings();
  loadChats();
  bindEvents();
  renderHistoryList();
  renderMessages();
  await detectBackendProxy();
}

document.addEventListener("DOMContentLoaded", init);
