import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const script = readFileSync(new URL('../scripts/pdf-review-import.js', import.meta.url), 'utf8');
const sandbox = {};
runInNewContext(
  script.split('// ENTRY_POINT')[0] + 'globalThis.api={extract,targets,transfer,chooseReadablePDF};})();',
  sandbox,
);
const { extract, targets } = sandbox.api;
const data = readFileSync(new URL('./fixtures/pdf-review.pdf', import.meta.url));
test('compressed object streams, Unicode, linked reply, no link pins', () => {
  const { pages } = extract(data);
  assert.deepEqual(
    Array.from(pages, (p) => p.notes.length),
    [1, 2, 2],
  );
  const note = pages[0].notes[0];
  assert.equal(note.author, 'Jiří');
  assert.equal(note.contents, 'Zvětšit nadpis o 2 body.');
  assert.equal(note.replies[0].contents, 'Hotovo, díky.');
  assert.deepEqual(Array.from(note.pin), [0.25, 0.25]);
  assert.equal(pages[1].notes[0].marks[0].length, 4);
  assert.equal(pages[2].notes[0].marks[0].length, 3);
  assert.deepEqual(Array.from(pages[2].notes[0].pin), [1 / 6, 0.25]);
});
test('classic PDF, inherited MediaBox and rotated coordinates', () => {
  for (const [angle, expected] of [
    [0, [0.25, 0.8]],
    [90, [0.2, 0.25]],
    [180, [0.75, 0.2]],
    [270, [0.8, 0.75]],
  ]) {
    const content = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] /MediaBox [10 10 410 610] /Rotate ${angle} >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Annots [<< /Subtype /Text /Rect [100 120 120 140] /Contents (Review) >>] >> endobj
trailer << /Root 1 0 R >>
%%EOF`;
    assert.deepEqual(Array.from(extract(Buffer.from(content)).pages[0].notes[0].pin), expected);
  }
});
test('page and artboard placement uses spread coordinates', () => {
  const spread = { baseBox: { x: 10, y: 15, width: 800, height: 600 }, firstPageIndex: 1, pageCount: 2 };
  const board = { description: 'Back', node: {}, spreadBaseBox: { x: -800, y: 90, width: 300, height: 500 } };
  const result = targets({ spreads: [spread, { artboardCount: 1, artboards: [board] }] });
  assert.equal(result[1].box.x, 410);
  assert.equal(result[1].label, 'Page 3');
  assert.equal(result[2].node, board.node);
  assert.equal(result[2].box.x, -800);
});
test('invalid input fails before document access', () =>
  assert.throws(() => extract(Buffer.from('not a PDF')), /Select a PDF/));
const { transfer } = sandbox.api;
const prior = {
  page: 1,
  kind: 'Text',
  author: 'Jiří',
  body: 'Přesunout výš. ↳ Eva — Ok',
  pin: [0.4, 0.2],
  state: 'Resolved',
};
const fresh = () => ({ kind: 'Text', author: 'Jiří', contents: 'Přesunout výš.', pin: [0.4, 0.2] });
test('stable PDF annotation ID survives edits and page changes', () => {
  const n = { ...fresh(), uid: 'a', contents: 'Different text', pin: [0.7, 0.1] };
  assert.equal(transfer([{ ...prior, uid: 'a' }], [{ index: 3, notes: [n] }]), 1);
  assert.equal(n.state, 'Resolved');
});
test('unambiguous fallback tolerates line wrapping, replies and reordered notes', () => {
  const a = fresh(),
    b = { ...fresh(), pin: [0.8, 0.2] };
  const old = [
    { ...prior, body: 'Přesu\nnout výš. ↳ Eva — Ok' },
    { ...prior, pin: b.pin, state: 'In Progress' },
  ];
  assert.equal(transfer(old, [{ index: 0, notes: [b, a] }]), 2);
  assert.equal(b.state, 'In Progress');
  assert.equal(a.state, 'Resolved');
});
test('ambiguous matches, different PDF IDs and unrelated authors stay open', () => {
  const pages = (notes) => [{ index: 0, notes }];
  assert.equal(transfer([prior, prior], pages([fresh()])), 0);
  assert.equal(transfer([prior], pages([fresh(), fresh()])), 0);
  assert.equal(transfer([{ ...prior, uid: 'a' }], pages([{ ...fresh(), uid: 'b' }])), 0);
  assert.equal(transfer([prior], pages([{ ...fresh(), author: 'Anna' }])), 0);
});

test('denied file access allows retry or cancellation, other errors still surface', () => {
  const paths = ['denied.pdf', null];
  const app = {
    chooseFile: () => paths.shift(),
    confirm: (message) => { assert.match(message, /Desktop/); return true; },
  };
  const denied = { create() { throw Error('PERMISSION_DENIED'); } };
  assert.equal(sandbox.api.chooseReadablePDF(app, denied), null);
  assert.equal(paths.length, 0);
  paths.push('denied.pdf', 'missing.pdf');
  app.confirm = () => false;
  assert.equal(sandbox.api.chooseReadablePDF(app, denied), null);
  assert.throws(() => sandbox.api.chooseReadablePDF(app, {
    create() { throw Error('NO_SUCH_FILE_OR_DIRECTORY'); },
  }), /NO_SUCH_FILE_OR_DIRECTORY/);
});
