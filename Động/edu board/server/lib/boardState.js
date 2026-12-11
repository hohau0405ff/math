import { emptyCanvas, inferSeq, sanitizeCanvas, THEMES } from '../../shared/ops.js';

export function stateKey(boardId) {
  return `board:state:${boardId}`;
}

export function undoKey(boardId, userId) {
  return `board:undo:${boardId}:${userId}`;
}

export function redoKey(boardId, userId) {
  return `board:redo:${boardId}:${userId}`;
}

export function presenceKey(boardId) {
  return `presence:${boardId}`;
}

export function stateFromRow(row) {
  let canvas = emptyCanvas();
  if (row.canvas_data) {
    try {
      canvas = sanitizeCanvas(JSON.parse(row.canvas_data));
    } catch {
      canvas = emptyCanvas();
    }
  }
  return {
    version: 1,
    seq: inferSeq(canvas),
    theme: THEMES.has(row.theme) ? row.theme : 'chalk_green',
    title: row.title,
    thumbnail: row.thumbnail || null,
    canvas,
  };
}

export function publicState(state) {
  return {
    version: state.version,
    seq: state.seq,
    theme: state.theme,
    title: state.title,
    canvas: state.canvas,
  };
}

export async function readState(redis, pool, boardId) {
  const raw = await redis.get(stateKey(boardId));
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.canvas) {
        parsed.canvas = sanitizeCanvas(parsed.canvas);
        parsed.seq = Number(parsed.seq) || inferSeq(parsed.canvas);
        parsed.version = Number(parsed.version) || 1;
        parsed.theme = THEMES.has(parsed.theme) ? parsed.theme : 'chalk_green';
        return parsed;
      }
    } catch {
      /* The SQL copy is the recovery path. */
    }
  }
  const [rows] = await pool.execute('SELECT * FROM boards WHERE id = ?', [boardId]);
  if (!rows[0]) return null;
  const state = stateFromRow(rows[0]);
  await redis.set(stateKey(boardId), JSON.stringify(state));
  return state;
}

export async function writeState(redis, boardId, state) {
  await redis.set(stateKey(boardId), JSON.stringify(state));
  await redis.sAdd('board:dirty', boardId);
  await redis.hSet('board:dirty:ts', boardId, String(Date.now()));
}

export async function patchCachedMeta(redis, boardId, patch) {
  const raw = await redis.get(stateKey(boardId));
  if (!raw) return;
  try {
    const state = JSON.parse(raw);
    Object.assign(state, patch);
    await redis.set(stateKey(boardId), JSON.stringify(state));
  } catch {
    await redis.del(stateKey(boardId));
  }
}
