-- EduBoard schema. The MariaDB image imports this into MARIADB_DATABASE.

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL,
  email VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  avatar TEXT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'user',
  role_title VARCHAR(100) NULL,
  sub_info VARCHAR(100) NULL,
  is_system_admin TINYINT(1) NOT NULL DEFAULT 0,
  last_login TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS boards (
  id VARCHAR(36) NOT NULL,
  owner_id VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL DEFAULT 'Bảng chưa đặt tên',
  theme VARCHAR(32) NOT NULL DEFAULT 'chalk_green',
  share_token VARCHAR(64) NOT NULL,
  share_permission ENUM('private', 'view', 'edit') NOT NULL DEFAULT 'private',
  allow_clone TINYINT(1) NOT NULL DEFAULT 0,
  canvas_data LONGTEXT NULL,
  thumbnail LONGTEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_boards_share (share_token),
  KEY idx_boards_owner_updated (owner_id, updated_at),
  CONSTRAINT fk_boards_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS board_assets (
  id VARCHAR(36) NOT NULL,
  board_id VARCHAR(36) NOT NULL,
  uploader_id VARCHAR(64) NOT NULL,
  file_type ENUM('image', 'video') NOT NULL,
  file_path VARCHAR(512) NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_assets_board (board_id),
  KEY idx_assets_path (file_path),
  CONSTRAINT fk_assets_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE,
  CONSTRAINT fk_assets_user FOREIGN KEY (uploader_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
