const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;

function iso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function presentBoard(row, extra = {}) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    theme: row.theme,
    shareToken: row.share_token,
    sharePermission: row.share_permission,
    allowClone: Boolean(row.allow_clone),
    thumbnail: row.thumbnail || null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    ...extra,
  };
}

export async function findBoard(pool, ref) {
  if (typeof ref !== 'string') return null;
  const key = ref.trim();
  if (!key || key.length > 64) return null;
  if (UUID_RE.test(key)) {
    const [rows] = await pool.execute('SELECT * FROM boards WHERE id = ?', [key]);
    if (rows[0]) return { board: rows[0], matched: 'id' };
  }
  if (TOKEN_RE.test(key)) {
    const [rows] = await pool.execute('SELECT * FROM boards WHERE share_token = ?', [key]);
    if (rows[0]) return { board: rows[0], matched: 'token' };
  }
  return null;
}

export async function resolveAccess(pool, ref, user) {
  const found = await findBoard(pool, ref);
  if (!found) return null;
  const { board, matched } = found;
  const isOwner = Boolean(user && board.owner_id === user.id);
  if (isOwner) {
    return { board, permission: 'edit', canClone: false, isOwner: true, matched };
  }
  if (matched !== 'token' || board.share_permission === 'private') return null;
  const canEdit = board.share_permission === 'edit' && Boolean(user);
  return {
    board,
    permission: canEdit ? 'edit' : 'view',
    canClone: Boolean(board.allow_clone && user),
    isOwner: false,
    matched,
  };
}

export function cleanTitle(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 255);
}

export function newShareToken() {
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString('base64url');
}
