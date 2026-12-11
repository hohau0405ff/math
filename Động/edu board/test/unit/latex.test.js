import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutLatex } from '../../shared/latex.js';

test('fraction is taller than a single symbol and superscript adds width', () => {
  const plain = layoutLatex('a', 24);
  const fraction = layoutLatex('\\frac{a}{b}', 24);
  const power = layoutLatex('x^2', 24);
  const base = layoutLatex('x', 24);
  assert.ok(fraction.h > plain.h);
  assert.ok(fraction.cmds.some((cmd) => cmd.op === 'line'));
  assert.ok(power.w > base.w);
  const radical = layoutLatex('\\sqrt{x^2+1}', 24);
  assert.ok(radical.w > plain.w);
  assert.ok(radical.cmds.some((cmd) => cmd.op === 'line'));
});

test('greek commands become symbols', () => {
  const layout = layoutLatex('\\pi \\leq \\infty', 20);
  const text = layout.cmds.filter((cmd) => cmd.op === 'text').map((cmd) => cmd.text).join('');
  assert.match(text, /π/);
  assert.match(text, /≤/);
  assert.match(text, /∞/);
});
