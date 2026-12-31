import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(name) {
  const src = readFileSync(new URL('../scripts/' + name + '.js', import.meta.url), 'utf8');
  const math = src.slice(src.indexOf('// BEGIN FORMULAS'), src.indexOf('// END FORMULAS'));
  const core = src.slice(src.indexOf('const examples ='), src.indexOf('function main()'));
  const fn = 'sketch,lessons,indent,repair,studioExamples,validState,selectionExamples';
  return {
    math,
    ...Function(
      'fail',
      math + '\n' + core + '\nreturn {examples,randomSource,' + fn + '};',
    )((msg) => {
      throw Error(msg);
    }),
  };
}
const studio = read('creative-coding-studio');
const run = (code, seed = 42, overrides = {}) => {
  const model = studio.sketch(code);
  const values = Object.fromEntries(model.sliders.map((s) => [s.id, s.start]));
  return model.run(800, 600, seed, { ...values, ...overrides });
};
const selectedItems = [
  { x: 30, y: 48, width: 18, height: 14, opacity: 0.8 },
  { x: 120, y: 76, width: 15, height: 12, opacity: 1 },
];
function selectionRun(code, items = selectedItems) {
  const program = studio.sketch(code);
  const values = Object.fromEntries(program.sliders.map((s) => [s.id, s.start]));
  return program.run(800, 600, 42, values, { selectedItems: items });
}
test('direct indexing targets the original, merging edits without extra objects', () => {
  const result = selectionRun('selection[1].move(10, -5).rotate(15); selection[1].scale(2).opacity(.45)');
  assert.equal(result.length, 1);
  assert.deepEqual(result[0], {
    ...selectedItems[1],
    id: 1,
    kind: 'selected',
    x: 130,
    y: 71,
    rotation: 15,
    scale: 2,
    opacity: 0.45,
  });
  assert.equal(selectedItems[1].x, 120);
});
test('selection properties use original geometry even when mixing edits with new shapes', () => {
  const out = selectionRun(
    'repeat(selection.length){selection[i].position(cx,cy).rotate(i*15) circle(selection[i].x,selection[i].y,selection[i].width/2)}',
  );
  assert.deepEqual(
    out.map((item) => item.x),
    [400, 30, 400, 120],
  );
  assert.equal(out[2].rotation, 15);
  assert.equal(out[3].radius, 7.5);
});
test('invalid selection actions fail before applying', () => {
  for (const src of [
    'selection[2].rotate(10)',
    'selection[0].scale(-1)',
    'selection[0].opacity(2)',
    'selection[0].delete()',
    'selection[0].move(0,0) radial(2)',
  ])
    assert.throws(() => selectionRun(src));
});
test('gallery generates expected shapes with repeatable seeds', () => {
  const samples = studio.examples.map(([_, s]) => run(s));
  assert.deepEqual(
    samples.map((a) => a.length),
    [210, 90, 120, 200],
  );
  for (const group of samples)
    for (const item of group) {
      assert.ok(Number.isFinite(item.x + item.y));
      assert.ok(item.fill.every((c) => c >= 0 && c <= 255));
    }
  assert.deepEqual(samples[2], run(studio.examples[2][1]));
  assert.notDeepEqual(samples[2], run(studio.examples[2][1], 43));
  assert.notDeepEqual(samples[0], run(studio.examples[0][1], 42, { angle: 125 }));
});
test('custom code accepts a trailing comma, comments, hex fills and normalized indices', () => {
  const out = run('repeat(3, i => { // sample\n circle({x:cx, y:h*t, radius:1+i, fill:#ffe000,}) })');
  assert.deepEqual(
    out.map((s) => s.y),
    [0, 300, 600],
  );
  assert.deepEqual(out[0].fill, [255, 224, 0]);
});
test('bad syntax, excessive work and unknown functions stop before drawing', () => {
  for (const bad of [
    'repeat(1001, i => {circle({x:1,y:1,radius:1})})',
    'repeat(1,i=>{rect({x:1})})',
    'const a=slider(10,1,3) repeat(1,i=>{})',
    'while(true){}',
    'require("fs")',
    'repeat(1,i=>{circle({x:0,y:0,radius:1/0})})',
  ])
    assert.throws(() => run(bad));
  for (const bad of [
    'x.constructor',
    'i=1',
    'Math.sin(1)',
    'sqrt(-1)',
    '1%0',
    'random(1)',
    'foo',
    '('.repeat(40) + '1' + ')'.repeat(40),
  ])
    assert.throws(() => selectionRun('selection[0].rotate(' + bad + ')'));
});
test('expression math and selection presets run in the sketch language', () => {
  const calc = (source) => selectionRun('selection[0].rotate(' + source + ')')[0].rotation;
  assert.equal(calc('2+3*4^2'), 50);
  assert.equal(calc('2^3^2'), 512);
  assert.equal(calc('clamp(lerp(2,8,.5),1,4)'), 4);
  for (const [, src] of studio.selectionExamples) {
    assert.equal(selectionRun(src).length, 2);
    assert.equal(selectionRun(src, selectedItems.slice(0, 1)).length, 1);
  }
});
test('studio lessons, seeded noise and nested loops', () => {
  const [starter, field, silk] = studio.lessons.map(([, src]) => run(src));
  assert.deepEqual([starter.length, field.length, silk.length], [12, 216, 48]);
  assert.deepEqual(starter[0].stroke, [34, 68, 51]);
  assert.deepEqual(field[0].fill.to, [153, 255, 102]);
  assert.deepEqual(field, run(studio.lessons[1][1]));
  assert.notDeepEqual(field, run(studio.lessons[1][1], 43));
  assert.equal(silk[0].kind, 'bezier');
  assert.equal(run('repeat(2){repeat(2){repeat(3){circle(i,j,k+1)}}}').length, 12);
});
test('repairs preserve comments, quoted colors and surrounding lines', () => {
  for (const [wrong, right] of [
    ['cricle(cx,cy,1)', 'circle(cx,cy,1)'],
    ['circle(cx cy,1)', 'circle(cx, cy,1)'],
    ['circle({x:1,y:2,raduis:3})', 'circle({x:1,y:2,radius:3})'],
    ['circle({x:1,y:2,fill:"#99ff66" radius:3})', 'circle({x:1,y:2,fill:"#99ff66", radius:3})'],
  ]) {
    const wrap = (s) => 'repeat(2){ // č\n  ' + s + '\n}';
    assert.throws(
      () => run(wrap(wrong)),
      (e) => {
        assert.equal(e.line, 2);
        assert.equal(e.column, e.offset - wrap('').indexOf('\n'));
        assert.deepEqual(studio.repair(wrap(wrong), e.edit), wrap(right));
        return true;
      },
    );
  }
  const pretty = studio.indent('repeat(2){ // }\ncircle(cx,cy,1)\n}');
  assert.equal(pretty, 'repeat(2){ // }\n  circle(cx,cy,1)\n}');
});
test('sketch language rejects recursive functions, excessive work and arbitrary calls', () => {
  for (const code of [
    'fn bad(x)=bad(x) repeat(1){circle(cx,cy,1)}',
    'repeat(50){repeat(21){circle(i,j,1)}}',
    'repeat(1){circle(cx,cy,1).constructor(1)}',
    'repeat(1){circle(cx,cy,1).opacity(2)}',
    'repeat(2){repeat(2){repeat(2){repeat(2){circle(cx,cy,1)}}}}',
  ])
    assert.throws(() => run(code));
});

test('Studio 3 gallery is deterministic and timeline changes geometry', () => {
  const gallery = studio.studioExamples.slice(0, 10);
  for (const [, src] of gallery) assert.deepEqual(run(src), run(src));
  const orbit = studio.sketch(gallery[0][1]);
  assert.notDeepEqual(orbit.run(800, 600, 42, { turns: 3 }, { time: 0.25 }), run(gallery[0][1]));
  assert.equal(run(gallery[7][1]).length, 80);
  assert.equal(run(gallery[8][1]).length, 180);
  assert.throws(() => run('repeat(501) { circle(i,cy,1) }\nradial(2)'), /1,000/);
});

test('reject invalid imported assets and slider values', () => {
  const base = { code: studio.studioExamples[0][1], seed: 1, values: [0, 50, 100] };
  assert.ok(studio.validState(base));
  for (const extra of [
    { sources: [null] },
    { time: -1 },
    { values: [101, 2, 3] },
    { image: { w: 1, h: 1, rgb: [200, 200] } },
  ])
    assert.equal(studio.validState({ ...base, ...extra }), false);
});

test('Procedural Transform repeats the selected set with absolute offsets and independent progress', () => {
  const src = readFileSync(new URL('../scripts/ProceduralTransform.js', import.meta.url), 'utf8');
  const sequence = Function(
    'Transform',
    'calculateObjectTransform',
    'sortSourceItems',
    src.slice(src.indexOf('function transformSequence('), src.indexOf('function renderLivePreview(')) +
      'return transformSequence;',
  )(
    { createTranslate: (x, y) => ({ multiply: (value) => [x, y, ...value] }) },
    (i, n) => [i, n],
    (items) => items,
  );
  const items = ['a', 'b'];
  assert.deepEqual(
    sequence(items, { copies: 0 }).map((e) => e.transform),
    [
      [0, 2],
      [1, 2],
    ],
  );
  const rows = sequence(items, { copies: 2, stepX: -20, stepY: 5 });
  assert.deepEqual(
    rows.map((e) => e.item),
    ['a', 'b', 'a', 'b', 'a', 'b'],
  );
  assert.deepEqual(rows[3].transform, [-20, 5, 1, 3]);
  assert.deepEqual(rows[5].transform, [-40, 10, 2, 3]);
  assert.ok(!src.includes('runStudio('));
});
