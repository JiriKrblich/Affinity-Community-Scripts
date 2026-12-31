import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Import just the pure sampling routine. The distributed file runs standalone in Affinity.
const src = readFileSync(new URL('../scripts/hidden-image.js', import.meta.url), 'utf8');
const grid = Function(
  src.slice(src.indexOf('function grid('), src.indexOf('function main(')) + '\nreturn grid;',
)();
const black = [0, 0, 0, 255],
  white = [255, 255, 255, 255];
const image = new Uint8Array([...black, ...white, ...white, ...white]);

test('samples average cell coverage and handles transparent ink', () => {
  assert.equal(grid(image, 2, 2, 1, 1)[0], 0.25);
  assert.equal(grid([0, 0, 0, 0], 1, 1, 1, 1)[0], 0);
  assert.ok(Math.abs(grid([0, 255, 0, 255], 1, 1, 1, 1)[0] - 0.2848) < 0.00001);
});

test('mirrored source axes are respected', () => {
  for (const [x, y, index] of [
    [false, false, 0],
    [true, false, 1],
    [false, true, 2],
    [true, true, 3],
  ]) {
    const cells = grid(image, 2, 2, 2, 2, x, y);
    assert.equal(cells[index], 1);
    assert.ok(Math.abs(cells.reduce((a, b) => a + b) - 1) < 1e-6);
  }
});

test('grid can be finer than the original', () => {
  const cells = grid(image, 2, 2, 6, 8);
  assert.equal(cells.length, 48);
  assert.ok(Math.abs(cells.reduce((a, b) => a + b) - 12) < 1e-6);
});
