import { sanitizeCanvas, THEMES } from '../../shared/ops.js';
import { stateKey } from '../lib/boardState.js';

export function startFlushWorker({ redis, pool, intervalMs = 1000, debounceMs = 3000 }) {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    tick(false).finally(() => {
      running = false;
    });
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  async function flushOne(boardId, force) {
    const ts1 = await redis.hGet('board:dirty:ts', boardId);
    if (!ts1) {
      await redis.sRem('board:dirty', boardId);
      return;
    }
    if (!force && Date.now() - Number(ts1) < debounceMs) return;
    const raw = await redis.get(stateKey(boardId));
    const ts2 = await redis.hGet('board:dirty:ts', boardId);
    if (!raw || ts1 !== ts2) return;
    const state = JSON.parse(raw);
    const canvas = JSON.stringify(sanitizeCanvas(state.canvas));
    const theme = THEMES.has(state.theme) ? state.theme : 'chalk_green';
    const title = String(state.title || 'Bảng chưa đặt tên').replace(/[\u0000-\u001F]/g, '').slice(0, 255);
    const thumbnail = typeof state.thumbnail === 'string' && state.thumbnail.length < 180000
      ? state.thumbnail
      : null;
    const [result] = await pool.execute(
      `UPDATE boards
       SET canvas_data = ?, theme = ?, title = ?, thumbnail = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [canvas, theme, title || 'Bảng chưa đặt tên', thumbnail, boardId],
    );
    const ts3 = await redis.hGet('board:dirty:ts', boardId);
    if (ts3 === ts1 || result.affectedRows === 0) await redis.sRem('board:dirty', boardId);
    if (result.affectedRows === 0) await redis.del(stateKey(boardId));
  }

  async function tick(force) {
    const ids = await redis.sMembers('board:dirty');
    for (const boardId of ids) {
      try {
        await flushOne(boardId, force);
      } catch (error) {
        console.error(`Flush ${boardId}:`, error.message);
      }
    }
  }

  return {
    stop() {
      clearInterval(timer);
    },
    flushAll() {
      return tick(true);
    },
  };
}
