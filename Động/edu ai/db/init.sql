-- Schema MariaDB cho Gia Su AI (tu dong duoc khoi tao khi server.js ket noi, file nay dung de tham khao hoac import thu cong)

CREATE DATABASE IF NOT EXISTS giasu_ai CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE giasu_ai;

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value LONGTEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS conversations (
  id VARCHAR(64) PRIMARY KEY,
  owner_id VARCHAR(128) NOT NULL,
  title VARCHAR(255) NOT NULL,
  subject VARCHAR(64) NOT NULL DEFAULT 'Tự động',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  INDEX idx_conv_owner_updated (owner_id, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
