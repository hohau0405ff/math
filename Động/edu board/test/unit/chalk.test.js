import assert from 'node:assert/strict';
import test from 'node:test';
import { chalkAlpha, chalkScatter, hashUnit } from '../../shared/chalkMath.js';

test('chalk grain is deterministic and speed changes density', () => {
  assert.equal(hashUnit('stroke', 1, 2), hashUnit('stroke', 1, 2));
  assert.notEqual(hashUnit('stroke', 1, 2), hashUnit('stroke', 1, 3));
  assert.ok(chalkAlpha(2, 1) > chalkAlpha(70, 1));
  assert.ok(chalkScatter(70, 8) > chalkScatter(2, 8));
});
