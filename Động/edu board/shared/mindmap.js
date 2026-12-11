export function mindmapCurve(x1, y1, x2, y2) {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.5);
  const dir = x2 >= x1 ? 1 : -1;
  return {
    c1x: x1 + dir * dx,
    c1y: y1,
    c2x: x2 - dir * dx,
    c2y: y2,
  };
}

export function mindmapEndpoints(parent, node) {
  const py = parent.y + parent.h / 2;
  const ny = node.y + node.h / 2;
  if (node.x >= parent.x + parent.w) {
    return { x1: parent.x + parent.w, y1: py, x2: node.x, y2: ny };
  }
  if (node.x + node.w <= parent.x) {
    return { x1: parent.x, y1: py, x2: node.x + node.w, y2: ny };
  }
  return { x1: parent.x + parent.w / 2, y1: py, x2: node.x + node.w / 2, y2: ny };
}

export function layoutTree(nodes, startId, hGap = 72, vGap = 18) {
  const map = nodeMap(nodes);
  if (!map.has(startId)) return [];
  let rootId = startId;
  const guard = new Set();
  while (map.get(rootId)?.parentId && map.has(map.get(rootId).parentId) && !guard.has(rootId)) {
    guard.add(rootId);
    rootId = map.get(rootId).parentId;
  }
  const kidsOf = new Map();
  for (const node of nodes) {
    if (!node.parentId || !map.has(node.parentId)) continue;
    if (!kidsOf.has(node.parentId)) kidsOf.set(node.parentId, []);
    kidsOf.get(node.parentId).push(node);
  }
  for (const list of kidsOf.values()) list.sort((a, b) => a.y - b.y);

  const heights = new Map();
  function measure(id, seen = new Set()) {
    if (seen.has(id)) return 58;
    seen.add(id);
    const node = map.get(id);
    const kids = node.collapsed ? [] : (kidsOf.get(id) || []);
    if (!kids.length) {
      heights.set(id, node.h);
      return node.h;
    }
    let total = 0;
    for (let i = 0; i < kids.length; i += 1) {
      if (i > 0) total += vGap;
      total += measure(kids[i].id, seen);
    }
    const h = Math.max(node.h, total);
    heights.set(id, h);
    return h;
  }
  measure(rootId);

  const updates = [];
  function place(id, x, centerY, seen = new Set()) {
    if (seen.has(id)) return;
    seen.add(id);
    const node = map.get(id);
    const y = Math.round(centerY - node.h / 2);
    updates.push({ id, x: Math.round(x), y });
    const kids = node.collapsed ? [] : (kidsOf.get(id) || []);
    if (!kids.length) return;
    let total = 0;
    for (let i = 0; i < kids.length; i += 1) {
      if (i > 0) total += vGap;
      total += heights.get(kids[i].id);
    }
    let cursor = centerY - total / 2;
    for (const child of kids) {
      const ch = heights.get(child.id);
      place(child.id, x + node.w + hGap, cursor + ch / 2, seen);
      cursor += ch + vGap;
    }
  }
  const root = map.get(rootId);
  place(rootId, root.x, root.y + root.h / 2);
  return updates;
}

export function nodeMap(nodes) {
  const map = new Map();
  for (const node of nodes) map.set(node.id, node);
  return map;
}

export function isNodeConcealed(node, map) {
  let parentId = node.parentId;
  let guard = 0;
  while (parentId) {
    const parent = map.get(parentId);
    if (!parent) return false;
    if (parent.collapsed) return true;
    parentId = parent.parentId;
    if (++guard > 1000) return true;
  }
  return false;
}

export function childrenIndex(nodes) {
  const children = new Map();
  for (const node of nodes) {
    if (!node.parentId) continue;
    if (!children.has(node.parentId)) children.set(node.parentId, []);
    children.get(node.parentId).push(node.id);
  }
  return children;
}

export function expandSubtree(nodes, ids) {
  const map = nodeMap(nodes);
  const children = childrenIndex(nodes);
  const out = new Set();
  const stack = [...ids];
  while (stack.length) {
    const id = stack.pop();
    if (!id || out.has(id) || !map.has(id)) continue;
    out.add(id);
    for (const child of children.get(id) || []) stack.push(child);
  }
  return [...out];
}

export function hiddenDescendantCount(nodeId, nodes) {
  const children = childrenIndex(nodes);
  let count = 0;
  const stack = [...(children.get(nodeId) || [])];
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    count += 1;
    for (const child of children.get(id) || []) stack.push(child);
  }
  return count;
}

export function hasCycle(nodes) {
  const map = nodeMap(nodes);
  const state = new Map();
  function walk(id) {
    const mark = state.get(id) || 0;
    if (mark === 1) return true;
    if (mark === 2) return false;
    state.set(id, 1);
    const node = map.get(id);
    if (node?.parentId && map.has(node.parentId) && walk(node.parentId)) return true;
    state.set(id, 2);
    return false;
  }
  for (const node of nodes) {
    if (walk(node.id)) return true;
  }
  return false;
}
