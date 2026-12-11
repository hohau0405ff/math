import { normalizeOp, applyOp } from '../../shared/ops.js';
import { resolveAccess } from '../lib/access.js';
import { publicUser, readCookie } from '../lib/session.js';
import {
  presenceKey,
  publicState,
  readState,
  redoKey,
  undoKey,
  writeState,
} from '../lib/boardState.js';
import { THEMES } from '../../shared/ops.js';

const CURSOR_COLORS = ['#f6d365', '#f2a7c3', '#8ecae6', '#b7e4c7', '#ffb38a', '#cdb4db', '#f4f1e8'];
const ID_RE = /^[a-z]{2,5}_[0-9a-f]{12,32}$/;

function room(boardId) {
  return `board:${boardId}`;
}

function cursorColor(id) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash + id.charCodeAt(index) * 17) % CURSOR_COLORS.length;
  return CURSOR_COLORS[hash];
}

function actor(socket) {
  const user = socket.data.user;
  const id = user?.id || `guest:${socket.id}`;
  return {
    id,
    socketId: socket.id,
    name: user?.name || 'Khách',
    avatar: user?.avatar || null,
    color: cursorColor(id),
  };
}

function stamp(state, op) {
  if (op.type === 'stroke.add' && !state.canvas.strokes.some((stroke) => stroke.id === op.stroke.id)) {
    state.seq += 1;
    op.stroke.t = state.seq;
  }
  if (op.type === 'eraser.add' && !state.canvas.erasers.some((eraser) => eraser.id === op.eraser.id)) {
    state.seq += 1;
    op.eraser.t = state.seq;
  }
  if (op.type === 'node.upsert') {
    const previous = state.canvas.nodes.find((node) => node.id === op.node.id);
    if (previous) op.node.t = previous.t;
    else {
      state.seq += 1;
      op.node.t = state.seq;
    }
  }
  if (op.type === 'widget.upsert') {
    const previous = state.canvas.widgets.find((widget) => widget.id === op.widget.id);
    if (previous) op.widget.t = previous.t;
    else {
      state.seq += 1;
      op.widget.t = state.seq;
    }
  }
  return op;
}

function finitePoint(raw) {
  const x = Number(raw?.x);
  const y = Number(raw?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1_000_000 || Math.abs(y) > 1_000_000) return null;
  return {
    x,
    y,
    p: Math.min(1, Math.max(0, Number(raw?.p) || 0.55)),
    s: Math.min(400, Math.max(0, Number(raw?.s) || 0)),
  };
}

function liveBox(raw) {
  if (!raw || typeof raw !== 'object' || !ID_RE.test(raw.id || '')) return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  const w = Number(raw.w);
  const h = Number(raw.h);
  if (![x, y, w, h].every((value) => Number.isFinite(value))) return null;
  if (Math.abs(x) > 1_000_000 || Math.abs(y) > 1_000_000) return null;
  if (w < 36 || h < 24 || w > 2600 || h > 2000) return null;
  return { id: raw.id, x, y, w, h };
}

export function attachBoardSync({ io, pool, redis, session }) {
  const tails = new Map();

  function enqueue(boardId, task) {
    const previous = tails.get(boardId) || Promise.resolve();
    const current = previous.then(task, task);
    tails.set(boardId, current.then(() => undefined, () => undefined));
    return current;
  }

  async function historyCounts(boardId, userId) {
    const [undo, redo] = await Promise.all([
      redis.lLen(undoKey(boardId, userId)),
      redis.lLen(redoKey(boardId, userId)),
    ]);
    return { undo: Number(undo) || 0, redo: Number(redo) || 0 };
  }

  async function listPresence(boardId) {
    const all = await redis.hGetAll(presenceKey(boardId));
    const now = Date.now();
    const list = [];
    for (const [field, raw] of Object.entries(all || {})) {
      try {
        const item = JSON.parse(raw);
        if (now - Number(item.ts) > 15000) {
          await redis.hDel(presenceKey(boardId), field);
          continue;
        }
        list.push(item);
      } catch {
        await redis.hDel(presenceKey(boardId), field);
      }
    }
    return list;
  }

  async function leaveBoard(socket) {
    const boardId = socket.data.boardId;
    if (!boardId) return;
    await redis.hDel(presenceKey(boardId), socket.id);
    const presence = await listPresence(boardId);
    socket.to(room(boardId)).emit('presence', { presence });
    socket.leave(room(boardId));
    socket.data.boardId = null;
    socket.data.permission = null;
  }

  async function rememberPresence(socket, x = 0, y = 0) {
    const record = { ...actor(socket), x, y, ts: Date.now() };
    await redis.hSet(presenceKey(socket.data.boardId), socket.id, JSON.stringify(record));
    await redis.expire(presenceKey(socket.data.boardId), 40);
    return record;
  }

  io.use(async (socket, next) => {
    try {
      const token = readCookie(socket.handshake.headers.cookie, session.COOKIE);
      socket.data.user = await session.userFromToken(token);
      next();
    } catch (error) {
      next(error);
    }
  });

  io.on('connection', (socket) => {
    const canEdit = () => socket.data.permission === 'edit' && socket.data.boardId && socket.data.user;

    socket.on('join', async (payload = {}, ack) => {
      try {
        const access = await resolveAccess(pool, payload.ref, socket.data.user);
        if (!access) {
          ack?.({ ok: false, detail: 'Không có quyền vào bảng này' });
          return;
        }
        if (socket.data.boardId && socket.data.boardId !== access.board.id) await leaveBoard(socket);
        socket.join(room(access.board.id));
        socket.data.boardId = access.board.id;
        socket.data.permission = access.permission;
        const state = await readState(redis, pool, access.board.id);
        if (!state) {
          ack?.({ ok: false, detail: 'Không đọc được bảng' });
          return;
        }
        const record = await rememberPresence(socket);
        const presence = await listPresence(access.board.id);
        const history = socket.data.user && access.permission === 'edit'
          ? await historyCounts(access.board.id, socket.data.user.id)
          : { undo: 0, redo: 0 };
        const body = {
          ok: true,
          board: {
            id: access.board.id,
            title: state.title || access.board.title,
            theme: state.theme,
            shareToken: access.board.share_token,
            sharePermission: access.board.share_permission,
            allowClone: Boolean(access.board.allow_clone),
            ownerId: access.board.owner_id,
            permission: access.permission,
            canClone: access.canClone,
            isOwner: access.isOwner,
          },
          state: publicState(state),
          presence,
          self: record,
          user: publicUser(socket.data.user),
          history,
        };
        socket.emit('joined', body);
        socket.to(room(access.board.id)).emit('presence', { presence });
        ack?.(body);
      } catch (error) {
        console.error('join:', error.message);
        ack?.({ ok: false, detail: 'Không vào được bảng' });
      }
    });

    socket.on('op', (payload, ack) => {
      commit(socket, payload?.op || payload, ack).catch((error) => {
        console.error('op:', error.message);
        ack?.({ ok: false, detail: 'Lỗi đồng bộ' });
      });
    });

    socket.on('stroke_end', (payload, ack) => {
      commit(socket, { type: 'stroke.add', stroke: payload?.stroke }, ack).catch((error) => {
        console.error('stroke:', error.message);
        ack?.({ ok: false, detail: 'Lỗi đồng bộ nét vẽ' });
      });
    });

    socket.on('undo', (_payload, ack) => {
      stepHistory(socket, 'undo', ack).catch((error) => {
        console.error('undo:', error.message);
        ack?.({ ok: false, detail: 'Không hoàn tác được' });
      });
    });

    socket.on('redo', (_payload, ack) => {
      stepHistory(socket, 'redo', ack).catch((error) => {
        console.error('redo:', error.message);
        ack?.({ ok: false, detail: 'Không làm lại được' });
      });
    });

    socket.on('stroke_begin', (payload) => {
      if (!canEdit()) return;
      const stroke = payload?.stroke;
      if (!stroke || !ID_RE.test(stroke.id || '')) return;
      const seeded = {
        ...stroke,
        points: Array.isArray(stroke.points) && stroke.points.length
          ? stroke.points
          : [{ x: 0, y: 0, p: 0.5, s: 0 }],
      };
      const op = normalizeOp({ type: 'stroke.add', stroke: seeded });
      if (!op) return;
      if (!Array.isArray(stroke.points) || stroke.points.length === 0) op.stroke.points = [];
      socket.to(room(socket.data.boardId)).emit('stroke_begin', { stroke: op.stroke, by: actor(socket) });
    });

    socket.on('stroke_chunk', (payload) => {
      if (!canEdit()) return;
      const now = Date.now();
      if (!socket.data.chunkWindow || now > socket.data.chunkWindow) {
        socket.data.chunkWindow = now + 1000;
        socket.data.chunks = 0;
      }
      socket.data.chunks += 1;
      if (socket.data.chunks > 80) return;
      if (!payload || !ID_RE.test(payload.id || '') || !Array.isArray(payload.points) || payload.points.length > 300) return;
      const points = [];
      for (const item of payload.points) {
        const point = finitePoint(item);
        if (!point) return;
        points.push(point);
      }
      socket.to(room(socket.data.boardId)).emit('stroke_chunk', { id: payload.id, points, by: actor(socket).id });
    });

    socket.on('eraser_preview', (payload) => {
      if (!canEdit()) return;
      if (!payload || !ID_RE.test(payload.id || '') || !Array.isArray(payload.rects) || payload.rects.length > 40) return;
      const rects = [];
      for (const rect of payload.rects) {
        const x = Number(rect?.x);
        const y = Number(rect?.y);
        const w = Number(rect?.w);
        const h = Number(rect?.h);
        if (![x, y, w, h].every((value) => Number.isFinite(value))) return;
        if (w < 1 || h < 1 || w > 2000 || h > 2000) return;
        rects.push({ x, y, w, h });
      }
      socket.to(room(socket.data.boardId)).emit('eraser_preview', { id: payload.id, rects });
    });

    socket.on('node_live', (payload) => {
      if (!canEdit()) return;
      const box = liveBox(payload);
      if (!box) return;
      socket.to(room(socket.data.boardId)).emit('node_live', { ...box, by: actor(socket).id });
    });

    socket.on('widget_live', (payload) => {
      if (!canEdit()) return;
      const box = liveBox(payload);
      if (!box) return;
      socket.to(room(socket.data.boardId)).emit('widget_live', { ...box, by: actor(socket).id });
    });

    socket.on('cursor', async (payload) => {
      if (!socket.data.boardId) return;
      const now = Date.now();
      if (socket.data.cursorAt && now - socket.data.cursorAt < 40) return;
      socket.data.cursorAt = now;
      const x = Number(payload?.x);
      const y = Number(payload?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) return;
      try {
        const record = await rememberPresence(socket, x, y);
        socket.to(room(socket.data.boardId)).emit('cursor', record);
      } catch (error) {
        console.error('cursor:', error.message);
      }
    });

    socket.on('pulse', async () => {
      if (!socket.data.boardId) return;
      try {
        const current = await redis.hGet(presenceKey(socket.data.boardId), socket.id);
        if (!current) {
          await rememberPresence(socket);
          return;
        }
        const record = JSON.parse(current);
        record.ts = Date.now();
        await redis.hSet(presenceKey(socket.data.boardId), socket.id, JSON.stringify(record));
        await redis.expire(presenceKey(socket.data.boardId), 40);
      } catch (error) {
        console.error('pulse:', error.message);
      }
    });

    socket.on('thumbnail', (payload) => {
      if (!canEdit()) return;
      const dataUrl = payload?.dataUrl;
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg') || dataUrl.length > 150000) return;
      const boardId = socket.data.boardId;
      enqueue(boardId, async () => {
        const state = await readState(redis, pool, boardId);
        if (!state) return;
        state.thumbnail = dataUrl;
        await writeState(redis, boardId, state);
      }).catch((error) => console.error('thumbnail:', error.message));
    });

    socket.on('theme', (payload, ack) => {
      if (!canEdit()) {
        ack?.({ ok: false, detail: 'Bạn chỉ được xem bảng này' });
        return;
      }
      const theme = payload?.theme;
      if (!THEMES.has(theme)) {
        ack?.({ ok: false, detail: 'Giao diện không hợp lệ' });
        return;
      }
      const boardId = socket.data.boardId;
      enqueue(boardId, async () => {
        const state = await readState(redis, pool, boardId);
        if (!state) {
          ack?.({ ok: false, detail: 'Không thấy bảng' });
          return;
        }
        state.theme = theme;
        await writeState(redis, boardId, state);
        await pool.execute('UPDATE boards SET theme = ? WHERE id = ?', [theme, boardId]);
        io.to(room(boardId)).emit('theme', { theme });
        ack?.({ ok: true, theme });
      }).catch((error) => {
        console.error('theme:', error.message);
        ack?.({ ok: false, detail: 'Không đổi được giao diện' });
      });
    });

    socket.on('disconnect', () => {
      leaveBoard(socket).catch((error) => console.error('leave:', error.message));
    });
  });

  async function commit(socket, rawOp, ack) {
    if (socket.data.permission !== 'edit' || !socket.data.user || !socket.data.boardId) {
      ack?.({ ok: false, detail: 'Bạn chỉ được xem bảng này' });
      return;
    }
    const clean = normalizeOp(rawOp);
    if (!clean) {
      ack?.({ ok: false, detail: 'Thao tác không hợp lệ' });
      return;
    }
    const boardId = socket.data.boardId;
    const userId = socket.data.user.id;
    await enqueue(boardId, async () => {
      const state = await readState(redis, pool, boardId);
      if (!state) {
        ack?.({ ok: false, detail: 'Không thấy bảng' });
        return;
      }
      const previousSeq = state.seq;
      const op = stamp(state, structuredClone(clean));
      const result = applyOp(state.canvas, op);
      if (!result) {
        state.seq = previousSeq;
        ack?.({ ok: false, detail: 'Không áp dụng được thao tác' });
        return;
      }
      if (result.duplicate) {
        state.seq = previousSeq;
        ack?.({ ok: true, duplicate: true, version: state.version });
        return;
      }
      state.version += 1;
      await writeState(redis, boardId, state);
      if (result.inverse) {
        await redis.lPush(undoKey(boardId, userId), JSON.stringify({ inverse: result.inverse }));
        await redis.lTrim(undoKey(boardId, userId), 0, 99);
        await redis.del(redoKey(boardId, userId));
      }
      const history = await historyCounts(boardId, userId);
      io.to(room(boardId)).emit('op', { op, version: state.version, by: userId });
      ack?.({ ok: true, op, version: state.version, history });
    });
  }

  async function stepHistory(socket, direction, ack) {
    if (socket.data.permission !== 'edit' || !socket.data.user || !socket.data.boardId) {
      ack?.({ ok: false, detail: 'Bạn chỉ được xem bảng này' });
      return;
    }
    const boardId = socket.data.boardId;
    const userId = socket.data.user.id;
    const fromKey = direction === 'undo' ? undoKey(boardId, userId) : redoKey(boardId, userId);
    const toKey = direction === 'undo' ? redoKey(boardId, userId) : undoKey(boardId, userId);
    await enqueue(boardId, async () => {
      const raw = await redis.lPop(fromKey);
      if (!raw) {
        ack?.({ ok: true, empty: true, history: await historyCounts(boardId, userId) });
        return;
      }
      let inverse = null;
      try {
        inverse = normalizeOp(JSON.parse(raw).inverse);
      } catch {
        inverse = null;
      }
      if (!inverse) {
        ack?.({ ok: false, detail: 'Lịch sử không dùng được' });
        return;
      }
      const state = await readState(redis, pool, boardId);
      if (!state) {
        await redis.lPush(fromKey, raw);
        ack?.({ ok: false, detail: 'Không thấy bảng' });
        return;
      }
      const result = applyOp(state.canvas, inverse);
      if (!result || result.duplicate) {
        await redis.lPush(fromKey, raw);
        ack?.({ ok: false, detail: direction === 'undo' ? 'Không hoàn tác được' : 'Không làm lại được' });
        return;
      }
      state.version += 1;
      await writeState(redis, boardId, state);
      if (result.inverse) {
        await redis.lPush(toKey, JSON.stringify({ inverse: result.inverse }));
        await redis.lTrim(toKey, 0, 99);
      }
      const history = await historyCounts(boardId, userId);
      io.to(room(boardId)).emit('op', { op: inverse, version: state.version, by: userId });
      ack?.({ ok: true, op: inverse, version: state.version, history });
    });
  }
}
