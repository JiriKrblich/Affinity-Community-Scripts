// name: Responsive Layout
// version: 1.0.0
// author: JiriKrblich
// description: Adapt an artboard or a selection to new formats with edge anchors, priority and editable copies.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    { UnitType } = require('/units');
  const { DocumentCommand: C } = require('/commands');
  const { Selection } = require('/selections'),
    { Transform, Rectangle } = require('/geometry');
  const title = 'Responsive Layout',
    doc = Document.current;
  const fail = (message) => {
    throw Error(message);
  };
  function num(g, label, v, min, max) {
    const field = g.addUnitValueEditor(label, UnitType.Number, UnitType.Number, v, min, max);
    field.showPopupSlider = true;
    return field;
  }
  function note(g, text) {
    const t = g.addStaticText('', text);
    t.isFullWidth = true;
    return t;
  }
  function box(n) {
    const b = n.getSpreadBaseBox(false);
    return { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
  }
  function union(rects) {
    const x = Math.min(...rects.map((b) => b.x)),
      y = Math.min(...rects.map((b) => b.y));
    return {
      x,
      y,
      w: Math.max(...rects.map((b) => b.x + b.w)) - x,
      h: Math.max(...rects.map((b) => b.y + b.h)) - y,
    };
  }
  function main() {
    if (!doc) fail('Open a document first.');
    const spread = doc.currentSpread,
      sel = doc.selection;
    const nodes = Array.from({ length: sel.length }, (_, i) => sel.at(i).node);
    const dlg = Dialog.create(title);
    dlg.initialWidth = 470;
    const column = dlg.addColumn(),
      g = column.addGroup('Settings');
    const ok = () => dlg.runModal().value === DialogResult.Ok.value;
    if (!doc.artboards.length)
      note(g, 'This converts the page to an Original artboard. Work on a copy.');
    function newBoard(label, x, y, w, h) {
      const shape = require('/nodes').ShapeNodeDefinition.createDefault();
      shape.shape = require('/shapes').ShapeRectangle.create();
      shape.setBoundingRectangle(new Rectangle(Math.ceil(x), Math.round(y), w, h));
      shape.userDescription = label;
      const cmd = C.createAddArtboard(shape);
      doc.executeCommand(cmd);
      const ab = cmd.newNodes.find((n) => n.artboardInterface?.isArtboardEnabled);
      if (!ab) fail('Could not create an artboard.');
      return ab;
    }
    function beside() {
      const all = Array.from(spread.children).map(box);
      return (
        Math.ceil(
          Math.max(doc.artboards.length ? 0 : spread.spreadBaseBox.width, ...all.map((b) => b.x + b.w)),
        ) + 64
      );
    }
    function createBoards(build) {
      if (doc.spreads.length > 1) fail('Use a single-spread document for new artboards.');
      const pos = doc.history.position;
      try {
        if (!doc.artboards.length) {
          const old = Array.from(spread.children);
          const area = spread.spreadBaseBox;
          if (old.some((n) => n.isLocked))
            fail('The original page has locked layers. Use a copy with unlocked layers.');
          const original = newBoard('Original', 0, 0, area.width, area.height);
          const { NodeMoveType, NodeChildType } = require('affinity:dom');
          if (old.length)
            doc.executeCommand(
              C.createMoveNodes(
                Selection.create(doc, old),
                original,
                NodeMoveType.Inside,
                NodeChildType.Main,
              ),
            );
        }
        const boards = build();
        doc.selection = boards;
      } catch (e) {
        if (doc.history.position > pos) doc.history.position = pos;
        throw e;
      }
    }
    const source = nodes.length === 1 && nodes[0].artboardInterface?.isArtboardEnabled ? nodes[0] : null;
    const content = source ? Array.from(source.children) : nodes;
    if (
      !content.length ||
      content.length > 150 ||
      content.some((n) => n.isLocked || n.artboardInterface?.isArtboardEnabled)
    )
      fail('Select one populated artboard or up to 150 unlocked layers.');
    const items = content.map((n) => ({ n, b: box(n) }));
    const bounds = source ? box(source) : union(items.map((o) => o.b));
    if (!(bounds.w > 0 && bounds.h > 0)) fail('Select artwork with non-zero width and height.');
    const list = g.addTextBox('Formats (px)', '1080x1080, 1080x1920, 1920x1080');
    const hero = g.addComboBox(
      'Priority',
      [
        'None',
        ...items.map((o, i) => i + 1 + ' · ' + (o.n.userDescription || o.n.description || 'Layer')),
      ],
      0,
    );
    const boost = num(g, 'Priority scale (%)', 115, 50, 200);
    const margin = num(g, 'Inset (px)', 32, 0, 500);
    const layout = g.addComboBox(
      'Position',
      ['Anchor to nearest edge', 'Proportional centers', 'Fit as a group'],
      0,
    );
    note(
      g,
      'Use up to six W×H pairs. Creates editable copies. Check overlapping artwork before export.',
    );
    if (!ok()) return;
    const formats = list.text.split(',').map((s) => {
      const match = s.trim().match(/^(\d+)\s*[x×]\s*(\d+)$/i);
      if (!match) fail('Use sizes such as 1200x625, 1080x1920.');
      return match.slice(1).map(Number);
    });
    const pad = margin.value;
    if (formats.length > 6 || formats.some((pair) => pair.some((v) => v <= 2 * pad || v > 16000)))
      fail('Each dimension must exceed twice the inset and be at most 16000 px.');
    const { NodeMoveType, NodeChildType } = require('affinity:dom');
    let x = beside();
    createBoards(() =>
      formats.map(([w, h]) => {
        const ab = newBoard('Layout · ' + w + ' × ' + h, x, bounds.y, w, h),
          target = box(ab);
        const W = w - 2 * pad,
          H = h - 2 * pad,
          k = Math.min(W / bounds.w, H / bounds.h);
        // Keep stacking order by bringing the bottom layers into the new board first.
        for (let i = items.length - 1; i >= 0; i--) {
          const { n, b } = items[i];
          const bg = source && b.w >= bounds.w * 0.99 && b.h >= bounds.h * 0.99;
          const scale = Math.min(
            W / (b.w || 1),
            H / (b.h || 1),
            k * (hero.selectedIndex === i + 1 ? boost.value / 100 : 1),
          );
          const sx = bg ? w / b.w : scale,
            sy = bg ? h / b.h : scale;
          function place(pos, size, extent, space) {
            const frac = pos / extent;
            let mid = frac * space;
            if (layout.selectedIndex === 2) mid = space / 2 + (pos - extent / 2) * k;
            else if (!layout.selectedIndex) {
              if (frac < 0.34) mid = pos * k;
              else if (frac > 0.66) mid = space - (extent - pos) * k;
            }
            return pad + Math.max((size * scale) / 2, Math.min(space - (size * scale) / 2, mid));
          }
          const cx = target.x + (bg ? w / 2 : place(b.cx - bounds.x, b.w, bounds.w, W));
          const cy = target.y + (bg ? h / 2 : place(b.cy - bounds.y, b.h, bounds.h, H));
          const current = box(n);
          const xf = Transform.createTranslate(cx, cy).multiply(
            Transform.createScale(sx, sy).multiply(Transform.createTranslate(-current.cx, -current.cy)),
          );
          const copy = n.duplicate(xf);
          if (!copy) fail('A layer cannot be duplicated.');
          doc.executeCommand(
            C.createMoveNodes(copy.selfSelection, ab, NodeMoveType.Inside, NodeChildType.Main),
          );
          if (!copy.parent.isSameNode(ab)) fail('Could not nest a copy.');
        }
        x += w + 64;
        return ab;
      }),
    );
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
