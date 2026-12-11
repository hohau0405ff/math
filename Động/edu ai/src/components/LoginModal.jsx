import React, { useState } from "react";
import { loginEduShare } from "../utils/api";
import { CloseIcon } from "./Icons";

export default function LoginModal({
  isOpen,
  allowGuest,
  defaultEdushareUrl,
  onSuccess,
  onContinueGuest,
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [edushareUrl, setEdushareUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await loginEduShare({
        email: email.trim(),
        password,
        edushareUrl: edushareUrl.trim(),
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err.message || "Đăng nhập thất bại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="loginTitle">
      <div className="modal-card login-card">
        <div className="modal-header">
          <div className="login-brand-head">
            <div className="login-logo">🎓</div>
            <div>
              <h2 id="loginTitle">Đăng nhập Gia Sư AI</h2>
              <p className="login-subtitle">Xác thực đồng bộ qua tài khoản EduShare</p>
            </div>
          </div>
          {allowGuest && (
            <button
              type="button"
              className="icon-btn"
              onClick={onContinueGuest}
              aria-label="Đóng"
            >
              <CloseIcon />
            </button>
          )}
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {error && <div className="error-banner">{error}</div>}

          <div className="form-group">
            <label htmlFor="loginEmail">Email EduShare (hoặc Admin)</label>
            <input
              id="loginEmail"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@gmail.com"
            />
          </div>

          <div className="form-group">
            <label htmlFor="loginPassword">Mật khẩu</label>
            <input
              id="loginPassword"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu tài khoản EduShare"
            />
          </div>

          <div className="advanced-toggle-row">
            <button
              type="button"
              className="text-btn"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              {showAdvanced ? "▾ Ẩn tùy chọn máy chủ EduShare" : "▸ Tùy chọn máy chủ EduShare API"}
            </button>
          </div>

          {showAdvanced && (
            <div className="form-group">
              <label htmlFor="loginEdushareUrl">EduShare Login API Endpoint</label>
              <input
                id="loginEdushareUrl"
                type="text"
                value={edushareUrl}
                onChange={(e) => setEdushareUrl(e.target.value)}
                placeholder={defaultEdushareUrl || "http://127.0.0.1:5500/api/login"}
              />
              <p className="form-hint">
                Để trống để dùng địa chỉ mặc định do Admin cấu hình ({defaultEdushareUrl}).
              </p>
            </div>
          )}

          <button type="submit" className="btn-primary full-width" disabled={loading}>
            {loading ? "Đang xác thực với EduShare..." : "Đăng nhập qua EduShare"}
          </button>

          {allowGuest && (
            <button
              type="button"
              className="btn-secondary full-width"
              onClick={onContinueGuest}
            >
              Tiếp tục dùng thử (Chế độ Khách)
            </button>
          )}

          <p className="form-hint center">
            Mật khẩu không bao giờ được lưu trên hệ thống Gia Sư AI. Tài khoản Quản trị viên nội bộ mặc định: <code>admin@local</code> / <code>admin123</code> (đổi qua biến môi trường khi deploy).
          </p>
        </form>
      </div>
    </div>
  );
}
