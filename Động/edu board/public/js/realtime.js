export function createRealtime() {
  if (typeof window.io !== 'function') {
    return {
      supported: false,
      join() { return Promise.resolve({ ok: false, detail: 'Thiếu Socket.IO' }); },
      sendOp() { return Promise.resolve({ ok: false }); },
      undo() { return Promise.resolve({ ok: false }); },
      redo() { return Promise.resolve({ ok: false }); },
      on() {},
      strokeBegin() {},
      strokeChunk() {},
      strokeEnd() { return Promise.resolve({ ok: false }); },
      eraserPreview() {},
      nodeLive() {},
      widgetLive() {},
      cursor() {},
      pulse() {},
      thumbnail() {},
      theme() {},
      close() {},
    };
  }

  const socket = window.io({ withCredentials: true });

  function emitAck(event, payload) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, detail: 'Hết thời gian đồng bộ' });
      }, 8000);
      socket.emit(event, payload, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(response || { ok: false });
      });
    });
  }

  return {
    supported: true,
    socket,
    on(event, handler) { socket.on(event, handler); },
    join(ref) { return emitAck('join', { ref }); },
    sendOp(op) { return emitAck('op', { op }); },
    undo() { return emitAck('undo', {}); },
    redo() { return emitAck('redo', {}); },
    strokeBegin(stroke) { socket.emit('stroke_begin', { stroke }); },
    strokeChunk(id, points) { socket.emit('stroke_chunk', { id, points }); },
    strokeEnd(stroke) { return emitAck('stroke_end', { stroke }); },
    eraserPreview(id, rects) { socket.emit('eraser_preview', { id, rects }); },
    nodeLive(box) { socket.emit('node_live', box); },
    widgetLive(box) { socket.emit('widget_live', box); },
    cursor(x, y) { socket.emit('cursor', { x, y }); },
    pulse() { socket.emit('pulse'); },
    thumbnail(dataUrl) { socket.emit('thumbnail', { dataUrl }); },
    theme(theme) { return emitAck('theme', { theme }); },
    close() { socket.close(); },
  };
}
