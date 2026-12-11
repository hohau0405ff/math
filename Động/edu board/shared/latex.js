const SYMBOLS = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  theta: 'θ',
  pi: 'π',
  omega: 'ω',
  Delta: 'Δ',
  sum: '∑',
  int: '∫',
  infty: '∞',
  leq: '≤',
  geq: '≥',
  neq: '≠',
  times: '×',
  cdot: '·',
  pm: '±',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  ldots: '…',
  cdots: '⋯',
};

function defaultMeasure(text, size) {
  return [...text].length * size * 0.56;
}

function offsetCmds(cmds, dx, dy) {
  return cmds.map((cmd) => {
    if (cmd.op === 'text') return { ...cmd, x: cmd.x + dx, y: cmd.y + dy };
    return {
      ...cmd,
      x1: cmd.x1 + dx,
      y1: cmd.y1 + dy,
      x2: cmd.x2 + dx,
      y2: cmd.y2 + dy,
    };
  });
}

function textNode(text, size, measure) {
  const w = text ? measure(text, size) : 0;
  const baseline = size * 0.78;
  return {
    w,
    h: size,
    baseline,
    cmds: text ? [{ op: 'text', x: 0, y: baseline, text, size }] : [],
  };
}

function hbox(parts) {
  if (!parts.length) return { w: 0, h: 0, baseline: 0, cmds: [] };
  const baseline = Math.max(...parts.map((part) => part.baseline));
  const descent = Math.max(...parts.map((part) => part.h - part.baseline));
  let x = 0;
  const cmds = [];
  for (const part of parts) {
    cmds.push(...offsetCmds(part.cmds, x, baseline - part.baseline));
    x += part.w;
  }
  return { w: x, h: baseline + descent, baseline, cmds };
}

function attachScripts(base, sup, sub) {
  if (!sup && !sub) return base;
  const raise = sup ? Math.max(sup.h * 0.55, base.h * 0.28) : 0;
  const drop = sub ? Math.max(sub.h * 0.45, base.h * 0.18) : 0;
  const cmds = offsetCmds(base.cmds, 0, raise);
  let w = base.w;
  if (sup) {
    const supTop = raise + base.baseline * 0.28 - sup.baseline;
    cmds.push(...offsetCmds(sup.cmds, base.w + 1, Math.max(0, supTop)));
    w = Math.max(w, base.w + 1 + sup.w);
  }
  if (sub) {
    const subBaseline = raise + base.baseline + Math.max(4, base.h * 0.12);
    cmds.push(...offsetCmds(sub.cmds, base.w + 1, subBaseline - sub.baseline));
    w = Math.max(w, base.w + 1 + sub.w);
  }
  return {
    w,
    h: raise + base.h + drop,
    baseline: raise + base.baseline,
    cmds,
  };
}

function fraction(num, den, size) {
  const pad = Math.max(6, size * 0.28);
  const gap = Math.max(3, size * 0.16);
  const w = Math.max(num.w, den.w) + pad;
  const barY = num.h + gap;
  const denTop = barY + gap + Math.max(1, size / 16);
  return {
    w,
    h: denTop + den.h,
    baseline: barY,
    cmds: [
      ...offsetCmds(num.cmds, (w - num.w) / 2, 0),
      {
        op: 'line',
        x1: 1,
        y1: barY,
        x2: w - 1,
        y2: barY,
        width: Math.max(1, size / 18),
      },
      ...offsetCmds(den.cmds, (w - den.w) / 2, denTop),
    ],
  };
}

function radical(inner, size) {
  const pad = Math.max(4, size * 0.16);
  const hook = Math.max(10, size * 0.62);
  const top = Math.max(2, size * 0.08);
  const w = hook + inner.w + pad;
  const h = top + inner.h + pad * 0.35;
  const thick = Math.max(1.15, size / 16);
  return {
    w,
    h,
    baseline: top + inner.baseline + 1,
    cmds: [
      { op: 'line', x1: 0, y1: h * 0.58, x2: hook * 0.38, y2: h * 0.78, width: thick },
      { op: 'line', x1: hook * 0.38, y1: h * 0.78, x2: hook * 0.78, y2: top, width: thick },
      { op: 'line', x1: hook * 0.78, y1: top, x2: w, y2: top, width: thick },
      ...offsetCmds(inner.cmds, hook, top + 2),
    ],
  };
}

function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\n' || ch === '\t') {
      i += 1;
      continue;
    }
    if (ch === '{' || ch === '}' || ch === '^' || ch === '_') {
      out.push({ t: ch });
      i += 1;
      continue;
    }
    if (ch === '\\') {
      let j = i + 1;
      if (j < src.length && !/[a-zA-Z]/.test(src[j])) {
        out.push({ t: 'sym', v: src[j] });
        i = j + 1;
        continue;
      }
      while (j < src.length && /[a-zA-Z]/.test(src[j])) j += 1;
      out.push({ t: 'cmd', v: src.slice(i + 1, j) || '\\' });
      i = j;
      continue;
    }
    let j = i;
    while (j < src.length && !' \\{}^_\n\t'.includes(src[j])) j += 1;
    out.push({ t: 'text', v: src.slice(i, j) });
    i = j;
  }
  return out;
}

function parseAtom(tokens, index, size, measure) {
  if (index >= tokens.length) return { i: index, node: textNode('', size, measure) };
  const token = tokens[index];
  if (token.t === 'text' || token.t === 'sym') {
    return { i: index + 1, node: textNode(token.v, size, measure) };
  }
  if (token.t === '{') {
    const inner = parseSeq(tokens, index + 1, size, measure, '}');
    const next = inner.i < tokens.length && tokens[inner.i].t === '}' ? inner.i + 1 : inner.i;
    return { i: next, node: inner.node };
  }
  if (token.t === 'cmd') {
    if (token.v === 'frac') {
      const numerator = expectGroup(tokens, index + 1, size, measure);
      const denominator = expectGroup(tokens, numerator.i, size, measure);
      return { i: denominator.i, node: fraction(numerator.node, denominator.node, size) };
    }
    if (token.v === 'sqrt') {
      const inner = expectGroup(tokens, index + 1, size, measure);
      return { i: inner.i, node: radical(inner.node, size) };
    }
    if (token.v === 'left' || token.v === 'right') {
      return { i: index + 1, node: textNode('', size, measure) };
    }
    if (SYMBOLS[token.v]) {
      return { i: index + 1, node: textNode(SYMBOLS[token.v], size, measure) };
    }
    return { i: index + 1, node: textNode(token.v, size, measure) };
  }
  return { i: index + 1, node: textNode('', size, measure) };
}

function expectGroup(tokens, index, size, measure) {
  if (index < tokens.length && tokens[index].t === '{') return parseAtom(tokens, index, size, measure);
  return parseAtom(tokens, index, size, measure);
}

function parseSeq(tokens, index, size, measure, stop) {
  const parts = [];
  let i = index;
  while (i < tokens.length) {
    if (stop && tokens[i].t === stop) break;
    if (tokens[i].t === '}') break;
    const atom = parseAtom(tokens, i, size, measure);
    i = atom.i;
    let sup = null;
    let sub = null;
    while (i < tokens.length && (tokens[i].t === '^' || tokens[i].t === '_')) {
      const kind = tokens[i].t;
      i += 1;
      const script = parseAtom(tokens, i, size * 0.68, measure);
      i = script.i;
      if (kind === '^') sup = script.node;
      else sub = script.node;
    }
    parts.push(attachScripts(atom.node, sup, sub));
  }
  return { i, node: hbox(parts) };
}

export function layoutLatex(src, fontSize = 28, measure = defaultMeasure) {
  const size = Math.min(Math.max(Number(fontSize) || 28, 10), 160);
  const source = String(src ?? '');
  try {
    const tokens = tokenize(source);
    const parsed = parseSeq(tokens, 0, size, measure, null);
    if (!parsed.node.cmds.length && source.trim()) {
      return textNode(source, size, measure);
    }
    return parsed.node;
  } catch {
    return textNode(source, size, measure);
  }
}

export function drawLatex(ctx, layout, x, y, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const cmd of layout.cmds) {
    if (cmd.op === 'text') {
      ctx.font = `600 ${cmd.size}px Fraunces, Palatino, "Palatino Linotype", serif`;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(cmd.text, x + cmd.x, y + cmd.y);
    } else {
      ctx.beginPath();
      ctx.lineWidth = cmd.width;
      ctx.moveTo(x + cmd.x1, y + cmd.y1);
      ctx.lineTo(x + cmd.x2, y + cmd.y2);
      ctx.stroke();
    }
  }
  ctx.restore();
}
