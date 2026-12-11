import { chalkAlpha, chalkGrainCount, chalkScatter, hashUnit } from '../shared/chalkMath.js';
import { drawLatex, layoutLatex } from '../shared/latex.js';

function roundPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function createTipCache() {
  const base = document.createElement('canvas');
  base.width = 64;
  base.height = 64;
  const bctx = base.getContext('2d');
  const image = bctx.createImageData(64, 64);
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const dx = (x - 31.5) / 31.5;
      const dy = (y - 31.5) / 31.5;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) continue;
      const noise = hashUnit('tip', x, y);
      const falloff = (1 - dist) ** 0.55;
      if (noise > 0.26 + falloff * 0.66) continue;
      const alpha = Math.floor(255 * falloff * (0.32 + noise * 0.68));
      const index = (y * 64 + x) * 4;
      image.data[index] = 255;
      image.data[index + 1] = 255;
      image.data[index + 2] = 255;
      image.data[index + 3] = alpha;
    }
  }
  bctx.putImageData(image, 0, 0);
  const tinted = new Map();
  const sponge = document.createElement('canvas');
  sponge.width = 128;
  sponge.height = 80;
  const sctx = sponge.getContext('2d');
  const gradient = sctx.createRadialGradient(64, 40, 8, 64, 40, 62);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.7, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  sctx.fillStyle = gradient;
  roundPath(sctx, 6, 6, 116, 68, 20);
  sctx.fill();
  return {
    tip(color) {
      const key = color || '#f4f1e8';
      if (tinted.has(key)) return tinted.get(key);
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(base, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = key;
      ctx.fillRect(0, 0, 64, 64);
      tinted.set(key, canvas);
      return canvas;
    },
    sponge,
  };
}

function insideClip(clip, x, y, pad) {
  if (!clip) return true;
  return x >= clip.x - pad && y >= clip.y - pad && x <= clip.x + clip.w + pad && y <= clip.y + clip.h + pad;
}

function drawChalk(ctx, stroke, tips, clip) {
  const points = stroke.points || [];
  if (!points.length) return;
  const tip = tips.tip(stroke.color);
  ctx.save();
  const paint = (x, y, speed, pressure, i, s) => {
    const grains = chalkGrainCount(speed);
    const scatter = chalkScatter(speed, stroke.size);
    const alpha = chalkAlpha(speed, stroke.opacity);
    const pad = scatter + stroke.size;
    if (!insideClip(clip, x, y, pad)) return;
    for (let grain = 0; grain < grains; grain += 1) {
      const jx = (hashUnit(stroke.id, i, s, grain, 'x') - 0.5) * scatter * 2;
      const jy = (hashUnit(stroke.id, i, s, grain, 'y') - 0.5) * scatter * 2;
      const radius = stroke.size * (0.26 + hashUnit(stroke.id, i, s, grain, 'r') * 0.58) * (0.72 + pressure * 0.55);
      ctx.globalAlpha = Math.min(1, alpha * (0.42 + hashUnit(stroke.id, i, s, grain, 'a') * 0.58));
      ctx.drawImage(tip, x + jx - radius, y + jy - radius, radius * 2, radius * 2);
    }
  };
  if (points.length === 1) paint(points[0].x, points[0].y, 0, points[0].p || 0.55, 0, 0);
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / Math.max(1, stroke.size * 0.34)));
    for (let step = 0; step < steps; step += 1) {
      const u = steps === 1 ? 1 : step / (steps - 1);
      paint(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, b.s || 0, b.p || 0.55, i, step);
    }
  }
  ctx.restore();
}

function drawSmooth(ctx, stroke, highlighter) {
  const points = stroke.points || [];
  if (!points.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.globalAlpha = highlighter ? Math.min(0.42, stroke.opacity) : stroke.opacity;
  ctx.lineWidth = highlighter ? Math.max(8, stroke.size * 2.5) : stroke.size;
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i += 1) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function regularPolygon(cx, cy, rx, ry, sides, startAngle = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i <= sides; i += 1) {
    const a = startAngle + (i % sides) * ((Math.PI * 2) / sides);
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function starPolygon(cx, cy, rx, ry) {
  const pts = [];
  for (let i = 0; i <= 10; i += 1) {
    const a = -Math.PI / 2 + (i % 10) * (Math.PI / 5);
    const k = i % 2 === 0 ? 1 : 0.42;
    pts.push({ x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k });
  }
  return pts;
}

function shapePolylines(stroke) {
  const { x1, y1, x2, y2, tool } = stroke;
  if (tool === 'line' || tool === 'arrow' || tool === 'double_arrow') {
    return { solid: [[{ x: x1, y: y1 }, { x: x2, y: y2 }]], dashed: [] };
  }
  const l = Math.min(x1, x2);
  const r = Math.max(x1, x2);
  const t = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  const w = r - l;
  const h = b - t;
  const cx = (l + r) / 2;
  const cy = (t + b) / 2;

  if (tool === 'axes') {
    return {
      solid: [
        [{ x: l, y: cy }, { x: r, y: cy }],
        [{ x: cx, y: b }, { x: cx, y: t }],
      ],
      dashed: [],
    };
  }
  if (tool === 'rect' || tool === 'round_rect') {
    return { solid: [[{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }, { x: l, y: t }]], dashed: [] };
  }
  if (tool === 'triangle') {
    return { solid: [[{ x: cx, y: t }, { x: r, y: b }, { x: l, y: b }, { x: cx, y: t }]], dashed: [] };
  }
  if (tool === 'right_triangle') {
    return { solid: [[{ x: l, y: t }, { x: l, y: b }, { x: r, y: b }, { x: l, y: t }]], dashed: [] };
  }
  if (tool === 'diamond') {
    return { solid: [[{ x: cx, y: t }, { x: r, y: cy }, { x: cx, y: b }, { x: l, y: cy }, { x: cx, y: t }]], dashed: [] };
  }
  if (tool === 'parallelogram') {
    const off = w * 0.22;
    return { solid: [[{ x: l + off, y: t }, { x: r, y: t }, { x: r - off, y: b }, { x: l, y: b }, { x: l + off, y: t }]], dashed: [] };
  }
  if (tool === 'trapezoid') {
    const off = w * 0.2;
    return { solid: [[{ x: l + off, y: t }, { x: r - off, y: t }, { x: r, y: b }, { x: l, y: b }, { x: l + off, y: t }]], dashed: [] };
  }
  if (tool === 'pentagon') return { solid: [regularPolygon(cx, cy, w / 2, h / 2, 5)], dashed: [] };
  if (tool === 'hexagon') return { solid: [regularPolygon(cx, cy, w / 2, h / 2, 6)], dashed: [] };
  if (tool === 'star') return { solid: [starPolygon(cx, cy, w / 2, h / 2)], dashed: [] };
  if (tool === 'cube') {
    const dx = w * 0.26;
    const dy = h * 0.24;
    return {
      solid: [
        [{ x: l, y: t + dy }, { x: r - dx, y: t + dy }, { x: r - dx, y: b }, { x: l, y: b }, { x: l, y: t + dy }],
        [{ x: l, y: t + dy }, { x: l + dx, y: t }, { x: r, y: t }, { x: r, y: b - dy }, { x: r - dx, y: b }],
        [{ x: r - dx, y: t + dy }, { x: r, y: t }],
      ],
      dashed: [
        [{ x: l + dx, y: t }, { x: l + dx, y: b - dy }, { x: r, y: b - dy }],
        [{ x: l, y: b }, { x: l + dx, y: b - dy }],
      ],
    };
  }
  return null;
}

function drawArrowHead(ctx, x1, y1, x2, y2, size) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(12, size * 4);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - len * Math.cos(angle - 0.42), y2 - len * Math.sin(angle - 0.42));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - len * Math.cos(angle + 0.42), y2 - len * Math.sin(angle + 0.42));
  ctx.stroke();
}

function strokePolylines(ctx, lines) {
  for (const pts of lines) {
    if (pts.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
}

function drawShape(ctx, stroke) {
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.globalAlpha = stroke.opacity;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const { x1, y1, x2, y2, tool } = stroke;
  const l = Math.min(x1, x2);
  const r = Math.max(x1, x2);
  const t = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  const w = r - l;
  const h = b - t;

  if (tool === 'ellipse') {
    const rx = w / 2;
    const ry = h / 2;
    if (rx > 0.5 && ry > 0.5) {
      ctx.beginPath();
      ctx.ellipse((l + r) / 2, (t + b) / 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  if (tool === 'round_rect') {
    roundPath(ctx, l, t, w, h, Math.min(w, h) * 0.18);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (tool === 'cylinder') {
    const rx = w / 2;
    const ry = Math.min(h * 0.16, rx * 0.45);
    if (rx > 1 && h > ry * 2 + 2) {
      const cx = (l + r) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, t + ry, rx, ry, 0, 0, Math.PI * 2);
      ctx.moveTo(l, t + ry);
      ctx.lineTo(l, b - ry);
      ctx.moveTo(r, t + ry);
      ctx.lineTo(r, b - ry);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, b - ry, rx, ry, 0, 0, Math.PI);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([stroke.size * 2, stroke.size * 2]);
      ctx.globalAlpha = stroke.opacity * 0.6;
      ctx.beginPath();
      ctx.ellipse(cx, b - ry, rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  const geo = shapePolylines(stroke);
  if (geo) {
    strokePolylines(ctx, geo.solid);
    if (geo.dashed.length) {
      ctx.save();
      ctx.setLineDash([stroke.size * 2, stroke.size * 2]);
      ctx.globalAlpha = stroke.opacity * 0.55;
      strokePolylines(ctx, geo.dashed);
      ctx.restore();
    }
    if (tool === 'arrow' || tool === 'double_arrow') drawArrowHead(ctx, x1, y1, x2, y2, stroke.size);
    if (tool === 'double_arrow') drawArrowHead(ctx, x2, y2, x1, y1, stroke.size);
    if (tool === 'axes') {
      const cx = (l + r) / 2;
      const cy = (t + b) / 2;
      drawArrowHead(ctx, l, cy, r, cy, stroke.size);
      drawArrowHead(ctx, cx, b, cx, t, stroke.size);
    }
  }
  ctx.restore();
}

export function measureTextBox(ctx, stroke) {
  if (stroke.latex) {
    const layout = layoutLatex(stroke.text, stroke.size, (text, size) => {
      ctx.font = `600 ${size}px Fraunces, Palatino, "Palatino Linotype", serif`;
      return ctx.measureText(text).width;
    });
    return { w: layout.w, h: layout.h, layout };
  }
  ctx.font = `600 ${stroke.size}px Fraunces, Palatino, "Palatino Linotype", serif`;
  const lines = String(stroke.text || '').split('\n');
  let width = 0;
  for (const line of lines) width = Math.max(width, ctx.measureText(line).width);
  return { w: width, h: Math.max(stroke.size, lines.length * stroke.size * 1.28), layout: null, lines };
}

function drawText(ctx, stroke) {
  ctx.save();
  ctx.globalAlpha = stroke.opacity ?? 1;
  ctx.fillStyle = stroke.color;
  const box = measureTextBox(ctx, stroke);
  if (stroke.latex && box.layout) drawLatex(ctx, box.layout, stroke.x, stroke.y, stroke.color);
  else {
    ctx.font = `600 ${stroke.size}px Fraunces, Palatino, "Palatino Linotype", serif`;
    ctx.textBaseline = 'top';
    const lines = box.lines || String(stroke.text || '').split('\n');
    const lineHeight = stroke.size * 1.28;
    lines.forEach((line, index) => ctx.fillText(line, stroke.x, stroke.y + index * lineHeight));
  }
  ctx.restore();
  return box;
}

export function drawStroke(ctx, stroke, tips, clip) {
  if (!stroke) return null;
  if (clip && !rectsIntersect(strokeBounds(stroke), clip)) return null;
  if (stroke.tool === 'chalk') {
    drawChalk(ctx, stroke, tips, clip);
    return null;
  }
  if (stroke.tool === 'pen') return drawSmooth(ctx, stroke, false);
  if (stroke.tool === 'highlighter') return drawSmooth(ctx, stroke, true);
  if (stroke.tool === 'text') return drawText(ctx, stroke);
  return drawShape(ctx, stroke);
}

export function drawEraser(ctx, eraser) {
  if (!eraser?.rects?.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const stamp = eraser.sponge;
  for (const rect of eraser.rects) {
    if (stamp) ctx.drawImage(stamp, rect.x, rect.y, rect.w, rect.h);
    else {
      ctx.fillStyle = '#fff';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
  }
  ctx.restore();
}

export function strokeBounds(stroke) {
  if (!stroke) return { x: 0, y: 0, w: 0, h: 0 };
  if (stroke.points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of stroke.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
    const pad = stroke.size * (stroke.tool === 'pen' ? 2 : 3.2) + 12;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  if (stroke.tool === 'text') {
    const width = stroke.w || Math.max(24, stroke.size * String(stroke.text || '').length * 0.55);
    const height = stroke.h || stroke.size * 1.4 * (String(stroke.text || '').split('\n').length);
    return { x: stroke.x - 6, y: stroke.y - 6, w: width + 12, h: height + 12 };
  }
  if (stroke.rects) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const rect of stroke.rects) {
      minX = Math.min(minX, rect.x);
      minY = Math.min(minY, rect.y);
      maxX = Math.max(maxX, rect.x + rect.w);
      maxY = Math.max(maxY, rect.y + rect.h);
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  const pad = (stroke.size || 4) * 6 + 8;
  const x = Math.min(stroke.x1, stroke.x2) - pad;
  const y = Math.min(stroke.y1, stroke.y2) - pad;
  return {
    x,
    y,
    w: Math.abs(stroke.x2 - stroke.x1) + pad * 2,
    h: Math.abs(stroke.y2 - stroke.y1) + pad * 2,
  };
}

export function rectsIntersect(a, b) {
  if (!a || !b) return true;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  if (len === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / len;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitStroke(strokes, x, y) {
  for (let index = strokes.length - 1; index >= 0; index -= 1) {
    const stroke = strokes[index];
    const bounds = strokeBounds(stroke);
    if (x < bounds.x || y < bounds.y || x > bounds.x + bounds.w || y > bounds.y + bounds.h) continue;
    if (stroke.tool === 'text') return stroke;
    if (stroke.tool === 'ellipse') {
      const cx = (stroke.x1 + stroke.x2) / 2;
      const cy = (stroke.y1 + stroke.y2) / 2;
      const rx = Math.max(1, Math.abs(stroke.x2 - stroke.x1) / 2);
      const ry = Math.max(1, Math.abs(stroke.y2 - stroke.y1) / 2);
      const tol = stroke.size + 8;
      const outer = ((x - cx) / (rx + tol)) ** 2 + ((y - cy) / (ry + tol)) ** 2;
      const innerRx = Math.max(1, rx - tol);
      const innerRy = Math.max(1, ry - tol);
      const inner = ((x - cx) / innerRx) ** 2 + ((y - cy) / innerRy) ** 2;
      if (outer <= 1 && (inner >= 1 || rx < 24 || ry < 24)) return stroke;
      continue;
    }
    if (stroke.tool === 'cylinder') {
      const l = Math.min(stroke.x1, stroke.x2);
      const r = Math.max(stroke.x1, stroke.x2);
      const t = Math.min(stroke.y1, stroke.y2);
      const b = Math.max(stroke.y1, stroke.y2);
      const tol = stroke.size + 8;
      if (x >= l - tol && x <= r + tol && y >= t - tol && y <= b + tol) return stroke;
      continue;
    }
    const geo = shapePolylines(stroke);
    if (geo) {
      const reach = stroke.size + 8;
      const hit = [...geo.solid, ...geo.dashed].some((pts) => {
        for (let p = 1; p < pts.length; p += 1) {
          if (distToSegment(x, y, pts[p - 1].x, pts[p - 1].y, pts[p].x, pts[p].y) <= reach) return true;
        }
        return false;
      });
      if (hit) return stroke;
      continue;
    }
    const points = stroke.points || [];
    const reach = stroke.size + (stroke.tool === 'highlighter' ? 14 : 10);
    for (let p = 1; p < points.length; p += 1) {
      if (distToSegment(x, y, points[p - 1].x, points[p - 1].y, points[p].x, points[p].y) <= reach) return stroke;
    }
    if (points.length === 1 && Math.hypot(points[0].x - x, points[0].y - y) <= reach) return stroke;
  }
  return null;
}

export function unionBounds(rects, fallback) {
  const list = rects.filter((rect) => rect && rect.w > 0 && rect.h > 0);
  if (!list.length) return fallback;
  const x = Math.min(...list.map((rect) => rect.x));
  const y = Math.min(...list.map((rect) => rect.y));
  const right = Math.max(...list.map((rect) => rect.x + rect.w));
  const bottom = Math.max(...list.map((rect) => rect.y + rect.h));
  return { x, y, w: right - x, h: bottom - y };
}
