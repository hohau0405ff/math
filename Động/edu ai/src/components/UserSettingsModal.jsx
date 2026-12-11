import React, { useEffect, useState } from "react";
import { OPENAI_PRESETS, fetchModelsForProfile } from "../utils/api";
import { CloseIcon } from "./Icons";

export default function UserSettingsModal({
  isOpen,
  onClose,
  allowUserCustomKey,
  serverDefaults,
  userSettings,
  onSave,
  onNotify,
}) {
  const [useCustomKey, setUseCustomKey] = useState(false);
  const [provider, setProvider] = useState("gemini");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [temperature, setTemperature] = useState(0.2);
  const [maxTokens, setMaxTokens] = useState(4096);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelHint, setModelHint] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setUseCustomKey(Boolean(userSettings.useCustomKey));
    setProvider(userSettings.customProvider || "gemini");
    setBaseUrl(userSettings.customBaseUrl || "");
    setApiKey(userSettings.customApiKey || "");
    setModel(userSettings.customModel || "gemini-3.8-flash");
    setTemperature(userSettings.temperature ?? serverDefaults.temperature ?? 0.2);
    setMaxTokens(userSettings.maxTokens ?? serverDefaults.maxTokens ?? 4096);
    setSystemPrompt(userSettings.systemPrompt || serverDefaults.systemPrompt || "");
    setModelHint("");
  }, [isOpen, userSettings, serverDefaults]);

  if (!isOpen) return null;

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setModelHint("Đang tải danh sách model...");
    try {
      const res = await fetchModelsForProfile({
        provider,
        baseUrl: baseUrl.trim(),
        customKey: apiKey.trim(),
      });
      const list = res.models || [];
      if (list.length > 0) {
        if (!model.trim()) setModel(list[0].id);
        setModelHint(`Tìm thấy ${list.length} model khả dụng: ${list.slice(0, 5).map((m) => m.id).join(", ")}...`);
        onNotify(`Đã tải ${list.length} model!`);
      } else {
        setModelHint("Không tìm thấy model nào.");
      }
    } catch (err) {
      setModelHint(`Lỗi: ${err.message}`);
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSave = () => {
    onSave({
      useCustomKey: allowUserCustomKey && useCustomKey,
      customProvider: provider,
      customBaseUrl: baseUrl.trim(),
      customApiKey: apiKey.trim(),
      customModel: model.trim(),
      temperature: Number(temperature) ?? 0.2,
      maxTokens: Math.max(256, Number(maxTokens) || 4096),
      systemPrompt: systemPrompt.trim() || serverDefaults.systemPrompt,
    });
    onClose();
    onNotify("Đã lưu tùy chỉnh cá nhân!");
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="userSettingsTitle">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="userSettingsTitle">Tùy chỉnh cá nhân &amp; Prompt</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <CloseIcon />
          </button>
        </div>

        <div className="modal-body">
          {allowUserCustomKey && (
            <div className="settings-box">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={useCustomKey}
                  onChange={(e) => setUseCustomKey(e.target.checked)}
                />
                <span>Dùng API Key cá nhân (thay vì API do Admin cấp)</span>
              </label>

              {useCustomKey && (
                <div className="byok-fields">
                  <div className="provider-tabs">
                    {[
                      { id: "gemini", label: "✨ Gemini" },
                      { id: "openai", label: "⚡ OpenAI-Compatible" },
                      { id: "anthropic", label: "🧠 Claude" },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`provider-tab ${provider === p.id ? "active" : ""}`}
                        onClick={() => {
                          setProvider(p.id);
                          if (p.id === "gemini") {
                            setBaseUrl("https://generativelanguage.googleapis.com/v1beta");
                            setModel("gemini-3.8-flash");
                          } else if (p.id === "openai") {
                            setBaseUrl("https://api.openai.com/v1");
                            setModel("gpt-4o");
                          } else {
                            setBaseUrl("https://api.anthropic.com/v1");
                            setModel("claude-3-7-sonnet-latest");
                          }
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {provider === "openai" && (
                    <div className="preset-chips">
                      {OPENAI_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          className="preset-chip"
                          onClick={() => {
                            setBaseUrl(preset.url);
                            setModel(preset.model);
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="form-group">
                    <label>Base URL</label>
                    <input
                      type="text"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.openai.com/v1"
                    />
                  </div>

                  <div className="form-group">
                    <label>API Key cá nhân</label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="Nhập API Key của bạn"
                    />
                  </div>

                  <div className="form-group">
                    <label>Model ID</label>
                    <div className="input-with-action">
                      <input
                        type="text"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder="gpt-4o / gemini-3.8-flash / claude-3-7-sonnet-latest"
                      />
                      <button
                        type="button"
                        className="btn-secondary small"
                        onClick={handleFetchModels}
                        disabled={fetchingModels}
                      >
                        {fetchingModels ? "Đang tải..." : "Tải model"}
                      </button>
                    </div>
                    {modelHint && <p className="form-hint">{modelHint}</p>}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="form-row">
            <div className="form-group">
              <label>Temperature: {temperature}</label>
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
              <label>Max Tokens</label>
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
              <label>System Prompt cá nhân</label>
              <button
                type="button"
                className="text-btn"
                onClick={() => setSystemPrompt(serverDefaults.systemPrompt || "")}
              >
                Khôi phục mặc định hệ thống
              </button>
            </div>
            <textarea
              rows={9}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              spellCheck={false}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="btn-primary" onClick={handleSave}>
            Lưu thay đổi
          </button>
        </div>
      </div>
    </div>
  );
}
