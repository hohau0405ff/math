async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.detail || data.message || 'Không thực hiện được';
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function fetchMe() {
  const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (response.status === 401) return null;
  const data = await readJson(response);
  return data.user;
}

export async function login(email, password) {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await readJson(response);
  return data.user;
}

export async function loginWithSso(token) {
  const response = await fetch('/api/auth/sso', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = await readJson(response);
  return data.user;
}

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
}

export function mountLoginDemo(canvas) {
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0;
  let running = true;
  const tip = document.createElement('canvas');
  tip.width = 48;
  tip.height = 48;
  const tctx = tip.getContext('2d');
  const image = tctx.createImageData(48, 48);
  for (let y = 0; y < 48; y += 1) {
    for (let x = 0; x < 48; x += 1) {
      const dx = (x - 24) / 24;
      const dy = (y - 24) / 24;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) continue;
      const n = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      if (n > 0.72) continue;
      const alpha = Math.floor(180 * (1 - dist));
      const index = (y * 48 + x) * 4;
      image.data[index] = 255;
      image.data[index + 1] = 255;
      image.data[index + 2] = 255;
      image.data[index + 3] = alpha;
    }
  }
  tctx.putImageData(image, 0, 0);

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }

  function draw(progress) {
    resize();
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1c5340';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(244,241,232,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, w - 56, h - 56);
    ctx.fillStyle = '#f6e7a8';
    ctx.font = `${Math.max(28, w * 0.045)}px Fraunces, Palatino, serif`;
    ctx.fillText('y = sin(x)', 48, 78);
    const count = Math.floor(progress * 80);
    for (let i = 1; i <= count; i += 1) {
      const u = i / 80;
      const x = 48 + u * (w - 110);
      const y = h * 0.58 + Math.sin(u * Math.PI * 3) * h * 0.16;
      ctx.globalAlpha = 0.35 + (1 - Math.abs(Math.sin(i)) * 0.2);
      ctx.drawImage(tip, x, y, 14, 14);
    }
    ctx.globalAlpha = progress > 0.72 ? Math.min(1, (progress - 0.72) / 0.28) : 0;
    round(ctx, w * 0.62, h * 0.22, w * 0.24, 54, 16);
    ctx.fillStyle = '#f6e7a8';
    ctx.fill();
    ctx.fillStyle = '#1c2418';
    ctx.font = `${Math.max(16, w * 0.02)}px Fraunces, Palatino, serif`;
    ctx.fillText('Buổi học', w * 0.62 + 16, h * 0.22 + 34);
    ctx.globalAlpha = 1;
  }

  function round(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  let start = performance.now();
  function loop(now) {
    if (!running) return;
    const t = ((now - start) % 4200) / 4200;
    draw(reduced ? 1 : t);
    frame = requestAnimationFrame(loop);
  }
  frame = requestAnimationFrame(loop);
  return () => {
    running = false;
    cancelAnimationFrame(frame);
  };
}
