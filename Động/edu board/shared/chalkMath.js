/** Deterministic grain so every client redraws the same chalk stroke. */
export function hashUnit(...parts) {
  let h = 2166136261;
  const s = parts.map((part) => String(part)).join('\u0001');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** Slow strokes lay down dense chalk; fast strokes go pale. */
export function chalkAlpha(speed, opacity = 1) {
  const t = Math.min(Math.max(Number(speed) || 0, 0), 80) / 80;
  const fade = 0.2 + (1 - t) * 0.62;
  return fade * Math.min(Math.max(opacity, 0), 1);
}

/** Fast motion scatters grains farther from the stroke center. */
export function chalkScatter(speed, size) {
  const t = Math.min(Math.max(Number(speed) || 0, 0), 80) / 80;
  return Math.max(0.4, size) * (0.1 + t * 1.05);
}

export function chalkGrainCount(speed) {
  const t = Math.min(Math.max(Number(speed) || 0, 0), 80) / 80;
  return 2 + Math.round(t * 4);
}
