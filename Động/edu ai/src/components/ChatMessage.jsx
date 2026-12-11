import React, { useEffect, useRef } from "react";
import { enhanceSolutionDom, renderSolutionHtml } from "../utils/markdown";

export default function ChatMessage({
  msg,
  isLast,
  isGenerating,
  onOpenImage,
  onCopyText,
  onFollowUp,
  onRegenerate,
}) {
  const bodyRef = useRef(null);

  useEffect(() => {
    if (msg.role !== "assistant" || msg.error || !msg.text || !bodyRef.current) return;
    bodyRef.current.innerHTML = renderSolutionHtml(msg.text);
    enhanceSolutionDom(bodyRef.current, onCopyText);
  }, [msg.role, msg.text, msg.error, onCopyText]);

  if (msg.role === "user") {
    return (
      <div className="gpt-msg-row user">
        <div className="gpt-user-bubble">
          {msg.subject && msg.subject !== "Tự động" && (
            <div className="gpt-subject-tag">{msg.subject}</div>
          )}
          {Array.isArray(msg.images) && msg.images.length > 0 && (
            <div className="user-images-grid">
              {msg.images.map((img, idx) => (
                <img
                  key={img.id || idx}
                  src={img.dataUrl}
                  alt="Ảnh đề bài"
                  onClick={() => onOpenImage(img.dataUrl)}
                />
              ))}
            </div>
          )}
          {msg.text && <div className="user-text">{msg.text}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="gpt-msg-row assistant">
      <div className="gpt-assistant-wrap">
        <div className="gpt-assistant-avatar" aria-hidden="true">
          🎓
        </div>
        <div className="gpt-assistant-content">
          <div className="gpt-assistant-meta">
            <span className="gpt-assistant-name">Gia Sư AI</span>
            {msg.modelLabel && <span className="gpt-assistant-model">{msg.modelLabel}</span>}
          </div>

          {msg.error ? (
            <div className="error-banner">{msg.error}</div>
          ) : !msg.text && isGenerating && isLast ? (
            <div className="typing-indicator" aria-label="Đang suy nghĩ và giải bài...">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          ) : (
            <div ref={bodyRef} className="assistant-body" />
          )}

          {(!isGenerating || !isLast) && (
            <div className="assistant-actions">
              {msg.text && (
                <>
                  <button
                    type="button"
                    className="action-chip-btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(msg.text);
                        onCopyText("Đã sao chép lời giải!");
                      } catch {
                        onCopyText("Không thể sao chép.");
                      }
                    }}
                  >
                    📋 Sao chép
                  </button>
                  <button
                    type="button"
                    className="action-chip-btn"
                    onClick={() =>
                      onFollowUp("Hãy giải thích chi tiết và dễ hiểu hơn các bước ở trên.")
                    }
                  >
                    💡 Giải thích kỹ hơn
                  </button>
                </>
              )}
              {isLast && (
                <button type="button" className="action-chip-btn" onClick={onRegenerate}>
                  🔄 Giải lại
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
