import React, { useCallback, useEffect, useState } from "react";
import {
  OPENAI_PRESETS,
  clearAdminLogs,
  deleteAdminProfile,
  fetchAdminState,
  saveAdminProfile,
  testAdminProfile,
  testEduShareEndpoint,
  updateAdminSettings,
} from "../utils/api";
import { CloseIcon } from "./Icons";

const EMPTY_FORM = {
  id: "",
  name: "",
  provider: "openai",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  defaultModel: "gpt-4o",
  models: "gpt-4o, gpt-4o-mini",
  enabled: true,
  isDefault: false,
  clearApiKey: false,
};

export default function AdminDashboard({ onClose, onRefreshPublicConfig, onNotify }) {
  const [activeTab, setActiveTab] = useState("profiles");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adminState, setAdminState] = useState(null);

  // Profile editor state
  const [editingProfile, setEditingProfile] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [testingProfileId, setTestingProfileId] = useState("");

  // Auth & AI form state
  const [edushareAuthUrl, setEdushareAuthUrl] = useState("");
  const [edushareSsoUrl, setEdushareSsoUrl] = useState("");
  const [allowGuest, setAllowGuest] = useState(true);
  const [allowUserCustomKey, setAllowUserCustomKey] = useState(true);
  const [testingEduShare, setTestingEduShare] = useState(false);
  const [eduShareStatus, setEduShareStatus] = useState("");

  const [temperature, setTemperature] = useState(0.2);
  const [maxTokens, setMaxTokens] = useState(4096);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchAdminState();
      setAdminState(data);
      setEdushareAuthUrl(data.auth?.edushareAuthUrl || "");
      setEdushareSsoUrl(data.auth?.edushareSsoUrl || "");
      setAllowGuest(Boolean(data.auth?.allowGuest));
      setAllowUserCustomKey(Boolean(data.auth?.allowUserCustomKey));
      setTemperature(data.ai?.temperature ?? 0.2);
      setMaxTokens(data.ai?.maxTokens ?? 4096);
      setSystemPrompt(data.ai?.systemPrompt || data.defaultSystemPrompt || "");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleEditProfile = (prof) => {
    if (!prof) {
      setEditingProfile({ ...EMPTY_FORM });
      return;
    }
    setEditingProfile({
      id: prof.id,
      name: prof.name,
      provider: prof.provider,
      baseUrl: prof.baseUrl,
      apiKey: "",
      maskedApiKey: prof.maskedApiKey,
      defaultModel: prof.defaultModel,
      models: (prof.models || []).join(", "),
      enabled: prof.enabled,
      isDefault: prof.isDefault,
      clearApiKey: false,
    });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!editingProfile) return;
    setSavingProfile(true);
    try {
      const res = await saveAdminProfile(editingProfile);
      setAdminState((prev) => ({ ...prev, profiles: res.profiles }));
      setEditingProfile(null);
      await onRefreshPublicConfig();
      onNotify("Đã lưu cấu hình API Profile!");
    } catch (err) {
      onNotify(`Lỗi: ${err.message}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleEnabled = async (prof) => {
    try {
      const res = await saveAdminProfile({
        id: prof.id,
        name: prof.name,
        provider: prof.provider,
        baseUrl: prof.baseUrl,
        defaultModel: prof.defaultModel,
        models: prof.models,
        enabled: !prof.enabled,
        isDefault: prof.isDefault,
      });
      setAdminState((prev) => ({ ...prev, profiles: res.profiles }));
      await onRefreshPublicConfig();
      onNotify(`${!prof.enabled ? "Đã bật" : "Đã tắt"} ${prof.name}`);
    } catch (err) {
      onNotify(`Lỗi: ${err.message}`);
    }
  };

  const handleSetDefault = async (prof) => {
    try {
      const res = await saveAdminProfile({
        id: prof.id,
        name: prof.name,
        provider: prof.provider,
        baseUrl: prof.baseUrl,
        defaultModel: prof.defaultModel,
        models: prof.models,
        enabled: true,
        isDefault: true,
      });
      setAdminState((prev) => ({ ...prev, profiles: res.profiles }));
      await onRefreshPublicConfig();
      onNotify(`Đã đặt "${prof.name}" làm API mặc định!`);
    } catch (err) {
      onNotify(`Lỗi: ${err.message}`);
    }
  };

  const handleDeleteProfile = async (prof) => {
    if (!window.confirm(`Xóa API profile "${prof.name}"?`)) return;
    try {
      const res = await deleteAdminProfile(prof.id);
      setAdminState((prev) => ({ ...prev, profiles: res.profiles }));
      await onRefreshPublicConfig();
      onNotify("Đã xóa profile.");
    } catch (err) {
      onNotify(`Lỗi: ${err.message}`);
    }
  };

  const handleTestProfile = async (prof) => {
    setTestingProfileId(prof.id);
    try {
      const res = await testAdminProfile(prof.id);
      setAdminState((prev) => ({ ...prev, profiles: res.profiles }));
      await onRefreshPublicConfig();
      onNotify(`Kết nối ${prof.name} thành công (${res.modelCount} model)!`);
    } catch (err) {
      onNotify(`Kiểm tra thất bại: ${err.message}`);
    } finally {
      setTestingProfileId("");
    }
  };

  const handleSaveSettings = async (section) => {
    setSavingSettings(true);
    try {
      const payload =
        section === "auth"
          ? {
              auth: {
                edushareAuthUrl,
                edushareSsoUrl,
                allowGuest,
                allowUserCustomKey,
              },
            }
          : {
              ai: {
                temperature: Number(temperature) || 0.2,
                maxTokens: Math.max(256, Number(maxTokens) || 4096),
                systemPrompt,
              },
            };
      await updateAdminSettings(payload);
      await onRefreshPublicConfig();
      onNotify("Đã lưu cài đặt hệ thống!");
    } catch (err) {
      onNotify(`Lỗi: ${err.message}`);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestEduShare = async () => {
    setTestingEduShare(true);
    setEduShareStatus("Đang kiểm tra kết nối tới máy chủ EduShare...");
    try {
      const res = await testEduShareEndpoint(edushareAuthUrl);
      setEduShareStatus(res.message);
    } catch (err) {
      setEduShareStatus(`Lỗi: ${err.message}`);
    } finally {
      setTestingEduShare(false);
    }
  };

  const handleClearLogs = async () => {
    if (!window.confirm("Xóa toàn bộ nhật ký sử dụng API?")) return;
    try {
      const res = await clearAdminLogs();
      setAdminState((prev) => ({ ...prev, stats: res.stats, logs: res.logs }));
      onNotify("Đã xóa nhật ký.");
    } catch (err) {
      onNotify(`Lỗi: ${err.message}`);
    }
  };

  const stats = adminState?.stats || { totalRequests: 0, successCount: 0, errorCount: 0 };
  const profiles = adminState?.profiles || [];
  const logs = adminState?.logs || [];
  const infra = adminState?.infrastructure || {};
  const redisStatus = infra.redis || {};
  const mariadbStatus = infra.mariadb || {};

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-topbar-left">
          <button type="button" className="btn-secondary small" onClick={onClose}>
            ← Quay lại Chat
          </button>
          <div>
            <h1>Admin Quản lý API &amp; EduShare</h1>
            <p className="admin-sub">Quản trị Gemini, OpenAI, Claude, Auth EduShare và Nhật ký</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
          <CloseIcon />
        </button>
      </header>

      <nav className="admin-tabs">
        {[
          { id: "profiles", label: "🔑 API Profiles & Keys" },
          { id: "edushare", label: "🔐 EduShare & Quyền" },
          { id: "prompt", label: "📝 Prompt & Tham số" },
          { id: "logs", label: "📊 Thống kê & Logs" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`admin-tab-btn ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="admin-content">
        {loading && <div className="admin-card">Đang tải dữ liệu quản trị...</div>}
        {error && <div className="error-banner">{error}</div>}

        {!loading && !error && activeTab === "profiles" && (
          <div className="admin-section">
            <div className="admin-stats-grid">
              <div className="stat-card">
                <div className="stat-label">Tổng API Profile</div>
                <div className="stat-value">{profiles.length}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Đang bật</div>
                <div className="stat-value">{profiles.filter((p) => p.enabled).length}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Redis (RAM Cache)</div>
                <div className="stat-infra-row">
                  <span className={`badge ${redisStatus.connected ? "on" : "off"}`}>
                    {redisStatus.connected ? "Đã kết nối" : "RAM nội bộ"}
                  </span>
                </div>
                <div className="stat-infra-sub">{redisStatus.url || "memory://ram"}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">CSDL MariaDB</div>
                <div className="stat-infra-row">
                  <span className={`badge ${mariadbStatus.connected ? "on" : "off"}`}>
                    {mariadbStatus.connected ? "Đã kết nối" : "JSON dự phòng"}
                  </span>
                </div>
                <div className="stat-infra-sub">{mariadbStatus.host || "data/store.json"}</div>
              </div>
            </div>

            <div className="admin-toolbar">
              <h2>Danh sách API Endpoint</h2>
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleEditProfile(null)}
              >
                + Thêm API mới
              </button>
            </div>

            <div className="profiles-grid">
              {profiles.map((prof) => (
                <div
                  key={prof.id}
                  className={`profile-card ${!prof.enabled ? "disabled" : ""} ${prof.isDefault ? "is-default" : ""}`}
                >
                  <div className="profile-card-head">
                    <div>
                      <div className="profile-badges">
                        <span className={`badge provider-${prof.provider}`}>
                          {prof.provider.toUpperCase()}
                        </span>
                        {prof.isDefault && <span className="badge default">Mặc định</span>}
                        <span className={`badge ${prof.enabled ? "on" : "off"}`}>
                          {prof.enabled ? "Đang bật" : "Đã tắt"}
                        </span>
                      </div>
                      <h3>{prof.name}</h3>
                    </div>
                  </div>

                  <div className="profile-meta">
                    <div>
                      <strong>URL:</strong> <code>{prof.baseUrl}</code>
                    </div>
                    <div>
                      <strong>Model chính:</strong> <code>{prof.defaultModel}</code>
                    </div>
                    <div>
                      <strong>API Key:</strong>{" "}
                      <code>{prof.hasApiKey ? prof.maskedApiKey : "(Chưa cấu hình)"}</code>
                    </div>
                  </div>

                  <div className="profile-actions">
                    <button
                      type="button"
                      className="btn-secondary small"
                      onClick={() => handleEditProfile(prof)}
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      className="btn-secondary small"
                      disabled={testingProfileId === prof.id}
                      onClick={() => handleTestProfile(prof)}
                    >
                      {testingProfileId === prof.id ? "Đang thử..." : "Kiểm tra & Tải model"}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary small"
                      onClick={() => handleToggleEnabled(prof)}
                    >
                      {prof.enabled ? "Tắt" : "Bật"}
                    </button>
                    {!prof.isDefault && (
                      <button
                        type="button"
                        className="btn-secondary small"
                        onClick={() => handleSetDefault(prof)}
                      >
                        Đặt mặc định
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-danger small"
                      onClick={() => handleDeleteProfile(prof)}
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!loading && !error && activeTab === "edushare" && (
          <div className="admin-card">
            <h2>Kết nối xác thực EduShare (IdP)</h2>
            <p className="form-hint">
              Cấu hình đường dẫn API đăng nhập của EduShare theo chuẩn{" "}
              <code>POST /api/login</code> (trả về <code>user.id</code>, <code>user.email</code>,{" "}
              <code>user.isSystemAdmin</code>...).
            </p>

            <div className="form-group">
              <label>EduShare Login Endpoint (`EDUSHARE_AUTH_URL`)</label>
              <div className="input-with-action">
                <input
                  type="text"
                  value={edushareAuthUrl}
                  onChange={(e) => setEdushareAuthUrl(e.target.value)}
                  placeholder="https://edushare.vn-ai.cloud/api/login"
                />
                <button
                  type="button"
                  className="btn-secondary small"
                  onClick={handleTestEduShare}
                  disabled={testingEduShare}
                >
                  {testingEduShare ? "Đang kiểm tra..." : "Kiểm tra kết nối"}
                </button>
              </div>
              {eduShareStatus && <p className="form-hint">{eduShareStatus}</p>}
            </div>

            <div className="form-group">
              <label>EduShare SSO Verify URL (tùy chọn)</label>
              <input
                type="text"
                value={edushareSsoUrl}
                onChange={(e) => setEdushareSsoUrl(e.target.value)}
                placeholder="Tự động suy ra /api/sso/verify nếu để trống"
              />
            </div>

            <div className="settings-toggles">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={allowGuest}
                  onChange={(e) => setAllowGuest(e.target.checked)}
                />
                <span>Cho phép người dùng dùng thử chế độ Khách (không bắt buộc đăng nhập EduShare)</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={allowUserCustomKey}
                  onChange={(e) => setAllowUserCustomKey(e.target.checked)}
                />
                <span>Cho phép người dùng tự nhập API Key cá nhân (BYOK) trong Cài đặt</span>
              </label>
            </div>

            <div className="admin-footer-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={savingSettings}
                onClick={() => handleSaveSettings("auth")}
              >
                {savingSettings ? "Đang lưu..." : "Lưu cấu hình EduShare"}
              </button>
            </div>
          </div>
        )}

        {!loading && !error && activeTab === "prompt" && (
          <div className="admin-card">
            <h2>Cấu hình System Prompt &amp; Tham số AI toàn hệ thống</h2>

            <div className="form-row">
              <div className="form-group">
                <label>Temperature mặc định: {temperature}</label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                />
              </div>
              <div className="form-group">
                <label>Max Tokens mặc định</label>
                <input
                  type="number"
                  min="256"
                  max="32768"
                  step="256"
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="form-group">
              <div className="label-row">
                <label>Prompt hệ thống mặc định</label>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => setSystemPrompt(adminState?.defaultSystemPrompt || "")}
                >
                  Khôi phục Prompt gốc
                </button>
              </div>
              <textarea
                rows={14}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                spellCheck={false}
              />
            </div>

            <div className="admin-footer-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={savingSettings}
                onClick={() => handleSaveSettings("ai")}
              >
                {savingSettings ? "Đang lưu..." : "Lưu Prompt & Tham số"}
              </button>
            </div>
          </div>
        )}

        {!loading && !error && activeTab === "logs" && (
          <div className="admin-card">
            <div className="admin-toolbar">
              <h2>Nhật ký gọi API gần đây ({logs.length})</h2>
              <div className="toolbar-btns">
                <button type="button" className="btn-secondary small" onClick={loadState}>
                  Làm mới
                </button>
                <button type="button" className="btn-danger small" onClick={handleClearLogs}>
                  Xóa log
                </button>
              </div>
            </div>

            <div className="logs-table-wrap">
              <table className="logs-table">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Người dùng</th>
                    <th>Chuẩn API</th>
                    <th>Model</th>
                    <th>Trạng thái</th>
                    <th>Độ trễ</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-cell">
                        Chưa có lượt gọi API nào được ghi nhận.
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id}>
                        <td>{new Date(log.timestamp).toLocaleString("vi-VN")}</td>
                        <td>
                          <div>{log.userName}</div>
                          <small>{log.userEmail}</small>
                        </td>
                        <td>{log.provider}</td>
                        <td>
                          <code>{log.model}</code>
                        </td>
                        <td>
                          <span className={`badge ${log.status === "ok" ? "on" : "off"}`}>
                            {log.status === "ok" ? "OK" : "Lỗi"}
                          </span>
                          {log.error && <div className="log-err-text">{log.error}</div>}
                        </td>
                        <td>{log.durationMs} ms</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Profile Modal */}
      {editingProfile && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <form className="modal-card" onSubmit={handleSaveProfile}>
            <div className="modal-header">
              <h2>{editingProfile.id ? "Chỉnh sửa API Profile" : "Thêm API Profile mới"}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingProfile(null)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="modal-body">
              <div className="form-group">
                <label>Chuẩn API</label>
                <div className="provider-tabs">
                  {[
                    { id: "gemini", label: "✨ Google Gemini" },
                    { id: "openai", label: "⚡ OpenAI-Compatible" },
                    { id: "anthropic", label: "🧠 Claude Anthropic" },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`provider-tab ${editingProfile.provider === p.id ? "active" : ""}`}
                      onClick={() => {
                        const defaults = {
                          gemini: {
                            url: "https://generativelanguage.googleapis.com/v1beta",
                            model: "gemini-3.8-flash",
                          },
                          openai: {
                            url: "https://api.openai.com/v1",
                            model: "gpt-4o",
                          },
                          anthropic: {
                            url: "https://api.anthropic.com/v1",
                            model: "claude-3-7-sonnet-latest",
                          },
                        }[p.id];
                        setEditingProfile((prev) => ({
                          ...prev,
                          provider: p.id,
                          baseUrl: defaults.url,
                          defaultModel: defaults.model,
                          models: defaults.model,
                        }));
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {editingProfile.provider === "openai" && (
                <div className="preset-chips">
                  {OPENAI_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="preset-chip"
                      onClick={() =>
                        setEditingProfile((prev) => ({
                          ...prev,
                          name: prev.name || preset.label,
                          baseUrl: preset.url,
                          defaultModel: preset.model,
                          models: preset.model,
                        }))
                      }
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="form-row">
                <div className="form-group">
                  <label>Tên hiển thị</label>
                  <input
                    type="text"
                    required
                    value={editingProfile.name}
                    onChange={(e) =>
                      setEditingProfile((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="VD: OpenAI GPT-4o Chính"
                  />
                </div>
                <div className="form-group">
                  <label>Model mặc định</label>
                  <input
                    type="text"
                    required
                    value={editingProfile.defaultModel}
                    onChange={(e) =>
                      setEditingProfile((prev) => ({ ...prev, defaultModel: e.target.value }))
                    }
                    placeholder="gpt-4o"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Base URL</label>
                <input
                  type="text"
                  required
                  value={editingProfile.baseUrl}
                  onChange={(e) =>
                    setEditingProfile((prev) => ({ ...prev, baseUrl: e.target.value }))
                  }
                />
              </div>

              <div className="form-group">
                <label>
                  API Key{" "}
                  {editingProfile.maskedApiKey ? `(Hiện tại: ${editingProfile.maskedApiKey})` : ""}
                </label>
                <input
                  type="password"
                  value={editingProfile.apiKey}
                  onChange={(e) =>
                    setEditingProfile((prev) => ({ ...prev, apiKey: e.target.value }))
                  }
                  placeholder={
                    editingProfile.id
                      ? "Để trống nếu giữ nguyên API Key cũ"
                      : "Nhập API Key (sk-... / AQ....)"
                  }
                />
              </div>

              <div className="form-group">
                <label>Danh sách Model (phân cách bằng dấu phẩy)</label>
                <input
                  type="text"
                  value={editingProfile.models}
                  onChange={(e) =>
                    setEditingProfile((prev) => ({ ...prev, models: e.target.value }))
                  }
                  placeholder="gpt-4o, gpt-4o-mini, o3-mini"
                />
              </div>

              <div className="settings-toggles">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={editingProfile.enabled}
                    onChange={(e) =>
                      setEditingProfile((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                  />
                  <span>Kích hoạt (hiển thị cho người dùng chọn)</span>
                </label>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={editingProfile.isDefault}
                    onChange={(e) =>
                      setEditingProfile((prev) => ({ ...prev, isDefault: e.target.checked }))
                    }
                  />
                  <span>Đặt làm Profile mặc định</span>
                </label>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setEditingProfile(null)}
              >
                Hủy
              </button>
              <button type="submit" className="btn-primary" disabled={savingProfile}>
                {savingProfile ? "Đang lưu..." : "Lưu Profile"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
