import { mindmapCurve, mindmapEndpoints } from '../shared/mindmap.js';
import { SHAPE_TOOLS, uid } from '../shared/ops.js';
import {
  createTipCache,
  drawEraser,
  drawStroke,
  hitStroke,
  rectsIntersect,
  strokeBounds,
  unionBounds,
} from './draw.js';

const TILE = 512;
const THEME_KEY = 'eduboard-theme';
const GRID_GAP = 28;
const MAJOR_EVERY = 4;

const THEME_BACKDROP = {
  chalk_green: {
    base: '#1c5340',
    minor: 'rgba(244, 241, 232, 0.08)',
    major: 'rgba(244, 241, 232, 0.18)',
    shadeInner: 'rgba(255, 255, 255, 0.05)',
    shadeOuter: 'rgba(0, 0, 0, 0.28)',
  },
  chalk_black: {
    base: '#14161a',
    minor: 'rgba(244, 241, 232, 0.07)',
    major: 'rgba(244, 241, 232, 0.16)',
    shadeInner: 'rgba(0, 0, 0, 0)',
    shadeOuter: 'rgba(0, 0, 0, 0.45)',
  },
  paper_grid: {
    base: '#f4f1e8',
    minor: '#e3dac9',
    major: '#d1c6b1',
  },
  paper_dots: {
    base: '#f4f1e8',
    dot: '#c9bfae',
  },
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function drawGridLines(ctx, bounds, zoom, style) {
  const { left, top, right, bottom } = bounds;
  const startX = Math.floor(left / GRID_GAP);
  const endX = Math.ceil(right / GRID_GAP);
  const startY = Math.floor(top / GRID_GAP);
  const endY = Math.ceil(bottom / GRID_GAP);
  ctx.lineWidth = 1 / zoom;

  if (zoom >= 0.45) {
    ctx.strokeStyle = style.minor;
    ctx.beginPath();
    for (let ix = startX; ix <= endX; ix += 1) {
      if (ix % MAJOR_EVERY === 0) continue;
      const x = ix * GRID_GAP;
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
    }
    for (let iy = startY; iy <= endY; iy += 1) {
      if (iy % MAJOR_EVERY === 0) continue;
      const y = iy * GRID_GAP;
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = style.major;
  ctx.beginPath();
  const firstMajorX = Math.ceil(startX / MAJOR_EVERY) * MAJOR_EVERY;
  for (let ix = firstMajorX; ix <= endX; ix += MAJOR_EVERY) {
    const x = ix * GRID_GAP;
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
  }
  const firstMajorY = Math.ceil(startY / MAJOR_EVERY) * MAJOR_EVERY;
  for (let iy = firstMajorY; iy <= endY; iy += MAJOR_EVERY) {
    const y = iy * GRID_GAP;
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
  }
  ctx.stroke();
}

function drawDotGrid(ctx, bounds, zoom, color) {
  const { left, top, right, bottom } = bounds;
  const step = zoom < 0.45 ? GRID_GAP * MAJOR_EVERY : GRID_GAP;
  const startX = Math.floor(left / step);
  const endX = Math.ceil(right / step);
  const startY = Math.floor(top / step);
  const endY = Math.ceil(bottom / step);
  const r = 1.35 / zoom;
  ctx.fillStyle = color;
  for (let ix = startX; ix <= endX; ix += 1) {
    const x = ix * step;
    for (let iy = startY; iy <= endY; iy += 1) {
      ctx.fillRect(x, iy * step, r, r);
    }
  }
}

function drawThemePattern(ctx, bounds, zoom, theme) {
  const style = THEME_BACKDROP[theme] || THEME_BACKDROP.chalk_green;
  if (theme === 'paper_dots') drawDotGrid(ctx, bounds, zoom, style.dot);
  else drawGridLines(ctx, bounds, zoom, style);
}

export function createCanvasEngine({
  boardCanvas,
  fxCanvas,
  worldEl,
  getDoc,
  getTheme,
  canEdit,
  getTool,
  getStyle,
  isTyping,
  onCommit,
  onLive,
  onText,
  onMindmap,
  onBoardDown,
  onCamera,
}) {
  const tips = createTipCache();
  const ink = document.createElement('canvas');
  const tiles = new Map();
  const dirty = new Set();
  const remoteLive = new Map();
  const remoteErase = new Map();
  const particles = [];
  const pointers = new Map();
  let camera = { x: 0, y: 0, zoom: 1 };
  let cameraReady = false;
  let frame = 0;
  let running = true;
  let needsRedraw = true;
  let draft = null;
  let shape = null;
  let eraser = null;
  let pinch = null;
  let spaceDown = false;
  let removedDuringGesture = new Set();
  let cursor = null;

  function screenToWorld(sx, sy) {
    return { x: (sx - camera.x) / camera.zoom, y: (sy - camera.y) / camera.zoom };
  }

  function worldToScreen(wx, wy) {
    return { x: wx * camera.zoom + camera.x, y: wy * camera.zoom + camera.y };
  }

  function localPoint(event) {
    const rect = boardCanvas.getBoundingClientRect();
    return { sx: event.clientX - rect.left, sy: event.clientY - rect.top, rect };
  }

  function ensureCamera() {
    if (cameraReady) return;
    const rect = boardCanvas.getBoundingClientRect();
    if (rect.width < 20) return;
    camera = { x: rect.width * 0.5, y: rect.height * 0.46, zoom: 1 };
    cameraReady = true;
    onCamera?.(camera);
  }

  function markRect(rect) {
    if (!rect || rect.w <= 0 || rect.h <= 0) {
      needsRedraw = true;
      return;
    }
    const x0 = Math.floor(rect.x / TILE);
    const y0 = Math.floor(rect.y / TILE);
    const x1 = Math.floor((rect.x + rect.w) / TILE);
    const y1 = Math.floor((rect.y + rect.h) / TILE);
    for (let ix = x0; ix <= x1; ix += 1) {
      for (let iy = y0; iy <= y1; iy += 1) dirty.add(`${ix},${iy}`);
    }
    needsRedraw = true;
  }

  function resetInk() {
    tiles.clear();
    dirty.clear();
    needsRedraw = true;
  }

  function rebuildTile(ix, iy) {
    const key = `${ix},${iy}`;
    const originX = ix * TILE;
    const originY = iy * TILE;
    const clip = { x: originX, y: originY, w: TILE, h: TILE };
    const doc = getDoc();
    const items = [];
    for (const stroke of doc.strokes) {
      const bounds = strokeBounds(stroke);
      if (rectsIntersect(bounds, clip)) items.push({ t: stroke.t || 0, stroke, bounds });
    }
    for (const item of doc.erasers) {
      const bounds = strokeBounds(item);
      if (rectsIntersect(bounds, clip)) items.push({ t: item.t || 0, eraser: item, bounds });
    }
    if (!items.length) {
      tiles.set(key, null);
      return false;
    }
    let canvas = tiles.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = TILE;
      canvas.height = TILE;
      tiles.set(key, canvas);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, TILE, TILE);
    items.sort((a, b) => a.t - b.t);
    ctx.save();
    ctx.translate(-originX, -originY);
    for (const item of items) {
      if (item.stroke) drawStroke(ctx, item.stroke, tips, clip);
      else drawEraser(ctx, { ...item.eraser, sponge: tips.sponge });
    }
    ctx.restore();
    return true;
  }

  function paintBackdrop(ctx, cssW, cssH, dpr, theme) {
    const style = THEME_BACKDROP[theme] || THEME_BACKDROP.chalk_green;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = style.base;
    ctx.fillRect(0, 0, cssW, cssH);
    if (style.shadeOuter) {
      const innerR = theme === 'chalk_black' ? cssW * 0.2 : cssH * 0.1;
      const centerY = theme === 'chalk_black' ? cssH * 0.45 : cssH * 0.42;
      const shade = ctx.createRadialGradient(cssW * 0.5, centerY, innerR, cssW * 0.5, cssH * 0.5, cssW * 0.75);
      shade.addColorStop(0, style.shadeInner);
      shade.addColorStop(1, style.shadeOuter);
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, cssW, cssH);
    }
    ctx.setTransform(dpr * camera.zoom, 0, 0, dpr * camera.zoom, dpr * camera.x, dpr * camera.y);
    const left = -camera.x / camera.zoom;
    const top = -camera.y / camera.zoom;
    drawThemePattern(ctx, { left, top, right: left + cssW / camera.zoom, bottom: top + cssH / camera.zoom }, camera.zoom, theme);
  }

  function renderBoard() {
    ensureCamera();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = boardCanvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const pxW = Math.max(1, Math.round(cssW * dpr));
    const pxH = Math.max(1, Math.round(cssH * dpr));
    if (boardCanvas.width !== pxW || boardCanvas.height !== pxH) {
      boardCanvas.width = pxW;
      boardCanvas.height = pxH;
      ink.width = pxW;
      ink.height = pxH;
    }
    const ctx = boardCanvas.getContext('2d');
    const ictx = ink.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    paintBackdrop(ctx, cssW, cssH, dpr, getTheme());
    ictx.setTransform(1, 0, 0, 1, 0, 0);
    ictx.clearRect(0, 0, pxW, pxH);
    const left = -camera.x / camera.zoom;
    const top = -camera.y / camera.zoom;
    const right = left + cssW / camera.zoom;
    const bottom = top + cssH / camera.zoom;
    const ix0 = Math.floor(left / TILE) - 1;
    const iy0 = Math.floor(top / TILE) - 1;
    const ix1 = Math.floor(right / TILE) + 1;
    const iy1 = Math.floor(bottom / TILE) + 1;
    let rebuilt = 0;
    let pendingTiles = false;
    for (let ix = ix0; ix <= ix1; ix += 1) {
      for (let iy = iy0; iy <= iy1; iy += 1) {
        const key = `${ix},${iy}`;
        if (!tiles.has(key) || dirty.has(key)) {
          if (rebuilt < 12) {
            if (rebuildTile(ix, iy)) rebuilt += 1;
            dirty.delete(key);
          } else {
            pendingTiles = true;
          }
        }
      }
    }
    ictx.setTransform(dpr * camera.zoom, 0, 0, dpr * camera.zoom, dpr * camera.x, dpr * camera.y);
    ictx.imageSmoothingEnabled = true;
    ictx.imageSmoothingQuality = 'high';
    for (let ix = ix0; ix <= ix1; ix += 1) {
      for (let iy = iy0; iy <= iy1; iy += 1) {
        const tile = tiles.get(`${ix},${iy}`);
        if (tile) ictx.drawImage(tile, ix * TILE, iy * TILE);
      }
    }
    if (draft) drawStroke(ictx, draft, tips);
    for (const stroke of remoteLive.values()) drawStroke(ictx, stroke, tips);
    if (shape) drawStroke(ictx, shape, tips);
    const eraseItems = [];
    if (eraser) eraseItems.push(eraser);
    for (const item of remoteErase.values()) eraseItems.push(item);
    for (const item of eraseItems) drawEraser(ictx, { ...item, sponge: tips.sponge });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ink, 0, 0);
    worldEl.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
    return pendingTiles;
  }

  function renderFx() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = fxCanvas.getBoundingClientRect();
    const pxW = Math.max(1, Math.round(rect.width * dpr));
    const pxH = Math.max(1, Math.round(rect.height * dpr));
    if (fxCanvas.width !== pxW || fxCanvas.height !== pxH) {
      fxCanvas.width = pxW;
      fxCanvas.height = pxH;
    }
    const ctx = fxCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const tool = getTool();
    const pointer = cursor;
    if (pointer && canEdit()) {
      if (tool === 'eraser') {
        const size = getStyle().size;
        const w = size * camera.zoom;
        const h = size * 0.62 * camera.zoom;
        ctx.fillStyle = 'rgba(214, 196, 160, 0.92)';
        ctx.strokeStyle = 'rgba(90, 62, 36, 0.7)';
        ctx.lineWidth = 2;
        roundCursor(ctx, pointer.sx - w / 2, pointer.sy - h / 2, w, h, 8 * camera.zoom);
        ctx.fill();
        ctx.stroke();
      } else if (tool === 'object') {
        ctx.strokeStyle = '#f4f1e8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pointer.sx, pointer.sy, 11, 0, Math.PI * 2);
        ctx.moveTo(pointer.sx - 6, pointer.sy - 6);
        ctx.lineTo(pointer.sx + 6, pointer.sy + 6);
        ctx.moveTo(pointer.sx + 6, pointer.sy - 6);
        ctx.lineTo(pointer.sx - 6, pointer.sy + 6);
        ctx.stroke();
      } else if (tool === 'chalk' || tool === 'pen' || tool === 'highlighter') {
        const radius = Math.max(2, (getStyle().size * camera.zoom) / 2);
        ctx.strokeStyle = getStyle().color;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pointer.sx, pointer.sy, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    for (const particle of particles) {
      ctx.fillStyle = `rgba(${particle.rgb},${particle.life})`;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function roundCursor(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function loop(now) {
    if (!running) return;
    frame = requestAnimationFrame(loop);
    if (particles.length) {
      for (const particle of particles) {
        particle.x += particle.vx / 60;
        particle.y += particle.vy / 60;
        particle.vy += 18 / 60;
        particle.life -= 0.018;
      }
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        if (particles[i].life <= 0) particles.splice(i, 1);
      }
      needsRedraw = true;
    }
    if (needsRedraw || draft || shape || eraser || remoteLive.size || remoteErase.size) {
      needsRedraw = renderBoard();
    }
    if (particles.length || cursor) renderFx();
    else if (fxCanvas.width) {
      const ctx = fxCanvas.getContext('2d');
      ctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    }
    void now;
  }

  function pressureOf(event) {
    if (event.pointerType === 'pen' && event.pressure > 0) return event.pressure;
    if (event.pointerType === 'touch') return clamp((event.width || 22) / 40, 0.35, 1);
    return 0.55;
  }

  function rememberPoint(points, world, pressure, time, lastTime) {
    const previous = points[points.length - 1];
    if (!previous) {
      points.push({ x: world.x, y: world.y, p: pressure, s: 0 });
      return time;
    }
    const dist = Math.hypot(world.x - previous.x, world.y - previous.y);
    if (dist < 0.7) return lastTime;
    const speed = (dist / Math.max(8, time - lastTime)) * 16;
    points.push({ x: world.x, y: world.y, p: pressure, s: Math.min(400, speed) });
    return time;
  }

  function beginDraw(event, world) {
    const style = getStyle();
    const tool = getTool();
    draft = {
      id: uid('stk_'),
      tool,
      color: style.color,
      size: style.size,
      opacity: style.opacity,
      points: [],
      t: Date.now(),
    };
    draft.lastTime = rememberPoint(draft.points, world, pressureOf(event), performance.now(), performance.now());
    draft.chunkAt = performance.now();
    draft.sent = 0;
    onLive?.({ phase: 'begin', stroke: { ...draft, points: draft.points.slice() } });
    needsRedraw = true;
  }

  function extendDraw(event) {
    const samples = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event];
    const fresh = [];
    for (const sample of samples) {
      const local = localPoint(sample);
      const world = screenToWorld(local.sx, local.sy);
      const before = draft.points.length;
      draft.lastTime = rememberPoint(draft.points, world, pressureOf(sample), performance.now(), draft.lastTime);
      if (draft.points.length > before) fresh.push(draft.points[draft.points.length - 1]);
    }
    if (fresh.length && performance.now() - draft.chunkAt > 28) {
      onLive?.({ phase: 'chunk', id: draft.id, points: fresh });
      draft.chunkAt = performance.now();
    }
    needsRedraw = true;
  }

  function endDraw() {
    if (!draft) return;
    const stroke = {
      id: draft.id,
      tool: draft.tool,
      color: draft.color,
      size: draft.size,
      opacity: draft.opacity,
      points: draft.points,
    };
    draft = null;
    if (stroke.points.length) onCommit?.({ type: 'stroke.add', stroke });
    onLive?.({ phase: 'end', id: stroke.id });
    needsRedraw = true;
  }

  function beginShape(world) {
    const style = getStyle();
    shape = {
      id: uid('stk_'),
      tool: getTool(),
      color: style.color,
      size: style.size,
      opacity: style.opacity,
      x1: world.x,
      y1: world.y,
      x2: world.x,
      y2: world.y,
    };
    needsRedraw = true;
  }

  function updateShape(world, shift) {
    if (!shape) return;
    let x2 = world.x;
    let y2 = world.y;
    const isLine = shape.tool === 'line' || shape.tool === 'arrow' || shape.tool === 'double_arrow';
    if (shift && isLine) {
      const angle = Math.atan2(y2 - shape.y1, x2 - shape.x1);
      const snap = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(x2 - shape.x1, y2 - shape.y1);
      x2 = shape.x1 + Math.cos(snap) * len;
      y2 = shape.y1 + Math.sin(snap) * len;
    } else if (shift) {
      const size = Math.max(Math.abs(x2 - shape.x1), Math.abs(y2 - shape.y1));
      x2 = shape.x1 + Math.sign(x2 - shape.x1 || 1) * size;
      y2 = shape.y1 + Math.sign(y2 - shape.y1 || 1) * size;
    }
    shape.x2 = x2;
    shape.y2 = y2;
    needsRedraw = true;
  }

  function endShape() {
    if (!shape) return;
    const stroke = { ...shape };
    shape = null;
    const moved = Math.hypot(stroke.x2 - stroke.x1, stroke.y2 - stroke.y1);
    if (moved > 2) onCommit?.({ type: 'stroke.add', stroke });
    needsRedraw = true;
  }

  function eraserRect(world) {
    const size = getStyle().size;
    return { x: world.x - size / 2, y: world.y - size * 0.31, w: size, h: size * 0.62 };
  }

  function beginErase(world, screen) {
    eraser = { id: uid('ers_'), rects: [eraserRect(world)] };
    spawnDust(screen.sx, screen.sy);
    needsRedraw = true;
  }

  function extendErase(world, screen) {
    if (!eraser) return;
    const rect = eraserRect(world);
    const last = eraser.rects[eraser.rects.length - 1];
    if (last && Math.hypot(rect.x - last.x, rect.y - last.y) < 4) return;
    eraser.rects.push(rect);
    if (eraser.rects.length % 3 === 0) onLive?.({ phase: 'eraser', id: eraser.id, rects: eraser.rects.slice(-6) });
    spawnDust(screen.sx, screen.sy);
    needsRedraw = true;
  }

  function endErase() {
    if (!eraser) return;
    const committed = { id: eraser.id, rects: eraser.rects };
    eraser = null;
    if (committed.rects.length) onCommit?.({ type: 'eraser.add', eraser: committed });
    needsRedraw = true;
  }

  function eraseObject(world) {
    const stroke = hitStroke(getDoc().strokes, world.x, world.y);
    if (!stroke || removedDuringGesture.has(stroke.id)) return;
    removedDuringGesture.add(stroke.id);
    onCommit?.({ type: 'stroke.remove', id: stroke.id });
  }

  function spawnDust(sx, sy) {
    const paper = String(getTheme()).startsWith('paper');
    const rgb = paper ? '70,64,54' : '244,241,232';
    for (let i = 0; i < 7; i += 1) {
      particles.push({
        x: sx + (Math.random() - 0.5) * 28,
        y: sy + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 70,
        vy: 20 + Math.random() * 80,
        life: 0.85,
        r: 1 + Math.random() * 2.1,
        rgb,
      });
    }
  }

  function zoomAt(sx, sy, nextZoom) {
    const zoom = clamp(nextZoom, 0.2, 4);
    const world = screenToWorld(sx, sy);
    camera.zoom = zoom;
    camera.x = sx - world.x * zoom;
    camera.y = sy - world.y * zoom;
    needsRedraw = true;
    onCamera?.(camera);
  }

  function updatePinch() {
    if (pointers.size < 2) return;
    const [a, b] = [...pointers.values()].slice(0, 2);
    const dist = Math.hypot(a.sx - b.sx, a.sy - b.sy) || 1;
    const mid = { sx: (a.sx + b.sx) / 2, sy: (a.sy + b.sy) / 2 };
    if (!pinch) {
      pinch = { dist, mid, zoom: camera.zoom, x: camera.x, y: camera.y };
      return;
    }
    const zoom = clamp(pinch.zoom * (dist / pinch.dist), 0.2, 4);
    const worldX = (pinch.mid.sx - pinch.x) / pinch.zoom;
    const worldY = (pinch.mid.sy - pinch.y) / pinch.zoom;
    camera.zoom = zoom;
    camera.x = mid.sx - worldX * zoom + (mid.sx - pinch.mid.sx);
    camera.y = mid.sy - worldY * zoom + (mid.sy - pinch.mid.sy);
    needsRedraw = true;
    onCamera?.(camera);
  }

  function cancelGesture() {
    draft = null;
    shape = null;
    eraser = null;
    needsRedraw = true;
  }

  function onPointerDown(event) {
    if (event.button === 1 || event.button === 2 || spaceDown) {
      pointers.set(event.pointerId, { sx: localPoint(event).sx, sy: localPoint(event).sy, pan: true, lx: event.clientX, ly: event.clientY });
      boardCanvas.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button !== 0) return;
    const local = localPoint(event);
    pointers.set(event.pointerId, { sx: local.sx, sy: local.sy, lx: event.clientX, ly: event.clientY });
    cursor = local;
    if (pointers.size >= 2) {
      cancelGesture();
      updatePinch();
      return;
    }
    const world = screenToWorld(local.sx, local.sy);
    const tool = getTool();
    const hadMindmap = onBoardDown?.(tool);
    if (!canEdit() || tool === 'pan') {
      pointers.get(event.pointerId).pan = true;
      boardCanvas.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === 'text') {
      onText?.(world, local);
      return;
    }
    if (tool === 'mindmap') {
      if (!hadMindmap) onMindmap?.(world);
      return;
    }
    boardCanvas.setPointerCapture(event.pointerId);
    if (tool === 'chalk' || tool === 'pen' || tool === 'highlighter') beginDraw(event, world);
    else if (SHAPE_TOOLS.has(tool)) beginShape(world);
    else if (tool === 'eraser') beginErase(world, local);
    else if (tool === 'object') {
      removedDuringGesture = new Set();
      eraseObject(world);
    }
  }

  function onPointerMove(event) {
    const local = localPoint(event);
    cursor = local;
    const tracked = pointers.get(event.pointerId);
    if (tracked) {
      tracked.sx = local.sx;
      tracked.sy = local.sy;
    }
    if (pointers.size >= 2 && !spaceDown) {
      updatePinch();
      return;
    }
    if (tracked?.pan) {
      camera.x += event.clientX - tracked.lx;
      camera.y += event.clientY - tracked.ly;
      tracked.lx = event.clientX;
      tracked.ly = event.clientY;
      needsRedraw = true;
      onCamera?.(camera);
      return;
    }
    if (draft && tracked) extendDraw(event);
    if (shape && tracked) updateShape(screenToWorld(local.sx, local.sy), event.shiftKey);
    if (eraser && tracked) extendErase(screenToWorld(local.sx, local.sy), local);
    if (getTool() === 'object' && tracked && canEdit()) eraseObject(screenToWorld(local.sx, local.sy));
    if (getTool() === 'eraser' || getTool() === 'object' || getTool() === 'chalk' || getTool() === 'pen' || getTool() === 'highlighter') {
      renderFx();
    }
  }

  function onPointerUp(event) {
    const tracked = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (tracked?.pan) return;
    if (draft) endDraw();
    if (shape) endShape();
    if (eraser) endErase();
    removedDuringGesture = new Set();
  }

  function onWheel(event) {
    if (isTyping?.(event.target)) return;
    event.preventDefault();
    const local = localPoint(event);
    if (event.ctrlKey || event.metaKey) {
      zoomAt(local.sx, local.sy, camera.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08));
      return;
    }
    const deltaX = event.shiftKey ? event.deltaY : event.deltaX;
    const deltaY = event.shiftKey ? 0 : event.deltaY;
    camera.x -= deltaX;
    camera.y -= deltaY;
    needsRedraw = true;
    onCamera?.(camera);
  }

  function onKeyDown(event) {
    if (event.code === 'Space' && !event.repeat && !isTyping?.(event.target)) {
      spaceDown = true;
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    if (event.code === 'Space') spaceDown = false;
  }

  boardCanvas.addEventListener('pointerdown', onPointerDown);
  boardCanvas.addEventListener('pointermove', onPointerMove);
  boardCanvas.addEventListener('pointerup', onPointerUp);
  boardCanvas.addEventListener('pointercancel', onPointerUp);
  boardCanvas.addEventListener('pointerleave', () => {
    cursor = null;
    renderFx();
  });
  boardCanvas.addEventListener('contextmenu', (event) => event.preventDefault());
  boardCanvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { needsRedraw = true; })
    : null;
  ro?.observe(boardCanvas);

  function exportPng() {
    const doc = getDoc();
    const pad = 72;
    const rect = boardCanvas.getBoundingClientRect();
    const viewport = {
      x: -camera.x / camera.zoom,
      y: -camera.y / camera.zoom,
      w: rect.width / camera.zoom,
      h: rect.height / camera.zoom,
    };
    const pieces = [
      ...doc.strokes.map(strokeBounds),
      ...doc.erasers.map(strokeBounds),
      ...doc.nodes.map((node) => ({ x: node.x, y: node.y, w: node.w, h: node.h })),
      ...doc.widgets.map((widget) => ({ x: widget.x, y: widget.y, w: widget.w, h: widget.h })),
    ];
    const bounds = unionBounds(pieces, viewport);
    const box = {
      x: bounds.x - pad,
      y: bounds.y - pad,
      w: bounds.w + pad * 2,
      h: bounds.h + pad * 2,
    };
    const scale = Math.min(1, 4096 / Math.max(box.w, box.h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(box.w * scale));
    canvas.height = Math.max(2, Math.ceil(box.h * scale));
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(-box.x, -box.y);
    const theme = getTheme();
    const style = THEME_BACKDROP[theme] || THEME_BACKDROP.chalk_green;
    ctx.fillStyle = style.base;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    drawThemePattern(ctx, { left: box.x, top: box.y, right: box.x + box.w, bottom: box.y + box.h }, scale, theme);
    const items = [
      ...doc.strokes.map((stroke) => ({ t: stroke.t || 0, stroke })),
      ...doc.erasers.map((item) => ({ t: item.t || 0, eraser: item })),
    ].sort((a, b) => a.t - b.t);
    for (const item of items) {
      if (item.stroke) drawStroke(ctx, item.stroke, tips);
      else drawEraser(ctx, { ...item.eraser, sponge: tips.sponge });
    }
    ctx.lineWidth = 3;
      ctx.strokeStyle = String(getTheme()).startsWith('paper') ? '#245c45' : 'rgba(244,241,232,0.85)';
    for (const node of doc.nodes) {
      if (!node.parentId) continue;
      const parent = doc.nodes.find((item) => item.id === node.parentId);
      if (!parent || parent.collapsed) continue;
      const { x1, y1, x2, y2 } = mindmapEndpoints(parent, node);
      const curve = mindmapCurve(x1, y1, x2, y2);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(curve.c1x, curve.c1y, curve.c2x, curve.c2y, x2, y2);
      ctx.stroke();
    }
    for (const node of doc.nodes) {
      ctx.fillStyle = node.color || '#f6e7a8';
      roundCursor(ctx, node.x, node.y, node.w, node.h, node.radius || 16);
      ctx.fill();
      ctx.fillStyle = '#1d2418';
      ctx.font = '600 18px Fraunces, Palatino, serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(node.text || '').slice(0, 80), node.x + 12, node.y + node.h / 2);
    }
    for (const widget of doc.widgets) {
      ctx.fillStyle = '#f7f3ea';
      ctx.strokeStyle = '#6b4630';
      ctx.lineWidth = 8;
      roundCursor(ctx, widget.x, widget.y, widget.w, widget.h, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2a1c12';
      ctx.font = '600 16px Outfit, sans-serif';
      ctx.fillText(widget.title || widget.type, widget.x + 16, widget.y + 28);
    }
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }

  frame = requestAnimationFrame(loop);

  return {
    resetInk,
    markRect,
    invalidateOp(op) {
      const doc = getDoc();
      if (!op) {
        resetInk();
        return;
      }
      if (op.type === 'stroke.add' || op.type === 'stroke.remove') {
        const stroke = op.stroke || doc.strokes.find((item) => item.id === op.id);
        markRect(stroke ? strokeBounds(stroke) : null);
        if (!stroke) resetInk();
      } else if (op.type === 'eraser.add' || op.type === 'eraser.remove') {
        const item = op.eraser || doc.erasers.find((entry) => entry.id === op.id);
        markRect(item ? strokeBounds(item) : null);
        if (!item) resetInk();
      } else resetInk();
      needsRedraw = true;
    },
    remoteBegin(stroke) {
      remoteLive.set(stroke.id, stroke);
      needsRedraw = true;
    },
    remoteChunk(id, points) {
      const stroke = remoteLive.get(id);
      if (!stroke) return;
      stroke.points.push(...points);
      needsRedraw = true;
    },
    remoteEnd(id) {
      remoteLive.delete(id);
      needsRedraw = true;
    },
    remoteErase(id, rects) {
      const current = remoteErase.get(id) || { id, rects: [] };
      current.rects.push(...rects);
      remoteErase.set(id, current);
      needsRedraw = true;
    },
    clearRemoteErase(id) {
      remoteErase.delete(id);
      needsRedraw = true;
    },
    screenToWorld,
    worldToScreen,
    getCamera() {
      return { ...camera };
    },
    setCamera(next) {
      camera = { ...camera, ...next };
      needsRedraw = true;
    },
    zoomTo(nextZoom) {
      const rect = boardCanvas.getBoundingClientRect();
      zoomAt(rect.width / 2, rect.height / 2, nextZoom);
    },
    exportPng,
    resize() {
      needsRedraw = true;
    },
    destroy() {
      running = false;
      cancelAnimationFrame(frame);
      boardCanvas.removeEventListener('pointerdown', onPointerDown);
      boardCanvas.removeEventListener('pointermove', onPointerMove);
      boardCanvas.removeEventListener('pointerup', onPointerUp);
      boardCanvas.removeEventListener('pointercancel', onPointerUp);
      boardCanvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      ro?.disconnect();
    },
  };
}

export function readTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'chalk_green' || saved === 'chalk_black' || saved === 'paper_grid' || saved === 'paper_dots') return saved;
  return 'chalk_green';
}

export function storeTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
}
