import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { emptyCanvas, sanitizeCanvas, THEMES } from '../../shared/ops.js';
import { cleanTitle, newShareToken, presentBoard, resolveAccess } from '../lib/access.js';
import { patchCachedMeta, presenceKey, readState, stateKey } from '../lib/boardState.js';
import { edushareBaseUrl, postRoomMessage } from '../lib/edushare.js';

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);
const EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};
const ROOM_RE = /^[A-Za-z0-9_:\-]{1,64}$/;

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ detail: 'Cần đăng nhập EduShare' });
  return next();
}

function diskPath(uploadDir, filePath) {
  const relative = String(filePath || '').replace(/^\/uploads\//, '');
  if (!relative || relative.includes('..') || relative.includes('\\')) return null;
  const root = path.resolve(uploadDir);
  const resolved = path.resolve(root, relative);
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(prefix)) return null;
  return resolved;
}

async function dropBoardCache(redis, boardId) {
  await redis.del(stateKey(boardId));
  await redis.sRem('board:dirty', boardId);
  await redis.hDel('board:dirty:ts', boardId);
  await redis.del(presenceKey(boardId));
  for (const pattern of [`board:undo:${boardId}:*`, `board:redo:${boardId}:*`]) {
    for await (const item of redis.scanIterator({ MATCH: pattern, COUNT: 100 })) {
      const keys = Array.isArray(item) ? item : [item];
      if (keys.length) await redis.del(keys);
    }
  }
}

async function insertBoard(pool, { ownerId, title, theme, canvas }) {
  const id = crypto.randomUUID();
  const shareToken = newShareToken();
  await pool.execute(
    `INSERT INTO boards (id, owner_id, title, theme, share_token, share_permission, allow_clone, canvas_data)
     VALUES (?, ?, ?, ?, ?, 'private', 0, ?)`,
    [id, ownerId, title, theme, shareToken, JSON.stringify(canvas)],
  );
  const [rows] = await pool.execute('SELECT * FROM boards WHERE id = ?', [id]);
  return rows[0];
}

async function copyAssets(pool, fromId, toId, uploaderId) {
  const [assets] = await pool.execute(
    'SELECT file_type, file_path, file_size FROM board_assets WHERE board_id = ?',
    [fromId],
  );
  for (const asset of assets) {
    await pool.execute(
      `INSERT INTO board_assets (id, board_id, uploader_id, file_type, file_path, file_size)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), toId, uploaderId, asset.file_type, asset.file_path, asset.file_size],
    );
  }
}

function boardLink(token) {
  const base = (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3080}`).replace(/\/$/, '');
  return `${base}/?board=${encodeURIComponent(token)}`;
}

export function createBoardRouter({ pool, redis, io, uploadDir }) {
  const router = Router();

  const upload = multer({
    storage: multer.diskStorage({
      destination(req, _file, callback) {
        const dir = path.join(uploadDir, req.assetBoardId);
        fs.mkdir(dir, { recursive: true }).then(() => callback(null, dir)).catch(callback);
      },
      filename(_req, file, callback) {
        callback(null, `${crypto.randomUUID()}${EXT[file.mimetype] || ''}`);
      },
    }),
    limits: { fileSize: 80 * 1024 * 1024, files: 1 },
    fileFilter(_req, file, callback) {
      if (IMAGE_TYPES.has(file.mimetype) || VIDEO_TYPES.has(file.mimetype)) callback(null, true);
      else callback(new Error('Chỉ nhận ảnh PNG, JPEG, GIF, WEBP hoặc video MP4, WEBM'));
    },
  });

  router.get('/boards', requireUser, async (req, res, next) => {
    try {
      const query = cleanTitle(typeof req.query.q === 'string' ? req.query.q : '').slice(0, 100);
      const like = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
      const [rows] = await pool.execute(
        `SELECT id, owner_id, title, theme, share_token, share_permission, allow_clone,
                thumbnail, created_at, updated_at
         FROM boards
         WHERE owner_id = ? AND title LIKE ? ESCAPE '\\\\'
         ORDER BY updated_at DESC
         LIMIT 200`,
        [req.user.id, like],
      );
      res.json({ boards: rows.map((row) => presentBoard(row)) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/boards', requireUser, async (req, res, next) => {
    try {
      const title = cleanTitle(req.body?.title) || 'Bảng chưa đặt tên';
      const theme = THEMES.has(req.body?.theme) ? req.body.theme : 'chalk_green';
      const row = await insertBoard(pool, { ownerId: req.user.id, title, theme, canvas: emptyCanvas() });
      res.status(201).json({ board: presentBoard(row) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/boards/import', requireUser, async (req, res, next) => {
    try {
      if (req.body?.format && req.body.format !== 'eduboard') {
        return res.status(400).json({ detail: 'Tệp JSON không phải bảng EduBoard' });
      }
      const title = cleanTitle(req.body?.title) || 'Bảng nhập từ JSON';
      const theme = THEMES.has(req.body?.theme) ? req.body.theme : 'chalk_green';
      const canvas = sanitizeCanvas(req.body?.canvas);
      const row = await insertBoard(pool, { ownerId: req.user.id, title, theme, canvas });
      res.status(201).json({ board: presentBoard(row) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/boards/open/:ref', async (req, res, next) => {
    try {
      const access = await resolveAccess(pool, req.params.ref, req.user);
      if (!access) return res.status(404).json({ detail: 'Không thấy bảng hoặc bạn không có quyền mở' });
      const state = await readState(redis, pool, access.board.id);
      res.json({
        board: presentBoard(access.board, {
          permission: access.permission,
          canClone: access.canClone,
          isOwner: access.isOwner,
        }),
        state: {
          version: state.version,
          seq: state.seq,
          theme: state.theme,
          title: state.title,
          canvas: state.canvas,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/boards/open/:ref/clone', requireUser, async (req, res, next) => {
    try {
      const access = await resolveAccess(pool, req.params.ref, req.user);
      if (!access) return res.status(404).json({ detail: 'Không thấy bảng để nhân bản' });
      if (!access.canClone) {
        return res.status(403).json({ detail: 'Bảng này không cho phép lưu bản sao' });
      }
      const state = await readState(redis, pool, access.board.id);
      const title = copyTitle(state.title || access.board.title);
      const row = await insertBoard(pool, {
        ownerId: req.user.id,
        title,
        theme: THEMES.has(state.theme) ? state.theme : access.board.theme,
        canvas: state.canvas,
      });
      await copyAssets(pool, access.board.id, row.id, req.user.id);
      res.status(201).json({ board: presentBoard(row) });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/boards/:id', requireUser, async (req, res, next) => {
    try {
      const access = await resolveAccess(pool, req.params.id, req.user);
      if (!access || access.permission !== 'edit') {
        return res.status(403).json({ detail: 'Bạn không sửa được bảng này' });
      }
      const fields = [];
      const values = [];
      const cachePatch = {};
      if (Object.prototype.hasOwnProperty.call(req.body || {}, 'title')) {
        const title = cleanTitle(req.body.title);
        if (!title) return res.status(400).json({ detail: 'Tên bảng không được để trống' });
        fields.push('title = ?');
        values.push(title);
        cachePatch.title = title;
      }
      if (Object.prototype.hasOwnProperty.call(req.body || {}, 'theme')) {
        if (!THEMES.has(req.body.theme)) return res.status(400).json({ detail: 'Giao diện bảng không hợp lệ' });
        fields.push('theme = ?');
        values.push(req.body.theme);
        cachePatch.theme = req.body.theme;
      }
      if (
        Object.prototype.hasOwnProperty.call(req.body || {}, 'sharePermission')
        || Object.prototype.hasOwnProperty.call(req.body || {}, 'allowClone')
      ) {
        if (!access.isOwner) return res.status(403).json({ detail: 'Chỉ chủ bảng đổi quyền chia sẻ' });
      }
      if (Object.prototype.hasOwnProperty.call(req.body || {}, 'sharePermission')) {
        if (!['private', 'view', 'edit'].includes(req.body.sharePermission)) {
          return res.status(400).json({ detail: 'Quyền chia sẻ không hợp lệ' });
        }
        fields.push('share_permission = ?');
        values.push(req.body.sharePermission);
      }
      if (Object.prototype.hasOwnProperty.call(req.body || {}, 'allowClone')) {
        fields.push('allow_clone = ?');
        values.push(req.body.allowClone ? 1 : 0);
      }
      if (!fields.length) return res.status(400).json({ detail: 'Không có gì để cập nhật' });
      values.push(access.board.id);
      await pool.execute(`UPDATE boards SET ${fields.join(', ')} WHERE id = ?`, values);
      if (Object.keys(cachePatch).length) await patchCachedMeta(redis, access.board.id, cachePatch);
      const [rows] = await pool.execute('SELECT * FROM boards WHERE id = ?', [access.board.id]);
      const board = rows[0];
      io.to(`board:${board.id}`).emit('meta', {
        title: board.title,
        theme: board.theme,
        sharePermission: board.share_permission,
        allowClone: Boolean(board.allow_clone),
      });
      if (req.body?.sharePermission === 'private' || board.share_permission === 'private') {
        const sockets = await io.in(`board:${board.id}`).fetchSockets();
        for (const socket of sockets) {
          if (socket.data.user?.id === board.owner_id) continue;
          socket.emit('kicked', { detail: 'Chủ bảng đã chuyển bảng về chế độ riêng tư' });
          socket.disconnect(true);
        }
      } else {
        const sockets = await io.in(`board:${board.id}`).fetchSockets();
        for (const socket of sockets) {
          if (socket.data.user?.id === board.owner_id) continue;
          socket.data.permission = board.share_permission === 'edit' && socket.data.user ? 'edit' : 'view';
        }
      }
      res.json({
        board: presentBoard(board, {
          permission: access.permission,
          canClone: Boolean(board.allow_clone && req.user.id !== board.owner_id),
          isOwner: access.isOwner,
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/boards/:id', requireUser, async (req, res, next) => {
    try {
      const access = await resolveAccess(pool, req.params.id, req.user);
      if (!access?.isOwner) return res.status(403).json({ detail: 'Chỉ chủ bảng được xóa' });
      const [assets] = await pool.execute(
        'SELECT file_path FROM board_assets WHERE board_id = ?',
        [access.board.id],
      );
      await pool.execute('DELETE FROM boards WHERE id = ?', [access.board.id]);
      for (const asset of assets) {
        const [countRows] = await pool.execute(
          'SELECT COUNT(*) AS total FROM board_assets WHERE file_path = ?',
          [asset.file_path],
        );
        if (Number(countRows[0].total) > 0) continue;
        const target = diskPath(uploadDir, asset.file_path);
        if (target) await fs.unlink(target).catch(() => {});
      }
      await dropBoardCache(redis, access.board.id);
      const sockets = await io.in(`board:${access.board.id}`).fetchSockets();
      for (const socket of sockets) {
        socket.emit('kicked', { detail: 'Bảng đã bị xóa' });
        socket.disconnect(true);
      }
      res.json({ status: 'success' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/boards/:id/duplicate', requireUser, async (req, res, next) => {
    try {
      const access = await resolveAccess(pool, req.params.id, req.user);
      if (!access?.isOwner) return res.status(403).json({ detail: 'Chỉ chủ bảng được nhân bản' });
      const state = await readState(redis, pool, access.board.id);
      const row = await insertBoard(pool, {
        ownerId: req.user.id,
        title: copyTitle(state.title || access.board.title),
        theme: THEMES.has(state.theme) ? state.theme : 'chalk_green',
        canvas: state.canvas,
      });
      await copyAssets(pool, access.board.id, row.id, req.user.id);
      res.status(201).json({ board: presentBoard(row) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/boards/:id/export', async (req, res, next) => {
    try {
      const access = await resolveAccess(pool, req.params.id, req.user);
      if (!access) return res.status(404).json({ detail: 'Không thấy bảng' });
      const state = await readState(redis, pool, access.board.id);
      res.json({
        format: 'eduboard',
        version: 1,
        title: state.title,
        theme: state.theme,
        canvas: state.canvas,
        exportedAt: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/boards/:id/edushare', requireUser, async (req, res, next) => {
    try {
      const access = await resolveAccess(pool, req.params.id, req.user);
      if (!access || access.permission !== 'edit') {
        return res.status(403).json({ detail: 'Bạn không gửi được bảng này' });
      }
      if (access.board.share_permission === 'private') {
        return res.status(400).json({ detail: 'Hãy đặt quyền xem hoặc cùng chỉnh sửa trước khi gửi vào nhóm' });
      }
      const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';
      if (!ROOM_RE.test(roomId)) return res.status(400).json({ detail: 'Mã nhóm EduShare không hợp lệ' });
      const url = boardLink(access.board.share_token);
      const content = `${access.board.title}\n${url}`;
      const result = await postRoomMessage(roomId, {
        content,
        message: content,
        text: content,
        url,
        type: 'eduboard',
        boardUrl: url,
      }, req.edushareToken);
      if (result.status < 200 || result.status >= 300) {
        return res.status(502).json({
          detail: result.data?.detail || result.data?.message || 'EduShare không nhận được tin nhắn',
        });
      }
      res.json({ status: 'success', url, roomId, edushare: edushareBaseUrl() });
    } catch (error) {
      console.error('EduShare room:', error.message);
      return res.status(503).json({ detail: 'Không gửi được sang EduShare' });
    }
  });

  router.post('/upload', requireUser, async (req, res, next) => {
    try {
      const ref = typeof req.query.boardId === 'string' ? req.query.boardId : '';
      const access = await resolveAccess(pool, ref, req.user);
      if (!access || access.permission !== 'edit') {
        return res.status(403).json({ detail: 'Bạn không gắn tệp được lên bảng này' });
      }
      req.assetBoardId = access.board.id;
      return next();
    } catch (error) {
      return next(error);
    }
  }, (req, res, next) => {
    upload.single('file')(req, res, (error) => {
      if (!error) return next();
      const detail = error.code === 'LIMIT_FILE_SIZE'
        ? 'Tệp vượt quá 80MB'
        : (error.message || 'Không nhận được tệp');
      return res.status(400).json({ detail });
    });
  }, async (req, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ detail: 'Chưa chọn tệp' });
      const isImage = IMAGE_TYPES.has(req.file.mimetype);
      if (isImage && req.file.size > 15 * 1024 * 1024) {
        await fs.unlink(req.file.path).catch(() => {});
        return res.status(413).json({ detail: 'Ảnh vượt quá 15MB' });
      }
      const src = `/uploads/${req.assetBoardId}/${req.file.filename}`;
      const id = crypto.randomUUID();
      await pool.execute(
        `INSERT INTO board_assets (id, board_id, uploader_id, file_type, file_path, file_size)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, req.assetBoardId, req.user.id, isImage ? 'image' : 'video', src, req.file.size],
      );
      res.status(201).json({
        id,
        type: isImage ? 'image' : 'video',
        src,
        size: req.file.size,
        name: req.file.originalname?.slice(0, 180) || req.file.filename,
      });
    } catch (error) {
      if (req.file?.path) await fs.unlink(req.file.path).catch(() => {});
      next(error);
    }
  });

  return router;
}

function copyTitle(title) {
  const base = String(title || 'Bảng').replace(/\s+\(bản sao\)$/u, '').trim() || 'Bảng';
  return `${base} (bản sao)`.slice(0, 255);
}
