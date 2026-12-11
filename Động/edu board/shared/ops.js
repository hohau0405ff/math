import { expandSubtree, hasCycle } from './mindmap.js';
import { safeAssetUrl, safeHttpUrl } from './media.js';

export const THEMES = new Set(['chalk_green', 'chalk_black', 'paper_grid', 'paper_dots']);
export const SHAPE_TOOLS = new Set([
  'line',
  'arrow',
  'double_arrow',
  'axes',
  'rect',
  'round_rect',
  'ellipse',
  'triangle',
  'right_triangle',
  'diamond',
  'parallelogram',
  'trapezoid',
  'pentagon',
  'hexagon',
  'star',
  'cylinder',
  'cube',
]);
const ID_RE = /^[a-z]{2,5}_[0-9a-f]{12,32}$/;
const FREEHAND = new Set(['chalk', 'pen', 'highlighter']);
const SHAPES = SHAPE_TOOLS;
const STROKE_TOOLS = new Set(['chalk', 'pen', 'highlighter', 'text', ...SHAPE_TOOLS]);
const MAX_COORD = 1_000_000;

export function emptyCanvas() {
  return { strokes: [], erasers: [], nodes: [], widgets: [] };
}

export function uid(prefix) {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return `${prefix}${hex}`;
}

function finite(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  if (number < min || number > max) return null;
  return number;
}

function color(value, fallback) {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase();
  return fallback;
}

function clip(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, '').slice(0, max);
}

function cleanId(value) {
  return typeof value === 'string' && ID_RE.test(value) ? value : null;
}

function point(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = finite(raw.x, -MAX_COORD, MAX_COORD);
  const y = finite(raw.y, -MAX_COORD, MAX_COORD);
  if (x === null || y === null) return null;
  const p = finite(raw.p ?? 0.55, 0, 1);
  const s = finite(raw.s ?? 0, 0, 400);
  if (p === null || s === null) return null;
  return { x, y, p, s };
}

function normalizeStroke(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = cleanId(raw.id);
  const tool = STROKE_TOOLS.has(raw.tool) ? raw.tool : null;
  if (!id || !tool) return null;
  const stroke = {
    id,
    tool,
    color: color(raw.color, tool === 'highlighter' ? '#ffe066' : '#f4f1e8'),
    size: finite(raw.size ?? 4, 0.5, 180) ?? 4,
    opacity: finite(raw.opacity ?? 1, 0.05, 1) ?? 1,
    t: finite(raw.t ?? 0, 0, Number.MAX_SAFE_INTEGER) ?? 0,
  };
  if (FREEHAND.has(tool)) {
    if (!Array.isArray(raw.points) || raw.points.length < 1 || raw.points.length > 15000) return null;
    const points = [];
    for (const item of raw.points) {
      const next = point(item);
      if (!next) return null;
      points.push(next);
    }
    stroke.points = points;
    return stroke;
  }
  if (SHAPES.has(tool)) {
    const x1 = finite(raw.x1, -MAX_COORD, MAX_COORD);
    const y1 = finite(raw.y1, -MAX_COORD, MAX_COORD);
    const x2 = finite(raw.x2, -MAX_COORD, MAX_COORD);
    const y2 = finite(raw.y2, -MAX_COORD, MAX_COORD);
    if ([x1, y1, x2, y2].some((value) => value === null)) return null;
    return { ...stroke, x1, y1, x2, y2 };
  }
  const text = clip(raw.text, 4000);
  if (!text.trim()) return null;
  const x = finite(raw.x, -MAX_COORD, MAX_COORD);
  const y = finite(raw.y, -MAX_COORD, MAX_COORD);
  if (x === null || y === null) return null;
  return {
    ...stroke,
    x,
    y,
    text,
    latex: Boolean(raw.latex),
    w: finite(raw.w ?? 0, 0, 4000) ?? 0,
    h: finite(raw.h ?? 0, 0, 2000) ?? 0,
  };
}

function normalizeEraser(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = cleanId(raw.id);
  if (!id || !Array.isArray(raw.rects) || raw.rects.length < 1 || raw.rects.length > 4000) return null;
  const rects = [];
  for (const rect of raw.rects) {
    const x = finite(rect?.x, -MAX_COORD, MAX_COORD);
    const y = finite(rect?.y, -MAX_COORD, MAX_COORD);
    const w = finite(rect?.w, 1, 2000);
    const h = finite(rect?.h, 1, 2000);
    if ([x, y, w, h].some((value) => value === null)) return null;
    rects.push({ x, y, w, h });
  }
  return {
    id,
    rects,
    t: finite(raw.t ?? 0, 0, Number.MAX_SAFE_INTEGER) ?? 0,
  };
}

function normalizeNode(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = cleanId(raw.id);
  if (!id) return null;
  const parentId = raw.parentId == null || raw.parentId === '' ? null : cleanId(raw.parentId);
  if (raw.parentId && !parentId) return null;
  const x = finite(raw.x, -MAX_COORD, MAX_COORD);
  const y = finite(raw.y, -MAX_COORD, MAX_COORD);
  const w = finite(raw.w ?? 180, 72, 520);
  const h = finite(raw.h ?? 56, 36, 260);
  if ([x, y, w, h].some((value) => value === null)) return null;
  return {
    id,
    parentId,
    x,
    y,
    w,
    h,
    text: clip(raw.text ?? 'Ý mới', 500) || 'Ý mới',
    color: color(raw.color, '#f6e7a8'),
    collapsed: Boolean(raw.collapsed),
    radius: finite(raw.radius ?? 16, 0, 40) ?? 16,
    t: finite(raw.t ?? 0, 0, Number.MAX_SAFE_INTEGER) ?? 0,
  };
}

function normalizeWidget(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = cleanId(raw.id);
  const type = ['image', 'youtube', 'video', 'iframe', 'geochalk'].includes(raw.type) ? raw.type : null;
  if (!id || !type) return null;
  const x = finite(raw.x, -MAX_COORD, MAX_COORD);
  const y = finite(raw.y, -MAX_COORD, MAX_COORD);
  const w = finite(raw.w, 80, 2400);
  const h = finite(raw.h, 60, 1800);
  if ([x, y, w, h].some((value) => value === null)) return null;
  let src = null;
  let youtubeId = null;
  if (type === 'youtube') {
    youtubeId = typeof raw.youtubeId === 'string' && /^[\w-]{11}$/.test(raw.youtubeId) ? raw.youtubeId : null;
    if (!youtubeId) return null;
    src = `https://www.youtube-nocookie.com/embed/${youtubeId}`;
  } else if (type === 'iframe' || type === 'geochalk') {
    src = safeHttpUrl(raw.src);
    if (!src) return null;
  } else {
    src = safeAssetUrl(raw.src);
    if (!src) return null;
  }
  return {
    id,
    type,
    x,
    y,
    w,
    h,
    locked: Boolean(raw.locked),
    title: clip(raw.title ?? '', 200),
    src,
    youtubeId,
    ...(type === 'geochalk' ? { cropY: finite(raw.cropY ?? 40, 0, 400) ?? 40 } : {}),
    t: finite(raw.t ?? 0, 0, Number.MAX_SAFE_INTEGER) ?? 0,
  };
}

function normalizeIdList(raw, max) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > max) return null;
  const ids = [];
  for (const id of raw) {
    const clean = cleanId(id);
    if (!clean) return null;
    ids.push(clean);
  }
  return ids;
}

export function normalizeOp(op) {
  if (!op || typeof op !== 'object') return null;
  if (op.type === 'stroke.add') {
    const stroke = normalizeStroke(op.stroke);
    return stroke ? { type: 'stroke.add', stroke } : null;
  }
  if (op.type === 'stroke.remove') {
    const id = cleanId(op.id);
    return id ? { type: 'stroke.remove', id } : null;
  }
  if (op.type === 'eraser.add') {
    const eraser = normalizeEraser(op.eraser);
    return eraser ? { type: 'eraser.add', eraser } : null;
  }
  if (op.type === 'eraser.remove') {
    const id = cleanId(op.id);
    return id ? { type: 'eraser.remove', id } : null;
  }
  if (op.type === 'node.upsert') {
    const node = normalizeNode(op.node);
    return node ? { type: 'node.upsert', node } : null;
  }
  if (op.type === 'node.delete') {
    const ids = normalizeIdList(op.ids, 1000);
    return ids ? { type: 'node.delete', ids } : null;
  }
  if (op.type === 'node.restore') {
    if (!Array.isArray(op.nodes) || op.nodes.length < 1 || op.nodes.length > 1000) return null;
    const nodes = op.nodes.map(normalizeNode);
    if (nodes.some((node) => !node)) return null;
    return { type: 'node.restore', nodes };
  }
  if (op.type === 'widget.upsert') {
    const widget = normalizeWidget(op.widget);
    return widget ? { type: 'widget.upsert', widget } : null;
  }
  if (op.type === 'widget.delete') {
    const ids = normalizeIdList(op.ids, 50);
    return ids ? { type: 'widget.delete', ids } : null;
  }
  if (op.type === 'widget.restore') {
    if (!Array.isArray(op.widgets) || op.widgets.length < 1 || op.widgets.length > 50) return null;
    const widgets = op.widgets.map(normalizeWidget);
    if (widgets.some((widget) => !widget)) return null;
    return { type: 'widget.restore', widgets };
  }
  return null;
}

export function sanitizeCanvas(input) {
  const canvas = emptyCanvas();
  if (!input || typeof input !== 'object') return canvas;
  for (const stroke of input.strokes || []) {
    const op = normalizeOp({ type: 'stroke.add', stroke });
    if (op && canvas.strokes.length < 8000) canvas.strokes.push(op.stroke);
  }
  for (const eraser of input.erasers || []) {
    const op = normalizeOp({ type: 'eraser.add', eraser });
    if (op && canvas.erasers.length < 4000) canvas.erasers.push(op.eraser);
  }
  for (const node of input.nodes || []) {
    const op = normalizeOp({ type: 'node.upsert', node });
    if (!op || canvas.nodes.length >= 1000) continue;
    const next = canvas.nodes.concat(op.node);
    if (!hasCycle(next)) canvas.nodes.push(op.node);
  }
  for (const widget of input.widgets || []) {
    const op = normalizeOp({ type: 'widget.upsert', widget });
    if (op && canvas.widgets.length < 200) canvas.widgets.push(op.widget);
  }
  return canvas;
}

export function inferSeq(canvas) {
  let max = 0;
  for (const item of [...canvas.strokes, ...canvas.erasers, ...canvas.nodes, ...canvas.widgets]) {
    max = Math.max(max, Number(item.t) || 0);
  }
  return max;
}

/**
 * Mutates canvas. Returns { inverse } when the document changed,
 * { duplicate: true } when the same id was already present, or null.
 */
export function applyOp(canvas, rawOp) {
  const op = rawOp?.type ? rawOp : null;
  if (!op) return null;
  if (op.type === 'stroke.add') {
    const index = canvas.strokes.findIndex((stroke) => stroke.id === op.stroke.id);
    if (index >= 0) {
      canvas.strokes[index] = op.stroke;
      return { duplicate: true };
    }
    if (canvas.strokes.length >= 8000) return null;
    canvas.strokes.push(op.stroke);
    return { inverse: { type: 'stroke.remove', id: op.stroke.id } };
  }
  if (op.type === 'stroke.remove') {
    const index = canvas.strokes.findIndex((stroke) => stroke.id === op.id);
    if (index < 0) return null;
    const [stroke] = canvas.strokes.splice(index, 1);
    return { inverse: { type: 'stroke.add', stroke } };
  }
  if (op.type === 'eraser.add') {
    const index = canvas.erasers.findIndex((eraser) => eraser.id === op.eraser.id);
    if (index >= 0) {
      canvas.erasers[index] = op.eraser;
      return { duplicate: true };
    }
    if (canvas.erasers.length >= 4000) return null;
    canvas.erasers.push(op.eraser);
    return { inverse: { type: 'eraser.remove', id: op.eraser.id } };
  }
  if (op.type === 'eraser.remove') {
    const index = canvas.erasers.findIndex((eraser) => eraser.id === op.id);
    if (index < 0) return null;
    const [eraser] = canvas.erasers.splice(index, 1);
    return { inverse: { type: 'eraser.add', eraser } };
  }
  if (op.type === 'node.upsert') {
    if (op.node.parentId && !canvas.nodes.some((node) => node.id === op.node.parentId)) return null;
    const next = canvas.nodes.filter((node) => node.id !== op.node.id).concat(op.node);
    if (hasCycle(next)) return null;
    if (!canvas.nodes.some((node) => node.id === op.node.id) && canvas.nodes.length >= 1000) return null;
    const prev = canvas.nodes.find((node) => node.id === op.node.id) || null;
    canvas.nodes = next;
    if (prev) return { inverse: { type: 'node.upsert', node: prev } };
    return { inverse: { type: 'node.delete', ids: [op.node.id] } };
  }
  if (op.type === 'node.delete') {
    const ids = expandSubtree(canvas.nodes, op.ids);
    if (!ids.length) return null;
    const idSet = new Set(ids);
    const removed = canvas.nodes.filter((node) => idSet.has(node.id));
    canvas.nodes = canvas.nodes.filter((node) => !idSet.has(node.id));
    return { inverse: { type: 'node.restore', nodes: removed } };
  }
  if (op.type === 'node.restore') {
    const known = new Set(canvas.nodes.map((node) => node.id));
    const adding = op.nodes.filter((node) => !known.has(node.id));
    if (!adding.length) return { duplicate: true };
    if (canvas.nodes.length + adding.length > 1000) return null;
    const next = canvas.nodes.concat(adding);
    if (hasCycle(next)) return null;
    canvas.nodes = next;
    return { inverse: { type: 'node.delete', ids: adding.map((node) => node.id) } };
  }
  if (op.type === 'widget.upsert') {
    const prev = canvas.widgets.find((widget) => widget.id === op.widget.id) || null;
    if (!prev && canvas.widgets.length >= 200) return null;
    canvas.widgets = canvas.widgets.filter((widget) => widget.id !== op.widget.id).concat(op.widget);
    if (prev) return { inverse: { type: 'widget.upsert', widget: prev } };
    return { inverse: { type: 'widget.delete', ids: [op.widget.id] } };
  }
  if (op.type === 'widget.delete') {
    const idSet = new Set(op.ids);
    const removed = canvas.widgets.filter((widget) => idSet.has(widget.id));
    if (!removed.length) return null;
    canvas.widgets = canvas.widgets.filter((widget) => !idSet.has(widget.id));
    return { inverse: { type: 'widget.restore', widgets: removed } };
  }
  if (op.type === 'widget.restore') {
    const known = new Set(canvas.widgets.map((widget) => widget.id));
    const adding = op.widgets.filter((widget) => !known.has(widget.id));
    if (!adding.length) return { duplicate: true };
    if (canvas.widgets.length + adding.length > 200) return null;
    canvas.widgets = canvas.widgets.concat(adding);
    return { inverse: { type: 'widget.delete', ids: adding.map((widget) => widget.id) } };
  }
  return null;
}
