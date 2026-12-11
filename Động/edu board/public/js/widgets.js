import { uid } from '../shared/ops.js';

const MODES = new Map();
const HANDLES = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'];
const MIN_W = 160;
const MAX_W = 2400;
const MIN_H = 110;
const MAX_H = 1800;
const DEFAULT_GEOCHALK_CROP_Y = 40;

export function createWidgets({ layer, backdrop, getCamera, getDoc, canEdit, getTool, onCommit, onLive }) {
  const elements = new Map();
  const cropTimers = new Map();
  let drag = null;
  let editingId = null;

  function find(id) {
    return getDoc().widgets.find((widget) => widget.id === id) || null;
  }

  function commit(widget) {
    onCommit?.({ type: 'widget.upsert', widget: { ...widget } });
  }

  function zoom() {
    if (getCamera) return getCamera().zoom || 1;
    const transform = layer.parentElement?.style.transform || '';
    const match = /scale\(([\d.]+)\)/.exec(transform);
    return match ? Number(match[1]) || 1 : 1;
  }

  function layoutGeoChalk(widget, el) {
    if (widget.type !== 'geochalk') return;
    const media = el.querySelector('.widget-media');
    if (!media) return;
    if (editingId === widget.id) {
      media.style.width = '100%';
      media.style.height = '100%';
      media.style.left = '0px';
      media.style.top = '0px';
      media.style.transform = '';
      return;
    }
    const offset = Math.max(0, Math.min(400, Number(widget.cropY ?? DEFAULT_GEOCHALK_CROP_Y)));
    const bodyW = Math.max(160, widget.w);
    const bodyH = Math.max(74, widget.h - 36);
    const previewW = Math.min(bodyW, 560);
    const scale = bodyW / previewW;
    const previewH = Math.max(Math.round(previewW * 1.56), Math.round((offset + bodyH / scale) / 0.48) + 48);
    media.style.width = `${previewW}px`;
    media.style.height = `${previewH}px`;
    media.style.left = '0px';
    media.style.top = `${-(44 + offset) * scale}px`;
    media.style.transform = scale === 1 ? '' : `scale(${scale})`;
  }

  function nudgeCrop(id, delta) {
    const widget = find(id);
    const el = elements.get(id);
    if (!widget || !el || widget.locked || !canEdit()) return;
    const nextCrop = Math.max(0, Math.min(400, Math.round((widget.cropY ?? DEFAULT_GEOCHALK_CROP_Y) + delta)));
    if (nextCrop === (widget.cropY ?? DEFAULT_GEOCHALK_CROP_Y)) return;
    widget.cropY = nextCrop;
    layoutGeoChalk(widget, el);
    clearTimeout(cropTimers.get(id));
    cropTimers.set(id, setTimeout(() => {
      cropTimers.delete(id);
      const current = find(id);
      if (current) commit({ ...current });
    }, 240));
  }

  function syncEditorBounds() {
    const worldEl = layer.parentElement;
    const stageEl = worldEl?.parentElement;
    if (backdrop) backdrop.hidden = !editingId;
    worldEl?.classList.toggle('has-editing', Boolean(editingId));
    if (!editingId || !stageEl) return;
    const el = elements.get(editingId);
    const widget = find(editingId);
    if (!el || !widget) {
      editingId = null;
      if (backdrop) backdrop.hidden = true;
      worldEl?.classList.remove('has-editing');
      return;
    }
    const cam = getCamera ? getCamera() : { x: 0, y: 0, zoom: zoom() };
    const z = cam.zoom || 1;
    const rect = stageEl.getBoundingClientRect();
    const pad = Math.min(26, Math.round(Math.min(rect.width, rect.height) * 0.04));
    const boxW = Math.max(320, rect.width - pad * 2);
    const boxH = Math.max(240, rect.height - pad * 2);
    el.style.left = `${(pad - cam.x) / z}px`;
    el.style.top = `${(pad - cam.y) / z}px`;
    el.style.width = `${boxW}px`;
    el.style.height = `${boxH}px`;
    el.style.transform = z === 1 ? '' : `scale(${1 / z})`;
    layoutGeoChalk(widget, el);
  }

  function setEditing(id, open) {
    const next = open ? id : null;
    if (editingId === next) return;
    const prev = editingId;
    editingId = next;
    if (prev) {
      const prevWidget = find(prev);
      if (prevWidget) paint(prevWidget);
    }
    if (next) {
      const nextWidget = find(next);
      if (nextWidget) paint(nextWidget);
    }
    syncEditorBounds();
  }

  backdrop?.addEventListener('click', () => setEditing(null, false));

  function shell(widget) {
    const el = document.createElement('article');
    el.className = 'widget';
    el.dataset.id = widget.id;
    const head = document.createElement('header');
    const title = document.createElement('strong');
    title.className = 'widget-title';
    const actions = document.createElement('div');
    actions.className = 'widget-actions';
    const up = document.createElement('button');
    up.type = 'button';
    up.dataset.act = 'shift-up';
    up.textContent = '▲';
    up.title = 'Đẩy hình lên';
    up.setAttribute('aria-label', 'Đẩy hình lên');
    const down = document.createElement('button');
    down.type = 'button';
    down.dataset.act = 'shift-down';
    down.textContent = '▼';
    down.title = 'Đẩy hình xuống';
    down.setAttribute('aria-label', 'Đẩy hình xuống');
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.dataset.act = 'edit';
    const mode = document.createElement('button');
    mode.type = 'button';
    mode.dataset.act = 'mode';
    const lock = document.createElement('button');
    lock.type = 'button';
    lock.dataset.act = 'lock';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.act = 'delete';
    remove.textContent = 'Xóa';
    actions.append(up, down, edit, mode, lock, remove);
    head.append(title, actions);
    const body = document.createElement('div');
    body.className = 'widget-body';
    body.addEventListener('scroll', () => {
      body.scrollLeft = 0;
      body.scrollTop = 0;
    });
    const shield = document.createElement('div');
    shield.className = 'widget-shield';
    body.append(shield);
    const sizeTag = document.createElement('span');
    sizeTag.className = 'widget-size';
    sizeTag.hidden = true;
    el.append(head, body, sizeTag);
    for (const dir of HANDLES) {
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = `handle handle-${dir}`;
      handle.dataset.dir = dir;
      handle.setAttribute('aria-label', 'Đổi kích thước');
      handle.addEventListener('pointerdown', (event) => startResize(event, widget.id, dir));
      el.append(handle);
    }
    head.addEventListener('pointerdown', (event) => startMove(event, widget.id));
    shield.addEventListener('pointerdown', (event) => startMove(event, widget.id));
    el.addEventListener('pointerdown', (event) => {
      if (getTool() === 'object' && canEdit() && !event.target.closest('button')) {
        event.preventDefault();
        event.stopPropagation();
        onCommit?.({ type: 'widget.delete', ids: [widget.id] });
      }
    });
    up.addEventListener('click', () => nudgeCrop(widget.id, 18));
    down.addEventListener('click', () => nudgeCrop(widget.id, -18));
    edit.addEventListener('click', () => {
      setEditing(widget.id, editingId !== widget.id);
    });
    mode.addEventListener('click', () => {
      const next = MODES.get(widget.id) === 'web' ? 'board' : 'web';
      MODES.set(widget.id, next);
      render();
    });
    lock.addEventListener('click', () => {
      const current = find(widget.id);
      if (!current || !canEdit()) return;
      commit({ ...current, locked: !current.locked });
    });
    remove.addEventListener('click', () => {
      if (!canEdit()) return;
      onCommit?.({ type: 'widget.delete', ids: [widget.id] });
    });
    return el;
  }

  function fillBody(widget, body) {
    const shield = body.querySelector('.widget-shield');
    let media = body.querySelector('.widget-media');
    const src = widget.src;
    if (!media || media.dataset.src !== src || media.dataset.kind !== widget.type) {
      media?.remove();
      if (widget.type === 'image') {
        media = document.createElement('img');
        media.alt = widget.title || 'Ảnh trên bảng';
        media.draggable = false;
      } else if (widget.type === 'video') {
        media = document.createElement('video');
        media.controls = true;
        media.playsInline = true;
      } else {
        media = document.createElement('iframe');
        media.title = widget.title || 'Nội dung nhúng';
        media.referrerPolicy = 'no-referrer';
        media.allow = 'fullscreen; accelerometer; autoplay; encrypted-media; picture-in-picture';
        media.sandbox = widget.type === 'youtube'
          ? 'allow-scripts allow-same-origin allow-presentation allow-popups'
          : 'allow-scripts allow-same-origin allow-forms allow-popups allow-presentation';
        if (widget.type === 'youtube') media.allowFullscreen = true;
      }
      media.className = 'widget-media';
      media.dataset.src = src;
      media.dataset.kind = widget.type;
      media.src = src;
      body.insertBefore(media, shield);
    }
  }

  function paint(widget) {
    let el = elements.get(widget.id);
    if (!el) {
      el = shell(widget);
      elements.set(widget.id, el);
      layer.append(el);
    }
    const isGeoChalk = widget.type === 'geochalk';
    const isEditing = editingId === widget.id;
    if (drag?.id !== widget.id && !isEditing) {
      el.style.left = `${widget.x}px`;
      el.style.top = `${widget.y}px`;
      el.style.width = `${widget.w}px`;
      el.style.height = `${widget.h}px`;
      el.style.transform = '';
    }
    el.querySelector('.widget-title').textContent = isEditing ? `${widget.title || labelOf(widget)} — Chỉnh sửa` : (widget.title || labelOf(widget));
    const showShift = isGeoChalk && !isEditing && canEdit() && !widget.locked;
    el.querySelector('[data-act="shift-up"]').hidden = !showShift;
    el.querySelector('[data-act="shift-down"]').hidden = !showShift;
    const editButton = el.querySelector('[data-act="edit"]');
    editButton.hidden = !isGeoChalk;
    editButton.textContent = isEditing ? 'Xong' : 'Công cụ';
    editButton.classList.toggle('is-done', isEditing);
    editButton.setAttribute('aria-pressed', isEditing ? 'true' : 'false');
    const interactive = widget.type !== 'image';
    const modeButton = el.querySelector('[data-act="mode"]');
    modeButton.hidden = !interactive || isEditing;
    const mode = MODES.get(widget.id) === 'web' ? 'web' : 'board';
    modeButton.textContent = mode === 'web' ? 'Kéo khung' : 'Tương tác';
    modeButton.setAttribute('aria-pressed', mode === 'web' ? 'true' : 'false');
    const lock = el.querySelector('[data-act="lock"]');
    lock.hidden = isEditing;
    lock.textContent = widget.locked ? 'Mở khóa' : 'Khóa';
    lock.setAttribute('aria-pressed', widget.locked ? 'true' : 'false');
    el.querySelector('[data-act="delete"]').hidden = isEditing;
    el.classList.toggle('locked', widget.locked);
    el.classList.toggle('web-mode', mode === 'web' || isEditing);
    el.classList.toggle('geochalk-widget', isGeoChalk);
    el.classList.toggle('geochalk-editing', isEditing);
    el.querySelector('.widget-shield').hidden = mode === 'web' || isEditing;
    for (const handle of el.querySelectorAll('.handle')) handle.hidden = widget.locked || !canEdit() || isEditing;
    fillBody(widget, el.querySelector('.widget-body'));
    layoutGeoChalk(widget, el);
    if (!canEdit()) {
      el.querySelector('[data-act="delete"]').disabled = true;
      lock.disabled = true;
    }
  }

  function render() {
    const alive = new Set(getDoc().widgets.map((widget) => widget.id));
    for (const [id, el] of elements) {
      if (!alive.has(id)) {
        el.remove();
        elements.delete(id);
        MODES.delete(id);
        clearTimeout(cropTimers.get(id));
        cropTimers.delete(id);
        if (editingId === id) editingId = null;
      }
    }
    for (const widget of getDoc().widgets) paint(widget);
    syncEditorBounds();
  }

  function startMove(event, id) {
    if (event.button !== 0 || event.target.closest('button')) return;
    if (getTool() === 'object' || editingId === id) return;
    const widget = find(id);
    if (!widget || widget.locked || !canEdit() || MODES.get(id) === 'web') return;
    event.preventDefault();
    const el = elements.get(id);
    el?.classList.add('dragging');
    drag = {
      kind: 'move',
      id,
      pointer: event.pointerId,
      target: event.currentTarget,
      x: widget.x,
      y: widget.y,
      w: widget.w,
      h: widget.h,
      cx: event.clientX,
      cy: event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.addEventListener('pointermove', move);
    event.currentTarget.addEventListener('pointerup', stop, { once: true });
    event.currentTarget.addEventListener('pointercancel', stop, { once: true });
  }

  function startResize(event, id, dir) {
    if (event.button !== 0 || !canEdit()) return;
    const widget = find(id);
    if (!widget || widget.locked) return;
    event.preventDefault();
    event.stopPropagation();
    const el = elements.get(id);
    el?.classList.add('dragging');
    const sizeTag = el?.querySelector('.widget-size');
    if (sizeTag) {
      sizeTag.textContent = `${Math.round(widget.w)} × ${Math.round(widget.h)}`;
      sizeTag.hidden = false;
    }
    drag = {
      kind: 'resize',
      dir,
      id,
      pointer: event.pointerId,
      target: event.currentTarget,
      x: widget.x,
      y: widget.y,
      w: widget.w,
      h: widget.h,
      cx: event.clientX,
      cy: event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.addEventListener('pointermove', move);
    event.currentTarget.addEventListener('pointerup', stop, { once: true });
    event.currentTarget.addEventListener('pointercancel', stop, { once: true });
  }

  function move(event) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const widget = find(drag.id);
    const el = elements.get(drag.id);
    if (!widget || !el) return;
    const scale = zoom();
    const dx = (event.clientX - drag.cx) / scale;
    const dy = (event.clientY - drag.cy) / scale;
    if (drag.kind === 'move') {
      widget.x = drag.x + dx;
      widget.y = drag.y + dy;
    } else {
      let { x, y, w, h } = drag;
      if (drag.dir.includes('e')) w = drag.w + dx;
      if (drag.dir.includes('s')) h = drag.h + dy;
      if (drag.dir.includes('w')) w = drag.w - dx;
      if (drag.dir.includes('n')) h = drag.h - dy;
      w = Math.min(MAX_W, Math.max(MIN_W, w));
      h = Math.min(MAX_H, Math.max(MIN_H, h));
      if (drag.dir.includes('w')) x = drag.x + (drag.w - w);
      if (drag.dir.includes('n')) y = drag.y + (drag.h - h);
      widget.x = x;
      widget.y = y;
      widget.w = w;
      widget.h = h;
      const sizeTag = el.querySelector('.widget-size');
      if (sizeTag) sizeTag.textContent = `${Math.round(w)} × ${Math.round(h)}`;
    }
    el.style.left = `${widget.x}px`;
    el.style.top = `${widget.y}px`;
    el.style.width = `${widget.w}px`;
    el.style.height = `${widget.h}px`;
    if (drag.kind === 'resize') layoutGeoChalk(widget, el);
    onLive?.({ id: widget.id, x: widget.x, y: widget.y, w: widget.w, h: widget.h });
  }

  function stop(event) {
    if (!drag || drag.pointer !== event.pointerId) return;
    drag.target.removeEventListener('pointermove', move);
    drag.target.removeEventListener('pointerup', stop);
    drag.target.removeEventListener('pointercancel', stop);
    const el = elements.get(drag.id);
    el?.classList.remove('dragging');
    const sizeTag = el?.querySelector('.widget-size');
    if (sizeTag) sizeTag.hidden = true;
    const widget = find(drag.id);
    if (!widget) {
      drag = null;
      return;
    }
    const clickedShield = drag.kind === 'move'
      && widget.type === 'geochalk'
      && drag.target?.classList?.contains('widget-shield')
      && Math.hypot(event.clientX - drag.cx, event.clientY - drag.cy) < 6;
    const next = { ...widget };
    widget.x = drag.x;
    widget.y = drag.y;
    widget.w = drag.w;
    widget.h = drag.h;
    const wasTarget = drag.id;
    drag = null;
    if (clickedShield) {
      paint(widget);
      setEditing(wasTarget, true);
      return;
    }
    commit(next);
  }

  function place(partial, anchor) {
    const widget = {
      id: uid('wdg_'),
      type: partial.type,
      x: anchor.x - partial.w / 2,
      y: anchor.y - partial.h / 2,
      w: partial.w,
      h: partial.h,
      locked: false,
      title: partial.title || '',
      src: partial.src,
      youtubeId: partial.youtubeId || null,
      ...(partial.type === 'geochalk' ? { cropY: DEFAULT_GEOCHALK_CROP_Y } : {}),
    };
    onCommit?.({ type: 'widget.upsert', widget });
    return widget;
  }

  function applyLive(box) {
    if (drag?.id === box.id) return;
    const widget = find(box.id);
    if (!widget) return;
    widget.x = box.x;
    widget.y = box.y;
    widget.w = box.w;
    widget.h = box.h;
    const el = elements.get(box.id);
    if (!el) return;
    if (editingId === box.id) return;
    el.style.left = `${widget.x}px`;
    el.style.top = `${widget.y}px`;
    el.style.width = `${widget.w}px`;
    el.style.height = `${widget.h}px`;
    layoutGeoChalk(widget, el);
  }

  return {
    render,
    place,
    applyLive,
    syncEditorBounds,
    closeEditor: () => setEditing(null, false),
    isEditing: () => Boolean(editingId),
  };
}

function labelOf(widget) {
  if (widget.type === 'geochalk') return 'GeoChalk';
  if (widget.type === 'youtube') return 'YouTube';
  if (widget.type === 'video') return 'Video';
  if (widget.type === 'image') return 'Ảnh';
  return 'Trang web';
}
