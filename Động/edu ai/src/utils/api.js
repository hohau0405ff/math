export const SUBJECTS = [
  { id: "Tự động", label: "Tự động", icon: "✨" },
  { id: "Toán học", label: "Toán", icon: "📐" },
  { id: "Vật lý", label: "Vật lý", icon: "⚡" },
  { id: "Hóa học", label: "Hóa học", icon: "🧪" },
  { id: "Sinh học", label: "Sinh học", icon: "🧬" },
  { id: "Tiếng Anh", label: "Tiếng Anh", icon: "🔤" },
  { id: "Ngữ văn", label: "Ngữ văn", icon: "📖" },
  { id: "Lịch sử", label: "Lịch sử", icon: "🏛️" },
  { id: "Địa lý", label: "Địa lý", icon: "🌍" },
  { id: "Tin học", label: "Tin học", icon: "💻" },
];

export const SAMPLE_PROMPTS = [
  {
    subject: "Toán học",
    tag: "📐 Toán học",
    title: "Giải phương trình chứa ẩn ở mẫu",
    prompt:
      "Giải phương trình sau: $\\frac{x + 1}{x - 2} + \\frac{x - 1}{x + 2} = \\frac{2(x^2 + 2)}{x^2 - 4}$",
  },
  {
    subject: "Vật lý",
    tag: "⚡ Vật lý",
    title: "Chuyển động chậm dần đều & quãng đường",
    prompt:
      "Một ô tô đang chạy với vận tốc 54 km/h thì hãm phanh chuyển động chậm dần đều và dừng lại sau 10 giây. Tính gia tốc của xe và quãng đường xe đi được kể từ lúc hãm phanh đến khi dừng hẳn.",
  },
  {
    subject: "Hóa học",
    tag: "🧪 Hóa học",
    title: "Phản ứng Fe tác dụng với dung dịch HCl",
    prompt:
      "Cho 5,6 gam sắt (Fe) tác dụng hoàn toàn với dung dịch HCl dư. Viết phương trình hóa học và tính thể tích khí H2 thu được (ở đkc 25°C, 1 bar).",
  },
  {
    subject: "Tiếng Anh",
    tag: "🔤 Tiếng Anh",
    title: "Trắc nghiệm ngữ pháp thì quá khứ hoàn thành",
    prompt:
      "Chọn đáp án đúng: By the time we arrived at the station, the train ______.\nA. has already left\nB. had already left\nC. already left\nD. was already leaving",
  },
];

export const OPENAI_PRESETS = [
  { label: "OpenAI", url: "https://api.openai.com/v1", model: "gpt-4o" },
  { label: "OpenRouter", url: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  { label: "DeepSeek", url: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  { label: "Groq", url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  { label: "Ollama (Local)", url: "http://localhost:11434/v1", model: "qwen2.5:latest" },
];

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || data.message || `Lỗi HTTP ${res.status}`);
  }
  return data;
}

// Auth APIs
export const fetchAuthMe = () => requestJson("/api/auth/me", { method: "GET" });

export const loginEduShare = ({ email, password, edushareUrl }) =>
  requestJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, edushareUrl }),
  });

export const verifySsoToken = (token) =>
  requestJson("/api/auth/sso", {
    method: "POST",
    body: JSON.stringify({ token }),
  });

export const logoutUser = () => requestJson("/api/auth/logout", { method: "POST" });

// Public Config & Models
export const fetchPublicConfig = () => requestJson("/api/config/public", { method: "GET" });

export const fetchModelsForProfile = ({ profileId, provider, baseUrl, customKey }) => {
  const query = profileId
    ? new URLSearchParams({ profileId })
    : new URLSearchParams({ provider, baseUrl });
  const headers = customKey ? { "x-custom-api-key": customKey } : {};
  return requestJson(`/api/models?${query.toString()}`, { method: "GET", headers });
};

// Admin APIs
export const fetchAdminState = () => requestJson("/api/admin/state", { method: "GET" });

export const saveAdminProfile = (profile) =>
  requestJson("/api/admin/profiles", {
    method: "POST",
    body: JSON.stringify(profile),
  });

export const deleteAdminProfile = (id) =>
  requestJson(`/api/admin/profiles/${encodeURIComponent(id)}`, { method: "DELETE" });

export const testAdminProfile = (id) =>
  requestJson(`/api/admin/profiles/${encodeURIComponent(id)}/test`, { method: "POST" });

export const updateAdminSettings = (payload) =>
  requestJson("/api/admin/settings", {
    method: "PUT",
    body: JSON.stringify(payload),
  });

export const testEduShareEndpoint = (edushareAuthUrl) =>
  requestJson("/api/admin/test-edushare", {
    method: "POST",
    body: JSON.stringify({ edushareAuthUrl }),
  });

export const clearAdminLogs = () => requestJson("/api/admin/logs", { method: "DELETE" });

// Conversations (Redis RAM + MariaDB)
export const fetchServerChats = () => requestJson("/api/chats", { method: "GET" });

export const fetchServerChatDetail = (id) =>
  requestJson(`/api/chats/${encodeURIComponent(id)}`, { method: "GET" });

export const saveServerChat = (chat) =>
  requestJson("/api/chats", {
    method: "POST",
    body: JSON.stringify(chat),
  });

export const deleteServerChat = (id) =>
  requestJson(`/api/chats/${encodeURIComponent(id)}`, { method: "DELETE" });

export const clearServerChats = () => requestJson("/api/chats", { method: "DELETE" });

// Image Compression
export async function compressImageFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });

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
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      const compressedUrl = canvas.toDataURL("image/jpeg", 0.86);
      resolve({
        mimeType: "image/jpeg",
        base64: compressedUrl.split(",")[1],
        dataUrl: compressedUrl,
      });
    };
    img.onerror = () => {
      const [prefix, base64] = dataUrl.split(",");
      const mimeType = prefix.match(/data:(.*?);/)?.[1] || "image/jpeg";
      resolve({ mimeType, base64, dataUrl });
    };
    img.src = dataUrl;
  });
}

// Payload Builders & Stream Parser
function formatUserText(msg) {
  let text = msg.text || "";
  if (msg.subject && msg.subject !== "Tự động") {
    text = `[Môn học được chọn: ${msg.subject}]\n${text}`.trim();
  }
  if (!text && Array.isArray(msg.images) && msg.images.length > 0) {
    text = "Hãy đọc đề bài trong ảnh và giải chi tiết theo đúng cấu trúc yêu cầu.";
  }
  return text;
}

export function buildProviderPayload({
  provider,
  model,
  messages,
  systemPrompt,
  temperature,
  maxTokens,
  stream,
}) {
  const validMsgs = messages.filter((m) => !(m.role === "assistant" && (m.error || !m.text)));

  if (provider === "gemini") {
    const contents = validMsgs.map((msg) => {
      if (msg.role === "assistant") {
        return { role: "model", parts: [{ text: msg.text }] };
      }
      const parts = [];
      for (const img of msg.images || []) {
        parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
      }
      const userText = formatUserText(msg);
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
    const formatted = [{ role: "system", content: systemPrompt }];
    for (const msg of validMsgs) {
      if (msg.role === "assistant") {
        formatted.push({ role: "assistant", content: msg.text });
        continue;
      }
      const images = msg.images || [];
      const userText = formatUserText(msg);
      if (images.length === 0) {
        formatted.push({ role: "user", content: userText });
      } else {
        const content = [];
        if (userText) content.push({ type: "text", text: userText });
        for (const img of images) {
          content.push({ type: "image_url", image_url: { url: img.dataUrl } });
        }
        formatted.push({ role: "user", content });
      }
    }
    return { model, messages: formatted, temperature, max_tokens: maxTokens, stream };
  }

  if (provider === "anthropic") {
    const formatted = validMsgs.map((msg) => {
      if (msg.role === "assistant") {
        return { role: "assistant", content: msg.text };
      }
      const images = msg.images || [];
      const userText = formatUserText(msg);
      if (images.length === 0) {
        return { role: "user", content: userText };
      }
      const content = images.map((img) => ({
        type: "image",
        source: { type: "base64", media_type: img.mimeType, data: img.base64 },
      }));
      if (userText) content.push({ type: "text", text: userText });
      return { role: "user", content };
    });
    return {
      model,
      system: systemPrompt,
      messages: formatted,
      temperature,
      max_tokens: maxTokens,
      stream,
    };
  }

  throw new Error(`Chuẩn API không hợp lệ: ${provider}`);
}

function extractStreamDelta(provider, parsed) {
  if (!parsed || typeof parsed !== "object") return "";
  if (provider === "gemini") {
    const parts = parsed?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return "";
    return parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
  }
  if (provider === "openai") {
    return typeof parsed?.choices?.[0]?.delta?.content === "string"
      ? parsed.choices[0].delta.content
      : "";
  }
  if (provider === "anthropic") {
    if (parsed.type === "error") {
      throw new Error(parsed.error?.message || "Claude stream error");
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
      throw new Error(data?.candidates?.[0]?.finishReason || "Gemini không trả về lời giải.");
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
    if (!text) throw new Error("OpenAI API không trả về nội dung.");
    return text;
  }
  if (provider === "anthropic") {
    const text = Array.isArray(data?.content)
      ? data.content.filter((b) => b.type === "text").map((b) => b.text).join("")
      : "";
    if (!text) throw new Error("Claude API không trả về nội dung.");
    return text;
  }
  return "";
}

export async function generateSolution({
  profileId,
  provider,
  baseUrl,
  customApiKey,
  model,
  messages,
  systemPrompt,
  temperature,
  maxTokens,
  signal,
  onChunk,
}) {
  const headers = { "Content-Type": "application/json" };
  if (customApiKey) headers["x-custom-api-key"] = customApiKey;

  const attempt = async (stream) => {
    const payload = buildProviderPayload({
      provider,
      model,
      messages,
      systemPrompt,
      temperature,
      maxTokens,
      stream,
    });

    const response = await fetch("/api/generate", {
      method: "POST",
      credentials: "same-origin",
      headers,
      signal,
      body: JSON.stringify({
        profileId: customApiKey ? "" : profileId,
        provider,
        baseUrl,
        model,
        stream,
        payload,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || errData.detail || `Lỗi API (${response.status})`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (!stream || (contentType.includes("application/json") && !contentType.includes("text/event-stream"))) {
      const json = await response.json();
      const text = extractOnceText(provider, json);
      onChunk(text, true);
      return text;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";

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
          const delta = extractStreamDelta(provider, parsed);
          if (delta) {
            fullText += delta;
            onChunk(fullText, true);
          }
        } catch (err) {
          if (err.message?.includes("stream error")) throw err;
        }
      }
    }

    return fullText;
  };

  try {
    const streamed = await attempt(true);
    if (streamed) return streamed;
    return await attempt(false);
  } catch (err) {
    if (err.name === "AbortError") throw err;
    // Retry once without streaming if streaming failed before emitting text
    return await attempt(false);
  }
}
