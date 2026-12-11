const YT_ID = /^[\w-]{11}$/;

export function parseYouTubeId(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (YT_ID.test(trimmed)) return trimmed;
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const known = new Set([
    'youtu.be',
    'youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtube-nocookie.com',
  ]);
  if (!known.has(host)) return null;
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] || '';
    return YT_ID.test(id) ? id : null;
  }
  const fromQuery = url.searchParams.get('v');
  if (fromQuery && YT_ID.test(fromQuery)) return fromQuery;
  const parts = url.pathname.split('/').filter(Boolean);
  const markers = new Set(['shorts', 'embed', 'live', 'v']);
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (markers.has(parts[i]) && YT_ID.test(parts[i + 1])) return parts[i + 1];
  }
  return null;
}

export function safeHttpUrl(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2000) return null;
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  return url.toString();
}

export function safeAssetUrl(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (/^\/uploads\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(trimmed)) return trimmed;
  return safeHttpUrl(trimmed);
}

export function isDirectVideoUrl(input) {
  const safe = safeHttpUrl(input);
  if (!safe) return false;
  return /\.(mp4|webm)$/i.test(new URL(safe).pathname);
}

export function classifyEmbed(input) {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return null;
  const youtubeId = parseYouTubeId(raw);
  if (youtubeId) {
    return {
      type: 'youtube',
      youtubeId,
      src: `https://www.youtube-nocookie.com/embed/${youtubeId}`,
      title: 'YouTube',
    };
  }
  if (isDirectVideoUrl(raw)) {
    return { type: 'video', src: safeHttpUrl(raw), youtubeId: null, title: 'Video' };
  }
  const web = safeHttpUrl(raw);
  if (!web) return null;
  let title = 'Trang web';
  try {
    const parsed = new URL(web);
    if (parsed.pathname.toLowerCase().includes('/geochalk')) {
      return { type: 'geochalk', src: web, youtubeId: null, title: 'GeoChalk' };
    }
    title = parsed.hostname.replace(/^www\./, '');
  } catch {
    title = 'Trang web';
  }
  return { type: 'iframe', src: web, youtubeId: null, title };
}
