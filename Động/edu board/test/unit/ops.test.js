import assert from 'node:assert/strict';
import test from 'node:test';
import { applyOp, emptyCanvas, normalizeOp, sanitizeCanvas, SHAPE_TOOLS, uid } from '../../shared/ops.js';
import { layoutTree, mindmapEndpoints } from '../../shared/mindmap.js';

function stroke() {
  return {
    id: uid('stk_'),
    tool: 'chalk',
    color: '#f4f1e8',
    size: 6,
    opacity: 1,
    points: [{ x: 1, y: 2, p: 0.4, s: 3 }, { x: 8, y: 9, p: 0.6, s: 12 }],
  };
}

test('stroke add then undo inverse removes it', () => {
  const canvas = emptyCanvas();
  const op = normalizeOp({ type: 'stroke.add', stroke: stroke() });
  const added = applyOp(canvas, op);
  assert.equal(canvas.strokes.length, 1);
  const undone = applyOp(canvas, added.inverse);
  assert.equal(canvas.strokes.length, 0);
  const redone = applyOp(canvas, undone.inverse);
  assert.equal(canvas.strokes.length, 1);
  assert.equal(redone.inverse.type, 'stroke.remove');
});

test('node delete removes the whole subtree and restore brings it back', () => {
  const canvas = emptyCanvas();
  const root = normalizeOp({
    type: 'node.upsert',
    node: { id: uid('nod_'), parentId: null, x: 0, y: 0, w: 180, h: 56, text: 'Gốc', color: '#f6e7a8' },
  });
  applyOp(canvas, root);
  const child = normalizeOp({
    type: 'node.upsert',
    node: {
      id: uid('nod_'),
      parentId: root.node.id,
      x: 200,
      y: 0,
      w: 180,
      h: 56,
      text: 'Nhánh',
      color: '#b7e4c7',
    },
  });
  applyOp(canvas, child);
  const removed = applyOp(canvas, { type: 'node.delete', ids: [root.node.id] });
  assert.equal(canvas.nodes.length, 0);
  assert.equal(removed.inverse.nodes.length, 2);
  applyOp(canvas, removed.inverse);
  assert.equal(canvas.nodes.length, 2);
});

test('rejects a javascript widget url and a node cycle', () => {
  assert.equal(normalizeOp({
    type: 'widget.upsert',
    widget: { id: uid('wdg_'), type: 'iframe', x: 0, y: 0, w: 200, h: 120, src: 'javascript:alert(1)' },
  }), null);
  const canvas = emptyCanvas();
  const id = uid('nod_');
  const op = normalizeOp({
    type: 'node.upsert',
    node: { id, parentId: id, x: 0, y: 0, w: 180, h: 56, text: 'Vòng', color: '#f6e7a8' },
  });
  assert.equal(applyOp(canvas, op), null);
  assert.equal(canvas.nodes.length, 0);
});

test('sanitizeCanvas drops invalid strokes and keeps chalk points', () => {
  const canvas = sanitizeCanvas({
    strokes: [stroke(), { id: 'nope', tool: 'chalk', points: [] }],
    widgets: [{ id: uid('wdg_'), type: 'youtube', x: 10, y: 12, w: 480, h: 300, youtubeId: 'dQw4w9WgXcQ' }],
  });
  assert.equal(canvas.strokes.length, 1);
  assert.equal(canvas.widgets[0].src, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
});

test('accepts all geometric shape tools', () => {
  for (const tool of SHAPE_TOOLS) {
    const op = normalizeOp({
      type: 'stroke.add',
      stroke: { id: uid('stk_'), tool, color: '#f4f1e8', size: 3, opacity: 1, x1: 0, y1: 0, x2: 120, y2: 80 },
    });
    assert.equal(op?.stroke.tool, tool);
  }
});

test('accepts geochalk widget type', () => {
  const op = normalizeOp({
    type: 'widget.upsert',
    widget: { id: uid('wdg_'), type: 'geochalk', x: 0, y: 0, w: 560, h: 400, cropY: 72, src: 'https://math.vn-ai.cloud/geochalk/geochalk.html?app=3d', title: 'GeoChalk 3D' },
  });
  assert.equal(op?.widget.type, 'geochalk');
  assert.equal(op?.widget.cropY, 72);
});

test('layoutTree positions mindmap children without overlap', () => {
  const nodes = [
    { id: 'nod_000000000001', parentId: null, x: 100, y: 200, w: 188, h: 58, collapsed: false },
    { id: 'nod_000000000002', parentId: 'nod_000000000001', x: 360, y: 150, w: 188, h: 58, collapsed: false },
    { id: 'nod_000000000003', parentId: 'nod_000000000001', x: 360, y: 160, w: 188, h: 58, collapsed: false },
  ];
  const updates = layoutTree(nodes, 'nod_000000000001');
  const map = new Map(updates.map((u) => [u.id, u]));
  assert.ok(map.get('nod_000000000003').y >= map.get('nod_000000000002').y + 58 + 18);
  const edge = mindmapEndpoints(nodes[0], { ...nodes[1], ...map.get('nod_000000000002') });
  assert.equal(edge.x1, 288);
});
