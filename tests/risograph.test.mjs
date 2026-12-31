import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../scripts/risograph.js', import.meta.url), 'utf8');
const { finishPlate, paperTooth } = Function(
  source.slice(source.indexOf('function hash('), source.indexOf('function exportPlates(')) +
    'return { finishPlate, paperTooth };',
)();

function render(rough, trap, bleed, seed = 12) {
  const dst = new Uint8Array(144);
  const occupied = new Uint8Array(36);
  for (let i = 0; i < 36; i++) {
    if (i % 6 === 2) dst[4 * i + 3] = 255;
    if (i % 6 === 3) occupied[i] = 1;
  }
  finishPlate(dst, 6, 6, 1, rough, trap, bleed, seed, occupied);
  return dst.filter((_, i) => i % 4 === 3);
}
test('trapping expands only toward another ink', () => {
  assert.deepEqual([...render(0, 1, 0).slice(0, 6)], [0, 0, 255, 255, 0, 0]);
  assert.deepEqual([...render(0, 0, 0).slice(0, 6)], [0, 0, 255, 0, 0, 0]);
});
test('bleed adds partial coverage without erasing solids', () => {
  const mask = render(0, 0, 1);
  assert.equal(mask[2], 255);
  assert.ok(mask[1] > 0 && mask[1] < 255);
  assert.equal(mask[0], 0);
});
test('edge and paper texture follow the seed', () => {
  assert.deepEqual(render(2, 0, 0), render(2, 0, 0));
  assert.notDeepEqual(render(2, 0, 0), render(2, 0, 0, 13));
  assert.notEqual(paperTooth(8, 3, 12), paperTooth(8, 3, 13));
});
