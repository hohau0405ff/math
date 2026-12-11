import {
  expandSubtree,
  hiddenDescendantCount,
  isNodeConcealed,
  layoutTree,
  mindmapCurve,
  mindmapEndpoints,
  nodeMap,
} from '../shared/mindmap.js';
import { uid } from '../shared/ops.js';

const COLORS = ['#f6e7a8', '#f7c1d9', '#9fd4ee', '#b7e4c7', '#ffd0a8', '#d7c4ec'];

function inkFor(hex) {
  const raw = String(hex || '#f6e7a8').replace('#', '');
  if (raw.length !== 6) return '#1c2418';
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 150 ? '#1c2418' : '#f6f3ea';
}

export function createMindmap({ layer, svg, getDoc, canEdit, getTool, onCommit, onLive }) {
  const elements = new Map();
  let selectedId = null;
  let drag = null;
  svg.setAttribute('viewBox', '-20000 -20000 40000 40000');

  function doc() {
    return getDoc();
  }

  function find(id) {
    return doc().nodes.find((node) => node.id === id) || null;
  }

  function commit(node) {
    onCommit?.({ type: 'node.upsert', node: { ...node } });
  }

  function renderEdges() {
    const map = nodeMap(doc().nodes);
    const parts = [];
    for (const node of doc().nodes) {
      if (!node.parentId || isNodeConcealed(node, map)) continue;
      const parent = map.get(node.parentId);
      if (!parent) continue;
      const { x1, y1, x2, y2 } = mindmapEndpoints(parent, node);
      const curve = mindmapCurve(x1, y1, x2, y2);
      parts.push(`<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${curve.c1x.toFixed(1)} ${curve.c1y.toFixed(1)}, ${curve.c2x.toFixed(1)} ${curve.c2y.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}"></path>`);
    }
    svg.innerHTML = parts.join('');
  }

  function makeBarButton(label, title, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.title = title;
    btn.addEventListener('pointerdown', (event) => event.stopPropagation());
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      onClick();
    });
    return btn;
  }

  function ensure(node) {
    let el = elements.get(node.id);
    if (el) return el;
    el = document.createElement('article');
    el.className = 'mnode';
    el.dataset.id = node.id;

    const text = document.createElement('div');
    text.className = 'mnode-text';

    const collapse = document.createElement('button');
    collapse.type = 'button';
    collapse.className = 'mnode-collapse';

    const bar = document.createElement('div');
    bar.className = 'mnode-bar';
    bar.addEventListener('pointerdown', (event) => event.stopPropagation());
    bar.append(
      makeBarButton('+ Con', 'Thêm nhánh con (Tab)', () => { selectedId = node.id; child(); }),
      makeBarButton('+ Ngang', 'Thêm nhánh cùng cấp (Enter)', () => { selectedId = node.id; sibling(); }),
      makeBarButton('Xếp gọn', 'Tự động căn đều cây sơ đồ', () => { selectedId = node.id; autoLayout(); }),
      makeBarButton('Sửa', 'Sửa chữ (Nhấp đúp / F2)', () => startEdit(node.id)),
      makeBarButton('Xóa', 'Xóa nhánh này (Delete)', () => { selectedId = node.id; remove(); }),
    );

    const swatches = document.createElement('div');
    swatches.className = 'mnode-colors';
    swatches.addEventListener('pointerdown', (event) => event.stopPropagation());
    for (const color of COLORS) {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'swatch';
      swatch.style.background = color;
      swatch.setAttribute('aria-label', 'Đổi màu nhánh');
      swatch.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        const current = find(node.id);
        if (!current || !canEdit()) return;
        commit({ ...current, color });
      });
      swatches.append(swatch);
    }

    const resizer = document.createElement('div');
    resizer.className = 'mnode-resize';
    resizer.title = 'Kéo đổi độ rộng nhánh';
    resizer.addEventListener('pointerdown', (event) => startResize(event, node.id));

    el.append(text, collapse, bar, swatches, resizer);
    collapse.addEventListener('pointerdown', (event) => event.stopPropagation());
    collapse.addEventListener('click', (event) => {
      event.stopPropagation();
      const current = find(node.id);
      if (!current || !canEdit()) return;
      commit({ ...current, collapsed: !current.collapsed });
    });
    text.addEventListener('dblclick', (event) => {
      event.stopPropagation();
      startEdit(node.id);
    });
    text.addEventListener('keydown', (event) => {
      if (!text.isContentEditable) return;
      event.stopPropagation();
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        finishEdit(node.id, true);
        sibling();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        finishEdit(node.id, true);
        child();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finishEdit(node.id, true);
      }
    });
    text.addEventListener('blur', () => {
      if (text.isContentEditable) finishEdit(node.id, true);
    });
    el.addEventListener('pointerdown', (event) => onPointerDown(event, node.id));
    el.addEventListener('pointermove', (event) => onPointerMove(event, node.id));
    el.addEventListener('pointerup', (event) => onPointerUp(event, node.id));
    el.addEventListener('pointercancel', (event) => onPointerUp(event, node.id));
    layer.append(el);
    elements.set(node.id, el);
    return el;
  }

  function paint(node) {
    const el = ensure(node);
    const map = nodeMap(doc().nodes);
    const hidden = isNodeConcealed(node, map);
    const editable = canEdit();
    el.hidden = hidden;
    el.classList.toggle('selected', node.id === selectedId);
    el.classList.toggle('is-root', !node.parentId);
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    el.style.width = `${node.w}px`;
    el.style.minHeight = `${node.h}px`;
    el.style.background = node.color;
    el.style.color = inkFor(node.color);
    el.style.borderRadius = `${node.radius || 16}px`;
    const text = el.querySelector('.mnode-text');
    if (!text.isContentEditable && text.textContent !== node.text) text.textContent = node.text;
    const count = hiddenDescendantCount(node.id, doc().nodes);
    const collapse = el.querySelector('.mnode-collapse');
    collapse.hidden = count === 0;
    collapse.textContent = node.collapsed ? `+${count}` : '−';
    collapse.setAttribute('aria-label', node.collapsed ? 'Mở nhánh' : 'Thu nhánh');
    el.querySelector('.mnode-bar').hidden = !editable;
    el.querySelector('.mnode-colors').hidden = !editable;
    el.querySelector('.mnode-resize').hidden = !editable;
  }

  function render() {
    const alive = new Set(doc().nodes.map((node) => node.id));
    for (const [id, el] of elements) {
      if (!alive.has(id)) {
        el.remove();
        elements.delete(id);
        if (selectedId === id) selectedId = null;
      }
    }
    for (const node of doc().nodes) paint(node);
    renderEdges();
  }

  function startEdit(id) {
    if (!canEdit()) return;
    const el = elements.get(id);
    const node = find(id);
    if (!el || !node) return;
    selectedId = id;
    const text = el.querySelector('.mnode-text');
    text.contentEditable = 'true';
    text.focus();
    const range = document.createRange();
    range.selectNodeContents(text);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    render();
  }

  function finishEdit(id, keepSelection) {
    const el = elements.get(id);
    const node = find(id);
    if (!el || !node) return;
    const text = el.querySelector('.mnode-text');
    const value = text.textContent.replace(/\s+/g, ' ').trim().slice(0, 500) || 'Ý mới';
    text.contentEditable = 'false';
    const height = clamp(el.offsetHeight, 52, 240);
    if (value !== node.text || Math.abs(height - node.h) > 2) {
      commit({ ...node, text: value, h: height });
    } else {
      renderEdges();
    }
    if (!keepSelection) selectedId = null;
  }

  function startResize(event, id) {
    if (event.button !== 0 || !canEdit()) return;
    const node = find(id);
    if (!node) return;
    event.preventDefault();
    event.stopPropagation();
    selectedId = id;
    drag = {
      kind: 'resize',
      id,
      pointer: event.pointerId,
      target: event.currentTarget,
      w: node.w,
      h: node.h,
      nw: node.w,
      nh: node.h,
      cx: event.clientX,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    const onMove = (e) => onResizeMove(e, id);
    const onStop = (e) => {
      event.currentTarget.removeEventListener('pointermove', onMove);
      event.currentTarget.removeEventListener('pointerup', onStop);
      event.currentTarget.removeEventListener('pointercancel', onStop);
      if (!drag || drag.id !== id || drag.pointer !== e.pointerId) return;
      const current = find(id);
      const next = current && drag.moved ? { ...current, w: drag.nw, h: drag.nh } : null;
      if (current) {
        current.w = drag.w;
        current.h = drag.h;
      }
      drag = null;
      if (next) commit(next);
    };
    event.currentTarget.addEventListener('pointermove', onMove);
    event.currentTarget.addEventListener('pointerup', onStop);
    event.currentTarget.addEventListener('pointercancel', onStop);
  }

  function onResizeMove(event, id) {
    if (!drag || drag.kind !== 'resize' || drag.id !== id || drag.pointer !== event.pointerId) return;
    const node = find(id);
    const el = elements.get(id);
    if (!node || !el) return;
    const nw = clamp(Math.round(drag.w + (event.clientX - drag.cx) / currentZoom()), 120, 480);
    if (Math.abs(nw - drag.w) > 2) drag.moved = true;
    node.w = nw;
    paint(node);
    const nh = clamp(el.offsetHeight, 52, 240);
    node.h = nh;
    drag.nw = nw;
    drag.nh = nh;
    renderEdges();
    onLive?.({ id: node.id, x: node.x, y: node.y, w: nw, h: nh });
  }

  function onPointerDown(event, id) {
    if (event.button !== 0) return;
    const node = find(id);
    if (!node) return;
    if (getTool() === 'object' && canEdit()) {
      event.stopPropagation();
      event.preventDefault();
      onCommit?.({ type: 'node.delete', ids: [id] });
      return;
    }
    selectedId = id;
    render();
    if (!canEdit() || event.target.closest('.mnode-collapse, .mnode-colors, .mnode-bar, .mnode-resize')) return;
    if (event.target.closest('.mnode-text')?.isContentEditable) return;
    drag = {
      kind: 'move',
      id,
      pointer: event.pointerId,
      x: node.x,
      y: node.y,
      nx: node.x,
      ny: node.y,
      cx: event.clientX,
      cy: event.clientY,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event, id) {
    if (!drag || drag.kind !== 'move' || drag.id !== id || drag.pointer !== event.pointerId) return;
    const zoom = currentZoom();
    const x = drag.x + (event.clientX - drag.cx) / zoom;
    const y = drag.y + (event.clientY - drag.cy) / zoom;
    if (Math.hypot(x - drag.x, y - drag.y) > 2) drag.moved = true;
    const node = find(id);
    if (!node) return;
    drag.nx = x;
    drag.ny = y;
    node.x = x;
    node.y = y;
    paint(node);
    renderEdges();
    onLive?.({ id: node.id, x, y, w: node.w, h: node.h });
  }

  function onPointerUp(event, id) {
    if (!drag || drag.kind !== 'move' || drag.id !== id) return;
    const node = find(id);
    const moved = drag.moved;
    const next = node && moved ? { ...node, x: drag.nx, y: drag.ny } : null;
    if (node) {
      node.x = drag.x;
      node.y = drag.y;
    }
    drag = null;
    if (next) commit(next);
  }

  function currentZoom() {
    const transform = layer.parentElement?.style.transform || '';
    const match = /scale\(([\d.]+)\)/.exec(transform);
    return match ? Number(match[1]) || 1 : 1;
  }

  function subtreeBottom(rootId) {
    const nodes = doc().nodes;
    const map = nodeMap(nodes);
    const ids = expandSubtree(nodes, [rootId]);
    let bottom = -Infinity;
    for (const id of ids) {
      const node = map.get(id);
      if (node && !isNodeConcealed(node, map)) bottom = Math.max(bottom, node.y + node.h);
    }
    const self = map.get(rootId);
    return Number.isFinite(bottom) ? bottom : (self ? self.y + self.h : 0);
  }

  function placeChild(parent) {
    const kids = doc().nodes.filter((node) => node.parentId === parent.id);
    if (!kids.length) return { x: parent.x + parent.w + 72, y: parent.y };
    const x = kids[0].x;
    const bottom = Math.max(...kids.map((kid) => subtreeBottom(kid.id)));
    return { x, y: bottom + 18 };
  }

  function addNode(partial) {
    const node = {
      id: uid('nod_'),
      parentId: partial.parentId || null,
      x: partial.x,
      y: partial.y,
      w: 188,
      h: 58,
      text: partial.text || 'Nhánh mới',
      color: partial.color || COLORS[depth(partial.parentId) % COLORS.length],
      collapsed: false,
      radius: 16,
    };
    onCommit?.({ type: 'node.upsert', node });
    selectedId = node.id;
    render();
    requestAnimationFrame(() => startEdit(node.id));
    return node;
  }

  function depth(parentId) {
    let count = 0;
    let id = parentId;
    const guard = new Set();
    while (id && !guard.has(id)) {
      guard.add(id);
      count += 1;
      id = find(id)?.parentId;
    }
    return count;
  }

  function child() {
    if (!canEdit()) return;
    const parent = find(selectedId);
    if (!parent) return;
    if (parent.collapsed) commit({ ...parent, collapsed: false });
    const spot = placeChild(parent);
    addNode({ parentId: parent.id, ...spot, text: 'Nhánh mới' });
  }

  function sibling() {
    if (!canEdit()) return;
    const node = find(selectedId);
    if (!node) return;
    if (node.parentId) {
      const parent = find(node.parentId);
      if (parent) {
        if (parent.collapsed) commit({ ...parent, collapsed: false });
        const spot = placeChild(parent);
        addNode({ parentId: parent.id, ...spot, text: 'Nhánh mới', color: node.color });
        return;
      }
    }
    addNode({
      parentId: null,
      x: node.x,
      y: subtreeBottom(node.id) + 32,
      text: 'Ý chính mới',
      color: node.color,
    });
  }

  function autoLayout() {
    if (!canEdit() || !selectedId) return;
    const updates = layoutTree(doc().nodes, selectedId);
    for (const pos of updates) {
      const node = find(pos.id);
      if (node && (Math.abs(node.x - pos.x) > 1 || Math.abs(node.y - pos.y) > 1)) {
        commit({ ...node, x: pos.x, y: pos.y });
      }
    }
  }

  function remove() {
    if (!canEdit() || !selectedId) return;
    onCommit?.({ type: 'node.delete', ids: [selectedId] });
    selectedId = null;
    render();
  }

  function createAt(world, color) {
    if (!canEdit()) return;
    addNode({ parentId: null, x: world.x - 94, y: world.y - 29, text: 'Ý chính', color: color || COLORS[0] });
  }

  function clearSelection() {
    if (selectedId) {
      const el = elements.get(selectedId);
      const text = el?.querySelector('.mnode-text');
      if (text?.isContentEditable) finishEdit(selectedId, false);
      selectedId = null;
      render();
    }
  }

  function isEditing() {
    if (!selectedId) return false;
    return Boolean(elements.get(selectedId)?.querySelector('.mnode-text')?.isContentEditable);
  }

  function applyLive(box) {
    if (drag?.id === box.id) return;
    const node = find(box.id);
    if (!node) return;
    node.x = box.x;
    node.y = box.y;
    node.w = box.w;
    node.h = box.h;
    paint(node);
    renderEdges();
  }

  return {
    render,
    child,
    sibling,
    autoLayout,
    remove,
    createAt,
    clearSelection,
    applyLive,
    selected() { return selectedId; },
    isEditing,
    edit() { startEdit(selectedId); },
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
