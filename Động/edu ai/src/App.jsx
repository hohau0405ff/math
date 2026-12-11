import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdminDashboard from "./components/AdminDashboard";
import ChatMessage from "./components/ChatMessage";
import Composer from "./components/Composer";
import {
  MoonIcon,
  NewChatIcon,
  ShieldIcon,
  SidebarToggleIcon,
  SunIcon,
} from "./components/Icons";
import LoginModal from "./components/LoginModal";
import Sidebar from "./components/Sidebar";
import UserSettingsModal from "./components/UserSettingsModal";
import {
  SAMPLE_PROMPTS,
  clearServerChats,
  compressImageFile,
  deleteServerChat,
  fetchAuthMe,
  fetchPublicConfig,
  fetchServerChatDetail,
  fetchServerChats,
  generateSolution,
  logoutUser,
  saveServerChat,
  verifySsoToken,
} from "./utils/api";

function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem("giasu_theme_v2");
    if (saved) return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
  });

  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const [guestMode, setGuestMode] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const [publicConfig, setPublicConfig] = useState({
    profiles: [],
    ai: { temperature: 0.2, maxTokens: 4096, systemPrompt: "" },
    auth: { allowGuest: true, allowUserCustomKey: true, edushareAuthUrl: "" },
  });

  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [userSettings, setUserSettings] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("giasu_user_settings_v2") || "{}");
    } catch {
      return {};
    }
  });

  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [temporaryMode, setTemporaryMode] = useState(false);
  const [promptText, setPromptText] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("Tự động");
  const [attachments, setAttachments] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const [showUserSettings, setShowUserSettings] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState("");

  const abortRef = useRef(null);
  const chatScrollRef = useRef(null);
  const toastTimerRef = useRef(null);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2600);
  }, []);

  // Theme effect
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("giasu_theme_v2", theme);
  }, [theme]);

  const loadPublic = useCallback(async () => {
    const cfg = await fetchPublicConfig();
    setPublicConfig(cfg);
    const profiles = cfg.profiles || [];
    if (profiles.length > 0) {
      setSelectedProfileId((prev) => {
        if (prev && profiles.some((p) => p.id === prev)) return prev;
        const def = profiles.find((p) => p.isDefault) || profiles[0];
        setSelectedModel(def.defaultModel);
        return def.id;
      });
    }
  }, []);

  // Bootstrap auth, SSO token, and public config
  useEffect(() => {
    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const ssoToken = params.get("sso_token");
        if (ssoToken) {
          try {
            const ssoRes = await verifySsoToken(ssoToken);
            setUser(ssoRes.user);
            notify(`Đăng nhập SSO EduShare thành công: ${ssoRes.user.name}`);
          } catch (err) {
            notify(`SSO thất bại: ${err.message}`);
          } finally {
            params.delete("sso_token");
            const clean = params.toString();
            const nextUrl = `${window.location.pathname}${clean ? `?${clean}` : ""}`;
            window.history.replaceState({}, "", nextUrl);
          }
        }

        const [meRes] = await Promise.all([fetchAuthMe(), loadPublic()]);
        if (meRes.user) {
          setUser(meRes.user);
        } else if (!meRes.authConfig?.allowGuest) {
          setShowLoginModal(true);
        } else {
          // Prompt login smoothly on first visit unless user already chose guest
          const skipped = sessionStorage.getItem("giasu_guest_session") === "1";
          if (skipped) setGuestMode(true);
          else setShowLoginModal(true);
        }
      } catch (err) {
        notify(`Không thể tải cấu hình máy chủ: ${err.message}`);
      } finally {
        setBooting(false);
      }
    })();
  }, [loadPublic, notify]);

  // Scoped chat history per user ID (synced with Redis RAM + MariaDB)
  const chatStorageKey = `giasu_chats_v2_${user?.id || "guest"}`;

  const syncServerChats = useCallback(async () => {
    try {
      const res = await fetchServerChats();
      if (Array.isArray(res.chats)) {
        setChats((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          return res.chats.map((summary) => {
            const existing = prevMap.get(summary.id);
            return existing?.messages ? { ...summary, messages: existing.messages } : { ...summary, messages: [] };
          });
        });
        return;
      }
    } catch {
      // Fallback to localStorage if server unavailable
    }
    try {
      const raw = localStorage.getItem(chatStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setChats(Array.isArray(parsed) ? parsed : []);
    } catch {
      setChats([]);
    }
  }, [chatStorageKey]);

  useEffect(() => {
    setActiveChatId(null);
    if (!booting) {
      syncServerChats();
    }
  }, [user?.id, booting, syncServerChats]);

  const persistChatsLocal = useCallback(
    (nextChats) => {
      try {
        localStorage.setItem(chatStorageKey, JSON.stringify(nextChats));
      } catch {
        try {
          const compact = nextChats.slice(0, 20).map((c, idx) => ({
            ...c,
            messages: c.messages.map((m) => ({ ...m, images: idx > 2 ? [] : m.images })),
          }));
          localStorage.setItem(chatStorageKey, JSON.stringify(compact));
        } catch {
          // ignore storage quota
        }
      }
    },
    [chatStorageKey]
  );

  const handleSelectChat = useCallback(
    async (chatId) => {
      setActiveChatId(chatId);
      const localChat = chats.find((c) => c.id === chatId);
      if (localChat?.subject) setSelectedSubject(localChat.subject);
      if (localChat && localChat.messages && localChat.messages.length > 0) return;
      try {
        const res = await fetchServerChatDetail(chatId);
        if (res.chat) {
          setChats((prev) => prev.map((c) => (c.id === chatId ? res.chat : c)));
          if (res.chat.subject) setSelectedSubject(res.chat.subject);
        }
      } catch {
        // ignore if not found
      }
    },
    [chats]
  );

  const activeProfile = useMemo(() => {
    const profiles = publicConfig.profiles || [];
    return (
      profiles.find((p) => p.id === selectedProfileId) ||
      profiles.find((p) => p.isDefault) ||
      profiles[0] ||
      null
    );
  }, [publicConfig.profiles, selectedProfileId]);

  useEffect(() => {
    if (activeProfile && !activeProfile.models?.includes(selectedModel)) {
      setSelectedModel(activeProfile.defaultModel);
    }
  }, [activeProfile, selectedModel]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [activeChat?.messages?.length]);

  const addImageFiles = useCallback(
    async (fileList) => {
      const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
      if (files.length === 0) return;

      const added = [];
      for (const file of files) {
        if (attachments.length + added.length >= 4) {
          notify("Tối đa 4 ảnh cho mỗi câu hỏi.");
          break;
        }
        try {
          const processed = await compressImageFile(file);
          added.push({
            id: uid("img"),
            name: file.name || "homework.jpg",
            ...processed,
          });
        } catch (err) {
          notify(err.message);
        }
      }
      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added]);
      }
    },
    [attachments.length, notify]
  );

  // Global paste & drag-drop for images
  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imgs = [];
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imgs.push(file);
        }
      }
      if (imgs.length > 0) {
        e.preventDefault();
        addImageFiles(imgs);
        notify("Đã dán ảnh đề bài!");
      }
    };

    let dragDepth = 0;
    const onDragEnter = (e) => {
      if (e.dataTransfer?.types?.includes("Files")) {
        dragDepth += 1;
        setIsDragging(true);
      }
    };
    const onDragLeave = () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setIsDragging(false);
    };
    const onDragOver = (e) => e.preventDefault();
    const onDrop = (e) => {
      e.preventDefault();
      dragDepth = 0;
      setIsDragging(false);
      if (e.dataTransfer?.files?.length) {
        addImageFiles(e.dataTransfer.files);
      }
    };

    document.addEventListener("paste", onPaste);
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("paste", onPaste);
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [addImageFiles, notify]);

  const runAssistantTurn = async (targetChatId, conversationMessages) => {
    const useCustom = Boolean(
      publicConfig.auth?.allowUserCustomKey && userSettings.useCustomKey && userSettings.customApiKey
    );

    const provider = useCustom
      ? userSettings.customProvider || "gemini"
      : activeProfile?.provider || "gemini";
    const model = useCustom
      ? userSettings.customModel || "gemini-3.8-flash"
      : selectedModel || activeProfile?.defaultModel || "gemini-3.8-flash";
    const profileLabel = useCustom
      ? `Cá nhân (${provider})`
      : `${activeProfile?.name || provider} • ${model}`;

    if (!useCustom && !activeProfile) {
      notify("Chưa có API Profile nào được Admin bật.");
      return;
    }

    const assistantMsgId = uid("msg");
    const initialAssistant = {
      id: assistantMsgId,
      role: "assistant",
      text: "",
      modelLabel: profileLabel,
      error: null,
    };

    const withPlaceholder = [...conversationMessages, initialAssistant];
    setChats((prev) =>
      prev.map((c) =>
        c.id === targetChatId ? { ...c, updatedAt: Date.now(), messages: withPlaceholder } : c
      )
    );

    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    let latestText = "";
    let errorMsg = null;

    try {
      latestText = await generateSolution({
        profileId: activeProfile?.id || "",
        provider,
        baseUrl: useCustom ? userSettings.customBaseUrl : "",
        customApiKey: useCustom ? userSettings.customApiKey : "",
        model,
        messages: conversationMessages,
        systemPrompt: userSettings.systemPrompt || publicConfig.ai?.systemPrompt || "",
        temperature: userSettings.temperature ?? publicConfig.ai?.temperature ?? 0.2,
        maxTokens: userSettings.maxTokens ?? publicConfig.ai?.maxTokens ?? 4096,
        signal: controller.signal,
        onChunk: (accumulated) => {
          latestText = accumulated;
          setChats((prev) =>
            prev.map((c) => {
              if (c.id !== targetChatId) return c;
              return {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: accumulated } : m
                ),
              };
            })
          );
          if (chatScrollRef.current) {
            chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
          }
        },
      });
    } catch (err) {
      if (err.name === "AbortError") {
        if (!latestText) latestText = "_(Đã dừng tạo lời giải)_";
      } else {
        errorMsg = err.message;
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
      let finishedChat = null;
      setChats((prev) => {
        const updated = prev.map((c) => {
          if (c.id !== targetChatId) return c;
          finishedChat = {
            ...c,
            updatedAt: Date.now(),
            messages: c.messages.map((m) =>
              m.id === assistantMsgId
                ? { ...m, text: latestText, error: errorMsg }
                : m
            ),
          };
          return finishedChat;
        });
        persistChatsLocal(updated);
        return updated;
      });
      if (finishedChat) {
        saveServerChat(finishedChat).catch(() => {});
      }
    }
  };

  const handleSend = async (overrideText = null, overrideSubject = null) => {
    if (isGenerating) return;
    if (!user && !publicConfig.auth?.allowGuest) {
      setShowLoginModal(true);
      return;
    }

    const text = (overrideText !== null ? overrideText : promptText).trim();
    const imgs = overrideText !== null ? [] : [...attachments];
    const subj = overrideSubject || selectedSubject;

    if (!text && imgs.length === 0) return;

    const userMsg = {
      id: uid("msg"),
      role: "user",
      text,
      images: imgs,
      subject: subj,
    };

    let targetChatId = activeChatId;
    let nextMessages;

    if (!activeChat) {
      targetChatId = uid("chat");
      nextMessages = [userMsg];
      const newChat = {
        id: targetChatId,
        title: (text || "Bài tập từ hình ảnh").replace(/\s+/g, " ").slice(0, 48),
        subject: subj,
        isTemporary: Boolean(temporaryMode || !user),
        updatedAt: Date.now(),
        messages: nextMessages,
      };
      const nextChats = [newChat, ...chats];
      setChats(nextChats);
      setActiveChatId(targetChatId);
      persistChatsLocal(nextChats);
    } else {
      nextMessages = [...activeChat.messages, userMsg];
      const nextChats = chats.map((c) =>
        c.id === targetChatId
          ? { ...c, subject: subj, updatedAt: Date.now(), messages: nextMessages }
          : c
      );
      setChats(nextChats);
      persistChatsLocal(nextChats);
    }

    if (overrideText === null) {
      setPromptText("");
      setAttachments([]);
    }

    await runAssistantTurn(targetChatId, nextMessages);
  };

  const handleRegenerate = async () => {
    if (isGenerating || !activeChat) return;
    const msgs = [...activeChat.messages];
    if (msgs[msgs.length - 1]?.role === "assistant") {
      msgs.pop();
    }
    await runAssistantTurn(activeChat.id, msgs);
  };

  const handleDeleteChat = (chatId) => {
    const next = chats.filter((c) => c.id !== chatId);
    setChats(next);
    if (activeChatId === chatId) setActiveChatId(null);
    persistChatsLocal(next);
    deleteServerChat(chatId).catch(() => {});
  };

  const handleClearHistory = () => {
    if (!window.confirm("Bạn có chắc muốn xóa toàn bộ lịch sử bài tập?")) return;
    setChats([]);
    setActiveChatId(null);
    persistChatsLocal([]);
    clearServerChats().catch(() => {});
  };

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    setUser(null);
    setShowAdmin(false);
    if (!publicConfig.auth?.allowGuest) {
      setShowLoginModal(true);
    } else {
      sessionStorage.removeItem("giasu_guest_session");
      setShowLoginModal(true);
    }
    notify("Đã đăng xuất.");
  };

  const handleSaveUserSettings = (next) => {
    setUserSettings(next);
    localStorage.setItem("giasu_user_settings_v2", JSON.stringify(next));
  };

  if (booting) {
    return (
      <div className="boot-screen">
        <div className="boot-spinner" />
        <p>Đang khởi động Gia Sư AI...</p>
      </div>
    );
  }

  if (showAdmin && user?.isAdmin) {
    return (
      <>
        <AdminDashboard
          onClose={() => setShowAdmin(false)}
          onRefreshPublicConfig={loadPublic}
          onNotify={notify}
        />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  const cameraQuickInputId = "welcome-camera-input";
  const uploadQuickInputId = "welcome-upload-input";

  return (
    <div className="gpt-shell">
      <Sidebar
        isOpen={mobileSidebarOpen}
        isCollapsed={desktopSidebarCollapsed}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onToggleCollapse={() => setDesktopSidebarCollapsed((v) => !v)}
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={handleSelectChat}
        onNewChat={() => {
          if (isGenerating) abortRef.current?.abort();
          setActiveChatId(null);
          setAttachments([]);
        }}
        onDeleteChat={handleDeleteChat}
        onClearHistory={handleClearHistory}
        user={user}
        onOpenLogin={() => setShowLoginModal(true)}
        onLogout={handleLogout}
        onOpenUserSettings={() => setShowUserSettings(true)}
        onOpenAdmin={() => setShowAdmin(true)}
      />

      <main className="gpt-main">
        {/* Topbar */}
        <header className="gpt-topbar">
          <div className="gpt-topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Mở menu"
            >
              <SidebarToggleIcon />
            </button>

            {desktopSidebarCollapsed && (
              <button
                type="button"
                className="icon-btn desktop-only"
                onClick={() => setDesktopSidebarCollapsed(false)}
                title="Mở thanh bên"
              >
                <SidebarToggleIcon />
              </button>
            )}

            {/* ChatGPT-style Model & Profile Picker */}
            <div className="gpt-model-switcher">
              {userSettings.useCustomKey && userSettings.customApiKey ? (
                <span className="custom-key-badge">
                  🔑 BYOK: {userSettings.customProvider} • {userSettings.customModel}
                </span>
              ) : (
                <>
                  <select
                    className="gpt-select-profile"
                    value={activeProfile?.id || ""}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedProfileId(nextId);
                      const found = publicConfig.profiles.find((p) => p.id === nextId);
                      if (found) setSelectedModel(found.defaultModel);
                    }}
                    aria-label="Chọn API Profile"
                  >
                    {publicConfig.profiles.length === 0 ? (
                      <option value="">Chưa bật API</option>
                    ) : (
                      publicConfig.profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))
                    )}
                  </select>

                  {activeProfile && (
                    <select
                      className="gpt-select-model"
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      aria-label="Chọn Model"
                    >
                      {(activeProfile.models || [activeProfile.defaultModel]).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="gpt-topbar-right">
            {user && !activeChat && (
              <button
                type="button"
                className={`topbar-temp-btn ${temporaryMode ? "active" : ""}`}
                onClick={() => {
                  setTemporaryMode((v) => {
                    const next = !v;
                    notify(
                      next
                        ? "Chat tạm bật: chỉ lưu RAM Redis (tự xóa sau 24h)"
                        : "Chat thường: lưu bền vững vào MariaDB"
                    );
                    return next;
                  });
                }}
                title="Bật/tắt trò chuyện tạm trên RAM Redis (không lưu vào CSDL MariaDB)"
              >
                <span>⚡</span>
                <span className="hide-xs">{temporaryMode ? "Chat tạm (RAM)" : "Lưu CSDL"}</span>
              </button>
            )}

            {user?.isAdmin && (
              <button
                type="button"
                className="topbar-admin-btn"
                onClick={() => setShowAdmin(true)}
                title="Admin Quản lý API"
              >
                <ShieldIcon />
                <span className="hide-xs">Admin API</span>
              </button>
            )}

            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setActiveChatId(null)}
              title="Bài mới"
            >
              <NewChatIcon />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title="Đổi giao diện Sáng/Tối"
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>

            {!user && (
              <button
                type="button"
                className="topbar-login-btn"
                onClick={() => setShowLoginModal(true)}
              >
                Đăng nhập
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Chat Area */}
        <div ref={chatScrollRef} className="gpt-chat-scroll">
          {!activeChat || activeChat.messages.length === 0 ? (
            <div className="gpt-welcome">
              <div className="gpt-welcome-logo">🎓</div>
              <h1>Hôm nay bạn cần giải bài tập gì?</h1>
              <p className="gpt-welcome-sub">
                Giải bài tập Toán, Lý, Hóa, Sinh, Anh, Văn, Sử, Địa, Tin học từng bước chuẩn Gauth &amp; LaTeX.
              </p>

              <div className="welcome-capture-row">
                <input
                  id={cameraQuickInputId}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    addImageFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <input
                  id={uploadQuickInputId}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addImageFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  className="capture-pill primary"
                  onClick={() => document.getElementById(cameraQuickInputId)?.click()}
                >
                  📷 Chụp ảnh đề bài
                </button>
                <button
                  type="button"
                  className="capture-pill"
                  onClick={() => document.getElementById(uploadQuickInputId)?.click()}
                >
                  🖼️ Tải ảnh / Dán Ctrl+V
                </button>
              </div>

              <div className="gpt-samples-grid">
                {SAMPLE_PROMPTS.map((item) => (
                  <button
                    key={item.subject}
                    type="button"
                    className="gpt-sample-card"
                    onClick={() => {
                      setSelectedSubject(item.subject);
                      handleSend(item.prompt, item.subject);
                    }}
                  >
                    <span className="sample-tag">{item.tag}</span>
                    <span className="sample-desc">{item.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="gpt-messages-column">
              {activeChat.messages.map((msg, idx) => (
                <ChatMessage
                  key={msg.id}
                  msg={msg}
                  isLast={idx === activeChat.messages.length - 1}
                  isGenerating={isGenerating}
                  onOpenImage={setLightboxSrc}
                  onCopyText={notify}
                  onFollowUp={(text) => handleSend(text, activeChat.subject)}
                  onRegenerate={handleRegenerate}
                />
              ))}
            </div>
          )}
        </div>

        {/* Bottom Docked ChatGPT Composer */}
        <Composer
          value={promptText}
          onChange={setPromptText}
          selectedSubject={selectedSubject}
          onSelectSubject={setSelectedSubject}
          attachments={attachments}
          onAddFiles={addImageFiles}
          onRemoveAttachment={(id) =>
            setAttachments((prev) => prev.filter((a) => a.id !== id))
          }
          onOpenImage={setLightboxSrc}
          onSend={() => handleSend()}
          onStop={() => abortRef.current?.abort()}
          isGenerating={isGenerating}
        />
      </main>

      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="drop-overlay">
          <div className="drop-overlay-card">
            <div className="drop-icon">📷</div>
            <div className="drop-title">Thả ảnh đề bài vào đây</div>
            <div className="drop-sub">Hỗ trợ PNG, JPG, WEBP</div>
          </div>
        </div>
      )}

      {/* Modals */}
      <LoginModal
        isOpen={showLoginModal}
        allowGuest={Boolean(publicConfig.auth?.allowGuest)}
        defaultEdushareUrl={publicConfig.auth?.edushareAuthUrl}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setGuestMode(false);
          setShowLoginModal(false);
          notify(`Xin chào, ${loggedInUser.name}!`);
        }}
        onContinueGuest={() => {
          sessionStorage.setItem("giasu_guest_session", "1");
          setGuestMode(true);
          setShowLoginModal(false);
        }}
      />

      <UserSettingsModal
        isOpen={showUserSettings}
        onClose={() => setShowUserSettings(false)}
        allowUserCustomKey={Boolean(publicConfig.auth?.allowUserCustomKey)}
        serverDefaults={publicConfig.ai || {}}
        userSettings={userSettings}
        onSave={handleSaveUserSettings}
        onNotify={notify}
      />

      {lightboxSrc && (
        <div
          className="lightbox-modal"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxSrc("")}
        >
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setLightboxSrc("")}
            aria-label="Đóng ảnh"
          >
            &times;
          </button>
          <img
            src={lightboxSrc}
            alt="Phóng to đề bài"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
