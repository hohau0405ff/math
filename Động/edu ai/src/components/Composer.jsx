import React, { useRef } from "react";
import { SUBJECTS } from "../utils/api";
import { ArrowUpIcon, CameraIcon, ImageIcon, StopIcon } from "./Icons";

export default function Composer({
  value,
  onChange,
  selectedSubject,
  onSelectSubject,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  onOpenImage,
  onSend,
  onStop,
  isGenerating,
}) {
  const textareaRef = useRef(null);
  const cameraInputRef = useRef(null);
  const fileInputRef = useRef(null);

  const handleInput = (e) => {
    onChange(e.target.value);
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      const isCoarse = window.matchMedia?.("(pointer: coarse)")?.matches;
      if (!isCoarse) {
        e.preventDefault();
        if (!isGenerating) onSend();
      }
    }
  };

  const canSend = value.trim().length > 0 || attachments.length > 0;

  return (
    <div className="gpt-composer-dock">
      <div className="subject-chips-bar" role="tablist" aria-label="Chọn môn học">
        {SUBJECTS.map((subj) => (
          <button
            key={subj.id}
            type="button"
            className={`subject-chip ${selectedSubject === subj.id ? "active" : ""}`}
            onClick={() => onSelectSubject(subj.id)}
          >
            {subj.icon} {subj.label}
          </button>
        ))}
      </div>

      <div className="gpt-composer-box">
        {attachments.length > 0 && (
          <div className="attachment-preview-bar">
            {attachments.map((att) => (
              <div key={att.id} className="attachment-thumb">
                <img
                  src={att.dataUrl}
                  alt={att.name}
                  onClick={() => onOpenImage(att.dataUrl)}
                />
                <button
                  type="button"
                  className="attachment-remove"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label="Xóa ảnh"
                >
                  &times;
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder="Nhập đề bài, dán ảnh chụp màn hình (Ctrl+V) hoặc tải ảnh bài tập..."
          aria-label="Nhập đề bài"
        />

        <div className="gpt-composer-toolbar">
          <div className="gpt-composer-left-tools">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                onAddFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                onAddFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="tool-pill-btn"
              onClick={() => cameraInputRef.current?.click()}
              title="Chụp ảnh đề bài"
            >
              <CameraIcon />
              <span className="hide-xs">Chụp ảnh</span>
            </button>
            <button
              type="button"
              className="tool-pill-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Tải ảnh lên"
            >
              <ImageIcon />
              <span className="hide-xs">Tải ảnh</span>
            </button>
          </div>

          {isGenerating ? (
            <button
              type="button"
              className="gpt-send-circle stop"
              onClick={onStop}
              title="Dừng tạo lời giải"
            >
              <StopIcon />
            </button>
          ) : (
            <button
              type="button"
              className="gpt-send-circle"
              disabled={!canSend}
              onClick={onSend}
              title="Gửi đề bài"
            >
              <ArrowUpIcon />
            </button>
          )}
        </div>
      </div>

      <div className="composer-disclaimer">
        Gia Sư AI hỗ trợ giải từng bước theo chuẩn LaTeX • Có thể mắc sai sót, hãy kiểm tra lại kết quả.
      </div>
    </div>
  );
}
