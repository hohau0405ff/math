import { fetchMe, login, loginWithSso, logout, mountLoginDemo } from './auth.js';
import { createCanvasEngine, readTheme, storeTheme } from './canvasEngine.js';
import { createMindmap } from './mindmap.js';
import { createRealtime } from './realtime.js';
import { createWidgets } from './widgets.js';
import { classifyEmbed } from '../shared/media.js';
import { applyOp, emptyCanvas, SHAPE_TOOLS, uid } from '../shared/ops.js';
import { findShape, SHAPE_LIST } from './shapes.js';

const $ = (id) => document.getElementById(id);
const VINACAL_URL = 'https://math.vn-ai.cloud/smt/index.html';
const GEOCHALK_URL = 'https://math.vn-ai.cloud/geochalk/geochalk.html';
const PALETTES = {
  chalk: ['#f4f1e8', '#f6d365', '#f2a7c3', '#8ecae6', '#b7e4c7'],
  pen: ['#1d1d1f', '#f4f1e8', '#d64545', '#2f6fed', '#1f9d55', '#f6d365'],
  highlighter: ['#ffe066', '#ff8fab', '#95d5b2', '#90caf9'],
  eraser: ['#d6c4a0'],
};

const session = {
  user: null,
  ref: null,
  board: null,
  doc: emptyCanvas(),
  theme: readTheme(),
  tool: localStorage.getItem('eduboard-tool') || 'chalk',
  lastShape: findShape(localStorage.getItem('eduboard-shape'))?.id || 'rect',
  styles: loadStyles(),
  history: { undo: 0, redo: 0 },
  people: new Map(),
  textAt: null,
  liveAt: 0,
};

const realtime = createRealtime();
let engine;
let mindmap;
let widgets;
let demoStop = null;
let thumbTimer = 0;
let boardDirty = false;

function loadStyles() {
  const base = {
    chalk: { color: '#f4f1e8', size: 8, opacity: 1 },
    pen: { color: '#f4f1e8', size: 3, opacity: 1 },
    highlighter: { color: '#ffe066', size: 24, opacity: 0.38 },
    eraser: { color: '#d6c4a0', size: 84, opacity: 1 },
    text: { color: '#f4f1e8', size: 32, opacity: 1 },
    mindmap: { color: '#f6e7a8', size: 4, opacity: 1 },
    object: { color: '#f4f1e8', size: 8, opacity: 1 },
    pan: { color: '#f4f1e8', size: 4, opacity: 1 },
  };
  for (const id of SHAPE_TOOLS) base[id] = { color: '#f4f1e8', size: 3, opacity: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem('eduboard-styles') || '{}');
    for (const key of Object.keys(base)) {
      if (saved[key]) base[key] = { ...base[key], ...saved[key] };
    }
  } catch { /* keep defaults */ }
  return base;
}

function saveStyles() {
  localStorage.setItem('eduboard-styles', JSON.stringify(session.styles));
  localStorage.setItem('eduboard-tool', session.tool);
}

function canEdit() {
  return session.board?.permission === 'edit';
}

function currentStyle() {
  return session.styles[session.tool] || session.styles.chalk;
}

function paletteFor(tool) {
  if (tool === 'highlighter') return PALETTES.highlighter;
  if (tool === 'eraser') return PALETTES.eraser;
  if (tool === 'chalk') return PALETTES.chalk;
  return PALETTES.pen;
}

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 3200);
}

function show(id) {
  for (const view of ['view-login', 'view-home', 'view-board']) {
    $(view).hidden = view !== id;
  }
  if (id !== 'view-login' && demoStop) {
    demoStop();
    demoStop = null;
  }
  if (id === 'view-board') requestAnimationFrame(() => engine?.resize());
}

function isTyping(target) {
  if (!target || !target.closest) return false;
  const tag = target.tagName;
  return target.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || target.closest('#text-pop, #modal');
}

function api(path, options = {}) {
  return fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
}

function commitLocal(op) {
  const result = applyOp(session.doc, op);
  engine.invalidateOp(op);
  mindmap.render();
  widgets.render();
  $('hint').hidden = true;
  boardDirty = true;
  const finish = (ack) => {
    if (!ack?.ok) {
      if (result?.inverse) {
        applyOp(session.doc, result.inverse);
        engine.resetInk();
        mindmap.render();
        widgets.render();
      }
      toast(ack?.detail || 'Không đồng bộ được');
      return;
    }
    if (ack.op) {
      applyOp(session.doc, ack.op);
      engine.invalidateOp(ack.op);
    }
    if (ack.history) setHistory(ack.history);
  };
  if (!realtime.supported) {
    toast('Không có kết nối thời gian thực');
    return;
  }
  const request = op.type === 'stroke.add' ? realtime.strokeEnd(op.stroke) : realtime.sendOp(op);
  request.then(finish);
}

function setHistory(history) {
  session.history = history || { undo: 0, redo: 0 };
  $('undo').disabled = !session.history.undo;
  $('redo').disabled = !session.history.redo;
}

function applyTheme(theme, persist) {
  const next = ['chalk_green', 'chalk_black', 'paper_grid', 'paper_dots'].includes(theme) ? theme : 'chalk_green';
  session.theme = next;
  storeTheme(next);
  $('stage').classList.toggle('stage-paper', next.startsWith('paper'));
  for (const button of document.querySelectorAll('[data-theme]')) {
    button.setAttribute('aria-pressed', button.dataset.theme === next ? 'true' : 'false');
  }
  const paper = next.startsWith('paper');
  for (const key of ['chalk', 'pen', 'text', ...SHAPE_TOOLS]) {
    const color = session.styles[key].color.toLowerCase();
    if (paper && color === '#f4f1e8') session.styles[key].color = '#243028';
    if (!paper && color === '#243028') session.styles[key].color = '#f4f1e8';
  }
  saveStyles();
  paintSwatches();
  engine?.resize();
  if (persist && canEdit()) realtime.theme(next);
}

function syncShapeUi() {
  const isShape = SHAPE_TOOLS.has(session.tool);
  if (isShape) {
    session.lastShape = session.tool;
    localStorage.setItem('eduboard-shape', session.tool);
  }
  const activeShape = findShape(session.lastShape) || SHAPE_LIST[0];
  const trigger = $('shape-trigger');
  const icon = $('shape-trigger-icon');
  if (trigger && icon && activeShape) {
    icon.innerHTML = activeShape.svg;
    trigger.setAttribute('aria-pressed', isShape ? 'true' : 'false');
    trigger.dataset.tip = `Hình học: ${activeShape.label} (S)`;
  }
  for (const item of document.querySelectorAll('.shape-item')) {
    item.setAttribute('aria-checked', item.dataset.shape === session.tool ? 'true' : 'false');
  }
}

function setShapeMenuOpen(open) {
  const menu = $('shape-menu');
  const trigger = $('shape-trigger');
  if (!menu || !trigger) return;
  menu.hidden = !open;
  trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function buildShapeMenu() {
  const menu = $('shape-menu');
  if (!menu) return;
  const grid = document.createElement('div');
  grid.className = 'shape-menu-grid';
  for (const item of SHAPE_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shape-item';
    btn.role = 'menuitemradio';
    btn.dataset.shape = item.id;
    btn.setAttribute('aria-checked', session.tool === item.id ? 'true' : 'false');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = item.svg;
    const label = document.createElement('span');
    label.textContent = item.label;
    btn.append(icon, label);
    btn.addEventListener('click', () => {
      setTool(item.id);
      setShapeMenuOpen(false);
    });
    grid.append(btn);
  }
  const hint = document.createElement('p');
  hint.className = 'shape-menu-hint';
  hint.textContent = 'Giữ Shift khi kéo để vẽ đều hoặc góc 45°';
  menu.replaceChildren(grid, hint);
}

function setTool(tool, quiet = false) {
  if (session.board && !canEdit() && tool !== 'pan') {
    if (!quiet) toast('Bạn đang ở chế độ chỉ xem');
    tool = 'pan';
  }
  session.tool = tool;
  saveStyles();
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.setAttribute('aria-pressed', button.dataset.tool === tool ? 'true' : 'false');
  }
  syncShapeUi();
  const style = currentStyle();
  const opacityPct = Math.round(style.opacity * 100);
  $('size-range').value = String(style.size);
  $('size-value').textContent = String(style.size);
  $('opacity-range').value = String(opacityPct);
  $('opacity-value').textContent = `${opacityPct}%`;
  const noColor = tool === 'pan' || tool === 'eraser' || tool === 'object';
  const noSize = tool === 'pan' || tool === 'object';
  $('swatches').classList.toggle('is-dim', noColor);
  $('opacity-wrap').classList.toggle('is-dim', noColor || tool === 'text' || tool === 'mindmap');
  $('size-wrap').classList.toggle('is-dim', noSize);
  $('board').style.cursor = tool === 'pan' ? 'grab' : (tool === 'eraser' || tool === 'object' ? 'none' : 'crosshair');
  paintSwatches();
}

function paintSwatches() {
  const box = $('swatches');
  box.replaceChildren();
  const colors = paletteFor(session.tool);
  const style = currentStyle();
  for (const color of colors) {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.background = color;
    button.setAttribute('aria-label', color);
    button.setAttribute('aria-pressed', color.toLowerCase() === style.color.toLowerCase() ? 'true' : 'false');
    button.addEventListener('click', () => {
      style.color = color;
      saveStyles();
      paintSwatches();
    });
    box.append(button);
  }
}

function centerWorld() {
  const rect = $('stage').getBoundingClientRect();
  return engine.screenToWorld(rect.width / 2, rect.height / 2);
}

async function uploadFiles(files) {
  if (!canEdit()) return;
  let index = 0;
  for (const file of files) {
    const body = new FormData();
    body.append('file', file);
    const response = await fetch(`/api/upload?boardId=${encodeURIComponent(session.ref)}`, {
      method: 'POST',
      credentials: 'same-origin',
      body,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast(data.detail || 'Không tải được tệp');
      continue;
    }
    const anchor = centerWorld();
    widgets.place({
      type: data.type,
      src: data.src,
      title: data.name || (data.type === 'video' ? 'Video' : 'Ảnh'),
      youtubeId: null,
      w: data.type === 'video' ? 480 : 360,
      h: data.type === 'video' ? 300 : 260,
    }, { x: anchor.x + index * 24, y: anchor.y + index * 24 });
    index += 1;
  }
}

function placeEmbed(embed, customSize) {
  const anchor = centerWorld();
  const fallback = embed.type === 'iframe' || embed.type === 'geochalk'
    ? { w: 560, h: 400 }
    : (embed.type === 'youtube' ? { w: 480, h: 300 } : { w: 480, h: 300 });
  const w = customSize?.w ? Math.min(2400, Math.max(160, Math.round(customSize.w))) : fallback.w;
  const h = customSize?.h ? Math.min(1800, Math.max(110, Math.round(customSize.h))) : fallback.h;
  widgets.place({ ...embed, w, h }, anchor);
}

function resizeVinacalDock() {
  const dock = $('vinacal-dock');
  const body = $('vinacal-body');
  if (!dock || !body || dock.hidden) return;
  const rect = $('stage').getBoundingClientRect();
  const maxH = Math.max(320, rect.height - 74);
  let frameH = Math.min(720, maxH);
  let frameW = Math.round((frameH - 13) * (731 / 1470) + 12);
  if (frameW > rect.width - 44) {
    frameW = Math.max(220, rect.width - 44);
    frameH = Math.round((frameW - 12) * (1470 / 731) + 13);
  }
  body.style.width = `${frameW}px`;
  body.style.height = `${frameH}px`;
}

function toggleVinacal(open) {
  const dock = $('vinacal-dock');
  const frame = $('vinacal-frame');
  const btn = $('tool-vinacal');
  const next = typeof open === 'boolean' ? open : dock.hidden;
  if (next && !frame.src) frame.src = VINACAL_URL;
  dock.hidden = !next;
  btn?.setAttribute('aria-pressed', next ? 'true' : 'false');
  if (next) requestAnimationFrame(resizeVinacalDock);
}

function setToolsMenuOpen(open) {
  const menu = $('tools-menu');
  const trigger = $('add-tools');
  if (!menu || !trigger) return;
  menu.hidden = !open;
  trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function addGeoChalkBoard(appName = '3d') {
  if (!canEdit()) return toast('Bạn đang ở chế độ chỉ xem');
  const titles = { '3d': 'GeoChalk 3D', geometry: 'GeoChalk Phẳng', graphing: 'GeoChalk Đồ thị', cas: 'GeoChalk CAS' };
  const src = `${GEOCHALK_URL}?app=${encodeURIComponent(appName)}`;
  placeEmbed({ type: 'geochalk', src, youtubeId: null, title: titles[appName] || 'GeoChalk' });
}

function renderPeople(list) {
  session.people = new Map(list.map((person) => [person.socketId, person]));
  const box = $('presence');
  box.replaceChildren();
  const seen = new Set();
  for (const person of list) {
    if (seen.has(person.id)) continue;
    seen.add(person.id);
    const el = document.createElement('div');
    el.className = 'person';
    el.title = person.name;
    if (person.avatar) {
      const img = document.createElement('img');
      img.src = person.avatar;
      img.alt = '';
      el.append(img);
    } else {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.textContent = (person.name || '?').slice(0, 1);
      el.append(dot);
    }
    box.append(el);
  }
  renderCursors();
}

function renderCursors() {
  const layer = $('cursors');
  const alive = new Set();
  for (const person of session.people.values()) {
    if (person.socketId === realtime.socket?.id) continue;
    alive.add(person.socketId);
    let el = layer.querySelector(`[data-socket="${cssEscape(person.socketId)}"]`);
    if (!el) {
      el = document.createElement('div');
      el.className = 'live-cursor';
      el.dataset.socket = person.socketId;
      const arrow = document.createElement('div');
      arrow.className = 'arrow';
      const tag = document.createElement('div');
      tag.className = 'tag';
      if (person.avatar) {
        const img = document.createElement('img');
        img.src = person.avatar;
        img.alt = '';
        tag.append(img);
      }
      const name = document.createElement('span');
      name.textContent = person.name || 'Khách';
      tag.append(name);
      el.append(arrow, tag);
      layer.append(el);
    }
    el.querySelector('.arrow').style.background = person.color || '#f6d365';
    const screen = engine.worldToScreen(person.x || 0, person.y || 0);
    el.style.transform = `translate(${screen.x}px, ${screen.y}px)`;
  }
  for (const el of layer.querySelectorAll('.live-cursor')) {
    if (!alive.has(el.dataset.socket)) el.remove();
  }
}

function cssEscape(value) {
  return window.CSS?.escape ? CSS.escape(value) : String(value).replace(/"/g, '');
}

function setBoardChrome() {
  $('board-title').value = session.board.title || '';
  $('board-title').readOnly = !canEdit();
  $('board-mode').hidden = canEdit();
  $('board-mode').textContent = canEdit() ? '' : 'Đang xem. Bạn không sửa được bảng này.';
  $('clone-board').hidden = !(session.board.allowClone && !session.board.isOwner);
  $('share-board').hidden = !canEdit();
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.disabled = !canEdit() && button.dataset.tool !== 'pan';
  }
  setTool(canEdit() ? session.tool : 'pan');
  setHistory(session.history);
}

async function openBoard(ref) {
  const response = await api(`/api/boards/open/${encodeURIComponent(ref)}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    toast(data.detail || 'Không mở được bảng');
    if (session.user) showHome();
    else showLogin();
    return;
  }
  session.ref = ref;
  session.board = data.board;
  session.doc = data.state?.canvas || emptyCanvas();
  session.history = { undo: 0, redo: 0 };
  applyTheme(data.state?.theme || data.board.theme, false);
  show('view-board');
  setBoardChrome();
  $('hint').hidden = (session.doc.strokes.length + session.doc.nodes.length + session.doc.widgets.length) > 0;
  engine.resetInk();
  mindmap.render();
  widgets.render();
  const joined = await realtime.join(ref);
  if (!joined?.ok) {
    toast(joined?.detail || 'Không vào được phòng cộng tác');
  } else {
    if (joined.board) session.board = { ...session.board, ...joined.board };
    if (joined.state?.canvas) session.doc = joined.state.canvas;
    if (joined.state?.theme) applyTheme(joined.state.theme, false);
    session.history = joined.history || session.history;
    setBoardChrome();
    engine.resetInk();
    mindmap.render();
    widgets.render();
    renderPeople(joined.presence || []);
  }
  const next = new URLSearchParams(location.search);
  next.set('board', ref);
  next.delete('sso_token');
  history.replaceState({}, '', `/?${next.toString()}`);
}

async function showHome() {
  if (!session.user) return showLogin();
  show('view-home');
  const chip = $('home-user');
  chip.replaceChildren();
  if (session.user.avatar) {
    const img = document.createElement('img');
    img.src = session.user.avatar;
    img.alt = '';
    chip.append(img);
  }
  const name = document.createElement('span');
  name.textContent = session.user.name;
  chip.append(name);
  await loadBoards($('board-search').value.trim());
}

async function loadBoards(query) {
  const response = await api(`/api/boards?q=${encodeURIComponent(query || '')}`);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) return showLogin();
  const list = $('board-list');
  list.replaceChildren();
  if (!data.boards?.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-home';
    empty.textContent = query ? 'Không có bảng nào khớp tên này.' : 'Chưa có bảng nào. Tạo bảng đầu tiên để bắt đầu buổi học.';
    list.append(empty);
    return;
  }
  for (const board of data.boards) {
    const card = document.createElement('article');
    card.className = 'board-card';
    const face = document.createElement('div');
    face.className = `board-face ${board.theme}`;
    if (board.thumbnail) face.style.backgroundImage = `url("${board.thumbnail}")`;
    const title = document.createElement('h2');
    title.textContent = board.title;
    const meta = document.createElement('p');
    meta.textContent = new Date(board.updatedAt).toLocaleString('vi-VN');
    const actions = document.createElement('div');
    actions.className = 'card-actions';
    actions.append(
      actionButton('Mở', () => openBoard(board.id)),
      actionButton('Đổi tên', () => renameBoard(board)),
      actionButton('Nhân bản', () => duplicateBoard(board.id)),
      actionButton('Xóa', () => deleteBoard(board)),
    );
    card.append(face, title, meta, actions);
    list.append(card);
  }
}

function actionButton(label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function showLogin() {
  show('view-login');
  if (!demoStop) demoStop = mountLoginDemo($('login-demo'));
  const url = window.EDUSHARE_AUTH_URL || '';
  let host = 'EduShare';
  try { host = new URL(url).host; } catch { host = url || 'EduShare'; }
  $('idp-note').textContent = `Đăng nhập qua ${host}`;
}

function openModal(title, build, actions) {
  $('modal-title').textContent = title;
  const body = $('modal-body');
  body.replaceChildren();
  build(body);
  const bar = $('modal-actions');
  bar.replaceChildren();
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = action.primary ? 'primary' : 'ghost';
    button.textContent = action.label;
    button.addEventListener('click', action.run);
    bar.append(button);
  }
  $('modal').hidden = false;
}

function closeModal() {
  $('modal').hidden = true;
}

function renameBoard(board) {
  openModal('Đổi tên bảng', (body) => {
    const input = document.createElement('input');
    input.value = board.title;
    input.maxLength = 255;
    body.append(input);
    body.input = input;
  }, [
    { label: 'Hủy', run: closeModal },
    { label: 'Lưu tên', primary: true, run: async () => {
      const title = $('modal-body').querySelector('input').value.trim();
      const response = await api(`/api/boards/${board.id}`, { method: 'PATCH', body: JSON.stringify({ title }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return toast(data.detail || 'Không đổi được tên');
      closeModal();
      loadBoards($('board-search').value.trim());
    } },
  ]);
}

async function duplicateBoard(id) {
  const response = await api(`/api/boards/${id}/duplicate`, { method: 'POST', body: '{}' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return toast(data.detail || 'Không nhân bản được');
  toast('Đã tạo bản sao');
  loadBoards($('board-search').value.trim());
}

function deleteBoard(board) {
  openModal(`Xóa “${board.title}”?`, (body) => {
    const p = document.createElement('p');
    p.textContent = 'Bảng và tệp đính kèm chỉ của bảng này sẽ bị xóa.';
    body.append(p);
  }, [
    { label: 'Giữ lại', run: closeModal },
    { label: 'Xóa bảng', primary: true, run: async () => {
      const response = await api(`/api/boards/${board.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return toast(data.detail || 'Không xóa được');
      closeModal();
      loadBoards($('board-search').value.trim());
    } },
  ]);
}

function openShare() {
  if (!session.board) return;
  const link = `${location.origin}/?board=${encodeURIComponent(session.board.shareToken)}`;
  openModal('Chia sẻ bảng', (body) => {
    const perm = document.createElement('div');
    perm.className = 'choice';
    for (const [value, label] of [['private', 'Riêng tư'], ['view', 'Chỉ xem'], ['edit', 'Cùng chỉnh sửa']]) {
      const row = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'perm';
      input.value = value;
      input.checked = session.board.sharePermission === value;
      row.append(input, document.createTextNode(label));
      perm.append(row);
    }
    const clone = document.createElement('label');
    clone.className = 'check';
    const cloneInput = document.createElement('input');
    cloneInput.type = 'checkbox';
    cloneInput.checked = Boolean(session.board.allowClone);
    clone.append(cloneInput, document.createTextNode('Cho phép người xem lưu bản sao'));

    const urlRow = document.createElement('div');
    urlRow.className = 'share-row';
    const url = document.createElement('input');
    url.readOnly = true;
    url.value = link;
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ghost';
    copyBtn.textContent = 'Sao chép';
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(link);
      toast('Đã sao chép link');
    });
    urlRow.append(url, copyBtn);

    const roomRow = document.createElement('div');
    roomRow.className = 'share-row';
    const room = document.createElement('input');
    room.placeholder = 'Mã nhóm EduShare';
    room.id = 'room-id';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'ghost';
    sendBtn.textContent = 'Gửi nhóm';
    sendBtn.addEventListener('click', sendEduShare);
    roomRow.append(room, sendBtn);

    body.append(perm, clone, urlRow, roomRow);
    body._perm = perm;
    body._clone = cloneInput;
  }, [
    { label: 'Đóng', run: closeModal },
    { label: 'Lưu quyền', primary: true, run: saveShare },
  ]);
}

async function saveShare() {
  const body = $('modal-body');
  const sharePermission = body.querySelector('input[name="perm"]:checked')?.value || 'private';
  const allowClone = body.querySelector('input[type="checkbox"]').checked;
  const response = await api(`/api/boards/${encodeURIComponent(session.ref)}`, {
    method: 'PATCH',
    body: JSON.stringify({ sharePermission, allowClone }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return toast(data.detail || 'Không lưu được quyền');
  session.board.sharePermission = data.board.sharePermission;
  session.board.allowClone = data.board.allowClone;
  toast('Đã lưu quyền chia sẻ');
}

async function sendEduShare() {
  const roomId = $('room-id')?.value.trim();
  if (!roomId) return toast('Nhập mã nhóm EduShare');
  const response = await api(`/api/boards/${encodeURIComponent(session.ref)}/edushare`, {
    method: 'POST',
    body: JSON.stringify({ roomId }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return toast(data.detail || 'Không gửi được');
  toast('Đã gửi vào nhóm EduShare');
}

async function exportJson() {
  const response = await api(`/api/boards/${encodeURIComponent(session.ref)}/export`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return toast(data.detail || 'Không xuất được JSON');
  download(`${fileSlug(data.title)}.json`, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
}

async function exportPng() {
  const blob = await engine.exportPng();
  if (!blob) return toast('Không xuất được ảnh');
  download(`${fileSlug(session.board?.title)}.png`, blob);
}

function fileSlug(title) {
  const clean = String(title || 'eduboard').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return clean || 'eduboard';
}

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function openTextPop(world, screen) {
  session.textAt = world;
  const pop = $('text-pop');
  pop.hidden = false;
  pop.style.left = `${Math.min(screen.sx, $('stage').clientWidth - 340)}px`;
  pop.style.top = `${Math.min(screen.sy, $('stage').clientHeight - 180)}px`;
  $('text-input').value = '';
  $('text-input').focus();
}

function bindRealtime() {
  if (!realtime.supported) return;
  realtime.on('op', (message) => {
    if (!message?.op || !session.board) return;
    applyOp(session.doc, message.op);
    if (message.op.type === 'stroke.add') engine.remoteEnd(message.op.stroke.id);
    if (message.op.type === 'eraser.add') engine.clearRemoteErase(message.op.eraser.id);
    engine.invalidateOp(message.op);
    mindmap.render();
    widgets.render();
    $('hint').hidden = true;
  });
  realtime.on('stroke_begin', ({ stroke }) => engine.remoteBegin(stroke));
  realtime.on('stroke_chunk', ({ id, points }) => engine.remoteChunk(id, points));
  realtime.on('eraser_preview', ({ id, rects }) => engine.remoteErase(id, rects));
  realtime.on('node_live', (box) => mindmap.applyLive(box));
  realtime.on('widget_live', (box) => widgets.applyLive(box));
  realtime.on('cursor', (person) => {
    session.people.set(person.socketId, person);
    renderCursors();
  });
  realtime.on('presence', ({ presence }) => renderPeople(presence || []));
  realtime.on('theme', ({ theme }) => applyTheme(theme, false));
  realtime.on('meta', (meta) => {
    if (!session.board) return;
    if (meta.title) {
      session.board.title = meta.title;
      $('board-title').value = meta.title;
    }
    if (meta.theme) applyTheme(meta.theme, false);
    if (meta.sharePermission) session.board.sharePermission = meta.sharePermission;
    if (typeof meta.allowClone === 'boolean') session.board.allowClone = meta.allowClone;
  });
  realtime.on('kicked', ({ detail }) => {
    toast(detail || 'Bạn đã rời bảng');
    session.board = null;
    if (session.user) showHome();
    else showLogin();
  });
  realtime.on('disconnect', () => {
    if (session.board) toast('Mất kết nối. Đang nối lại…');
  });
  realtime.on('connect', () => {
    if (session.ref && session.board) realtime.join(session.ref);
  });
}

function bindBoard() {
  engine = createCanvasEngine({
    boardCanvas: $('board'),
    fxCanvas: $('fx'),
    worldEl: $('world'),
    getDoc: () => session.doc,
    getTheme: () => session.theme,
    canEdit,
    getTool: () => session.tool,
    getStyle: currentStyle,
    isTyping,
    onCommit: commitLocal,
    onLive(message) {
      if (!realtime.supported || !canEdit()) return;
      if (message.phase === 'begin') realtime.strokeBegin(message.stroke);
      if (message.phase === 'chunk') realtime.strokeChunk(message.id, message.points);
      if (message.phase === 'eraser') realtime.eraserPreview(message.id, message.rects);
    },
    onText: openTextPop,
    onBoardDown() {
      const had = Boolean(mindmap?.selected());
      if (had) mindmap.clearSelection();
      return had;
    },
    onMindmap(world) { mindmap.createAt(world); },
    onCamera() {
      const zoom = engine.getCamera().zoom;
      $('zoom-label').textContent = `${Math.round(zoom * 100)}%`;
      renderCursors();
      widgets?.syncEditorBounds();
    },
  });
  mindmap = createMindmap({
    layer: $('nodes'),
    svg: $('edges'),
    getDoc: () => session.doc,
    canEdit,
    getTool: () => session.tool,
    onCommit: commitLocal,
    onLive(box) { realtime.nodeLive(box); },
  });
  widgets = createWidgets({
    layer: $('widgets'),
    backdrop: $('geochalk-backdrop'),
    getCamera: () => engine.getCamera(),
    getDoc: () => session.doc,
    canEdit,
    getTool: () => session.tool,
    onCommit: commitLocal,
    onLive(box) { realtime.widgetLive(box); },
  });

  $('stage').addEventListener('scroll', () => {
    $('stage').scrollLeft = 0;
    $('stage').scrollTop = 0;
  });
  $('view-board').addEventListener('scroll', () => {
    $('view-board').scrollLeft = 0;
    $('view-board').scrollTop = 0;
  });
  window.addEventListener('scroll', () => {
    if (!$('view-board').hidden && (window.scrollX || window.scrollY)) window.scrollTo(0, 0);
  });
  $('stage').addEventListener('pointermove', (event) => {
    if (!session.board || !engine) return;
    const now = performance.now();
    if (now - session.liveAt < 40) return;
    session.liveAt = now;
    const rect = $('board').getBoundingClientRect();
    const world = engine.screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
    realtime.cursor(world.x, world.y);
  });
  $('stage').addEventListener('dragover', (event) => {
    if (canEdit()) event.preventDefault();
  });
  $('stage').addEventListener('drop', async (event) => {
    if (!canEdit()) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    if (files.length) return uploadFiles(files);
    const embed = classifyEmbed(event.dataTransfer.getData('text'));
    if (embed) placeEmbed(embed);
  });
  window.addEventListener('paste', async (event) => {
    if ($('view-board').hidden || !canEdit() || isTyping(event.target)) return;
    const items = [...(event.clipboardData?.items || [])];
    const image = items.find((item) => item.type.startsWith('image/'));
    if (image) {
      event.preventDefault();
      const file = image.getAsFile();
      if (file) await uploadFiles([file]);
      return;
    }
    const embed = classifyEmbed(event.clipboardData?.getData('text') || '');
    if (embed) {
      event.preventDefault();
      placeEmbed(embed);
    }
  });
  window.addEventListener('keydown', (event) => {
    if ($('view-board').hidden || isTyping(event.target)) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    } else if ((event.ctrlKey || event.metaKey) && key === 'y') {
      event.preventDefault();
      redo();
    } else if ((event.ctrlKey || event.metaKey) && key === '0') {
      event.preventDefault();
      engine.zoomTo(1);
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.key === 'Escape') {
        if (!$('shape-menu').hidden) { setShapeMenuOpen(false); return; }
        if (!$('tools-menu').hidden) { setToolsMenuOpen(false); return; }
        if (widgets?.isEditing()) { widgets.closeEditor(); return; }
        if (mindmap?.selected()) { mindmap.clearSelection(); return; }
      }
      if (key === 's') {
        setShapeMenuOpen($('shape-menu').hidden);
        return;
      }
      const shortcuts = {
        v: 'pan', c: 'chalk', p: 'pen', h: 'highlighter',
        l: 'line', a: 'arrow', r: 'rect', o: 'ellipse',
        t: 'text', m: 'mindmap', e: 'eraser', x: 'object',
      };
      if (shortcuts[key]) {
        setTool(shortcuts[key]);
        setShapeMenuOpen(false);
        return;
      }
      if (event.key === 'Tab' && mindmap.selected()) {
        event.preventDefault();
        mindmap.child();
      } else if (event.key === 'Enter' && mindmap.selected()) {
        event.preventDefault();
        mindmap.sibling();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && mindmap.selected()) {
        event.preventDefault();
        mindmap.remove();
      } else if (event.key === 'F2' && mindmap.selected()) {
        event.preventDefault();
        mindmap.edit();
      }
    }
  });
  setInterval(() => { if (session.board) realtime.pulse(); }, 5000);
  thumbTimer = setInterval(() => {
    if (!boardDirty || !canEdit() || !session.board) return;
    const shot = document.createElement('canvas');
    shot.width = 480;
    shot.height = 300;
    shot.getContext('2d').drawImage($('board'), 0, 0, 480, 300);
    const dataUrl = shot.toDataURL('image/jpeg', 0.55);
    if (dataUrl.length < 150000) realtime.thumbnail(dataUrl);
    boardDirty = false;
  }, 20000);
}

function undo() {
  realtime.undo().then((ack) => {
    if (!ack?.ok && !ack?.empty) toast(ack?.detail || 'Không hoàn tác được');
    if (ack?.history) setHistory(ack.history);
  });
}

function redo() {
  realtime.redo().then((ack) => {
    if (!ack?.ok && !ack?.empty) toast(ack?.detail || 'Không làm lại được');
    if (ack?.history) setHistory(ack.history);
  });
}

function bindChrome() {
  $('login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('login-error').hidden = true;
    try {
      session.user = await login($('email').value, $('password').value);
      const ref = new URLSearchParams(location.search).get('board');
      if (ref) await openBoard(ref);
      else await showHome();
    } catch (error) {
      $('login-error').hidden = false;
      $('login-error').textContent = error.message;
    }
  });
  $('logout-home').addEventListener('click', async () => {
    await logout();
    session.user = null;
    showLogin();
  });
  $('create-board').addEventListener('click', async () => {
    const response = await api('/api/boards', {
      method: 'POST',
      body: JSON.stringify({ theme: readTheme(), title: 'Bảng chưa đặt tên' }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return toast(data.detail || 'Không tạo được bảng');
    openBoard(data.board.id);
  });
  $('board-search').addEventListener('input', () => {
    clearTimeout(bindChrome.searchTimer);
    bindChrome.searchTimer = setTimeout(() => loadBoards($('board-search').value.trim()), 180);
  });
  $('import-json').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async () => {
    const file = $('import-file').files?.[0];
    $('import-file').value = '';
    if (!file) return;
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { return toast('Tệp JSON không đọc được'); }
    const response = await api('/api/boards/import', { method: 'POST', body: JSON.stringify(parsed) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return toast(data.detail || 'Không nhập được bảng');
    openBoard(data.board.id);
  });
  $('back-home').addEventListener('click', () => {
    widgets?.closeEditor();
    toggleVinacal(false);
    setToolsMenuOpen(false);
    setShapeMenuOpen(false);
    session.board = null;
    history.replaceState({}, '', '/');
    if (session.user) showHome();
    else showLogin();
  });
  $('board-title').addEventListener('change', async () => {
    if (!canEdit()) return;
    const title = $('board-title').value.trim();
    const response = await api(`/api/boards/${encodeURIComponent(session.ref)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return toast(data.detail || 'Không đổi được tên');
    session.board.title = data.board.title;
  });
  buildShapeMenu();
  $('shape-trigger').addEventListener('click', (event) => {
    event.stopPropagation();
    setShapeMenuOpen($('shape-menu').hidden);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!$('shape-menu').hidden && !event.target.closest('#shape-picker')) {
      setShapeMenuOpen(false);
    }
    if (!$('tools-menu').hidden && !event.target.closest('#tools-picker')) {
      setToolsMenuOpen(false);
    }
  });
  $('add-tools').addEventListener('click', (event) => {
    event.stopPropagation();
    setShapeMenuOpen(false);
    setToolsMenuOpen($('tools-menu').hidden);
  });
  $('tool-vinacal').addEventListener('click', () => {
    toggleVinacal();
    setToolsMenuOpen(false);
  });
  $('vinacal-close').addEventListener('click', () => toggleVinacal(false));
  for (const button of document.querySelectorAll('[data-geochalk]')) {
    button.addEventListener('click', () => {
      addGeoChalkBoard(button.dataset.geochalk);
      setToolsMenuOpen(false);
    });
  }
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => {
      setShapeMenuOpen(false);
      setTool(button.dataset.tool);
    });
  }
  for (const button of document.querySelectorAll('[data-theme]')) {
    button.addEventListener('click', () => applyTheme(button.dataset.theme, true));
  }
  $('size-range').addEventListener('input', () => {
    const size = Number($('size-range').value);
    currentStyle().size = size;
    $('size-value').textContent = String(size);
    saveStyles();
  });
  $('opacity-range').addEventListener('input', () => {
    const pct = Number($('opacity-range').value);
    currentStyle().opacity = pct / 100;
    $('opacity-value').textContent = `${pct}%`;
    saveStyles();
  });
  $('zoom-out').addEventListener('click', () => engine.zoomTo(engine.getCamera().zoom / 1.2));
  $('zoom-label').addEventListener('click', () => engine.zoomTo(1));
  $('zoom-in').addEventListener('click', () => engine.zoomTo(engine.getCamera().zoom * 1.2));
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);
  $('add-image').addEventListener('click', () => {
    if (!canEdit()) return toast('Bạn đang ở chế độ chỉ xem');
    $('image-file').click();
  });
  $('image-file').addEventListener('change', () => {
    const files = [...$('image-file').files];
    $('image-file').value = '';
    uploadFiles(files);
  });
  $('add-embed').addEventListener('click', () => {
    if (!canEdit()) return toast('Bạn đang ở chế độ chỉ xem');
    let urlInput;
    let widthInput;
    let heightInput;
    openModal('Nhúng vào bảng', (body) => {
      urlInput = document.createElement('input');
      urlInput.placeholder = 'Link YouTube, video mp4/webm hoặc trang web';
      const row = document.createElement('div');
      row.className = 'embed-size-row';
      widthInput = document.createElement('input');
      widthInput.type = 'number';
      widthInput.min = '160';
      widthInput.max = '2400';
      widthInput.placeholder = 'Rộng (mặc định 560)';
      heightInput = document.createElement('input');
      heightInput.type = 'number';
      heightInput.min = '110';
      heightInput.max = '1800';
      heightInput.placeholder = 'Cao (mặc định 400)';
      row.append(widthInput, heightInput);
      body.append(urlInput, row);
    }, [
      { label: 'Hủy', run: closeModal },
      { label: 'Gắn vào bảng', primary: true, run: () => {
        const embed = classifyEmbed(urlInput.value);
        if (!embed) return toast('Link không dùng được');
        const w = Number(widthInput.value);
        const h = Number(heightInput.value);
        placeEmbed(embed, {
          w: Number.isFinite(w) && w > 0 ? w : null,
          h: Number.isFinite(h) && h > 0 ? h : null,
        });
        closeModal();
      } },
    ]);
  });
  $('help-keys').addEventListener('click', () => {
    openModal('Phím tắt', (body) => {
      const lines = [
        'Space rồi kéo: di chuyển bảng',
        'Ctrl + cuộn / Ctrl + 0: phóng to, đặt lại 100%',
        'V, C, P, H, L, A, R, O, T, M, E, X: chọn nhanh công cụ',
        'Ctrl + Z / Ctrl + Y: hoàn tác, làm lại',
        'Tab: nhánh con của sơ đồ',
        'Enter: nhánh cùng cấp',
        'Delete: xóa nhánh đang chọn',
        'Ctrl + V: dán ảnh hoặc link',
      ];
      for (const line of lines) {
        const p = document.createElement('p');
        p.textContent = line;
        body.append(p);
      }
    }, [{ label: 'Đóng', primary: true, run: closeModal }]);
  });
  $('share-board').addEventListener('click', openShare);
  $('export-json').addEventListener('click', exportJson);
  $('export-png').addEventListener('click', exportPng);
  $('clone-board').addEventListener('click', async () => {
    const response = await api(`/api/boards/open/${encodeURIComponent(session.ref)}/clone`, { method: 'POST', body: '{}' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return toast(data.detail || 'Không lưu được bản sao');
    toast('Đã lưu bản sao vào tài khoản của bạn');
    openBoard(data.board.id);
  });
  $('text-pop').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('text-input').value.trim();
    if (!text || !session.textAt) {
      $('text-pop').hidden = true;
      return;
    }
    const style = session.styles.text;
    commitLocal({
      type: 'stroke.add',
      stroke: {
        id: uid('stk_'),
        tool: 'text',
        color: style.color,
        size: Number($('text-size').value),
        opacity: 1,
        x: session.textAt.x,
        y: session.textAt.y,
        text,
        latex: $('text-latex').checked,
        w: 0,
        h: 0,
      },
    });
    $('text-pop').hidden = true;
  });
  $('text-cancel').addEventListener('click', () => { $('text-pop').hidden = true; });
  $('modal').addEventListener('click', (event) => {
    if (event.target === $('modal')) closeModal();
  });
  window.addEventListener('resize', () => {
    engine?.resize();
    resizeVinacalDock();
    widgets?.syncEditorBounds();
  });
}

async function boot() {
  bindChrome();
  bindBoard();
  bindRealtime();
  const params = new URLSearchParams(location.search);
  const sso = params.get('sso_token');
  if (sso) {
    try { session.user = await loginWithSso(sso); }
    catch (error) { toast(error.message); }
    params.delete('sso_token');
    const query = params.toString();
    history.replaceState({}, '', query ? `/?${query}` : '/');
  }
  if (!session.user) session.user = await fetchMe();
  const ref = params.get('board');
  if (ref) await openBoard(ref);
  else if (session.user) await showHome();
  else showLogin();
  setTool(session.tool);
  applyTheme(session.theme, false);
}

boot().catch((error) => {
  console.error(error);
  toast(error.message || 'Không khởi động được EduBoard');
  showLogin();
});
