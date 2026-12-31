// name: Design DNA
// version: 1.0.0
// author: JiriKrblich
// description: Extract a visual style sheet from colors, type, corners, strokes and recurring layout intervals.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    { UnitType } = require('/units');
  const { DocumentCommand: C, AddChildNodesCommandBuilder: Add } = require('/commands');
  const { Selection } = require('/selections'),
    { Rectangle } = require('/geometry');
  const title = 'Design DNA',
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

    const { ShapeNodeDefinition, ArtTextNodeDefinition } = require('/nodes'),
      { ShapeRectangle } = require('/shapes');
    function solid(rgb, alpha = 255) {
      const [r, g, b] = rgb;
      return require('/fills').FillDescriptor.createSolid(
        require('/colours').Colour.createRGBA8({ r, g, b, alpha }),
      );
    }
    function rect(builder, x, y, w, h, color, alpha) {
      builder.addNode(
        ShapeNodeDefinition.create(
          ShapeRectangle.create(),
          new Rectangle(x, y, w, h),
          solid(color, alpha),
        ),
      );
    }
    function label(builder, x, y, text, size, color) {
      const sb = require('/storybuilder').StoryBuilder.create();
      sb.setToArtisticTextDefaultStyle(doc.dpi, doc.format);
      const att = sb.glyphAtts.clone();
      att.height = size;
      att.brushFill = solid(color);
      sb.setGlyphAtts(att);
      sb.addText(text);
      builder.addNode(ArtTextNodeDefinition.createFromStoryBuilder({ x, y }, sb));
    }
    const colors = new Map(),
      types = new Map(),
      weights = new Map(),
      corners = new Map(),
      gaps = new Map(),
      steps = new Map();
    const add = (m, key, count = 1) => m.set(key, (m.get(key) || 0) + count);
    const fmt = (x) => String(Math.round(x * 10) / 10);
    const rank = (m) => [...m].sort((a, b) => b[1] - a[1]);
    function swatch(fill) {
      const rgba = fill?.fill?.colour?.rgba8;
      if (rgba)
        add(
          colors,
          '#' +
            [rgba.r, rgba.g, rgba.b]
              .map((n) => n.toString(16).padStart(2, '0'))
              .join('')
              .toUpperCase(),
        );
    }
    let total = 0,
      samples = 0;
    function scan(layers) {
      const boxes = [];
      for (const n of layers) {
        if (n.isVisible === false) continue;
        if (++total > 5000) fail('Select fewer than 5000 layers.');
        const b = box(n);
        boxes.push(b);
        if (n.hasBrushFill) swatch(n.brushFillDescriptor);
        if (n.hasPenFill && n.lineWeight > 0 && n.isLineStyleVisible) {
          add(weights, fmt(n.lineWeight) + ' px');
          swatch(n.penFillDescriptor);
        }
        if (n.shape?.topLeft)
          for (const corner of [
            n.shape.topLeft,
            n.shape.topRight,
            n.shape.bottomLeft,
            n.shape.bottomRight,
          ]) {
            if (corner.radius > 0)
              add(corners, fmt(corner.radius) + (n.shape.absoluteSizes ? ' px' : ' relative'));
          }
        if (n.storyInterface) {
          const { story, storyRange: r } = n.storyInterface;
          const end = r.begin + Array.from(story.getText(r.begin, r.end - r.begin)).length;
          let last = '';
          for (let i = r.begin; i < Math.min(end, r.end) && samples < 30000; i++, samples++) {
            const a = story.getGlyphAtts(i),
              key = a.font.postscriptName + ' · ' + fmt((a.height * 72) / doc.dpi) + ' pt';
            if (key !== last) {
              add(types, key);
              last = key;
            }
            swatch(a.brushFill);
          }
        }
        if (n.children?.length) scan(Array.from(n.children));
      }
      // Nearest right and lower neighbors with overlapping projections.
      for (const a of boxes)
        for (const vertical of [false, true]) {
          let min = Infinity;
          for (const b of boxes) {
            if (a === b) continue;
            const overlap = vertical
              ? Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
              : Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            const gap = vertical ? b.y - a.y - a.h : b.x - a.x - a.w;
            if (overlap > 0 && gap > 0.49) min = Math.min(gap, min);
          }
          if (Number.isFinite(min)) {
            add(gaps, fmt(min) + ' px');
            for (const grid of [4, 6, 8, 10, 12, 16, 24, 32])
              if (Math.abs(min - Math.round(min / grid) * grid) < 0.25) add(steps, grid);
          }
        }
    }
    scan(nodes.length ? nodes : Array.from(spread.children));
    if (!total) fail('Select objects or open a populated spread.');
    const unit = rank(steps).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const grid =
      unit && unit[1] >= 2 ? unit[0] + ' px · ' + unit[1] + ' matches' : 'No repeating interval';
    const sections = [
      ['Solid colors', colors],
      ['Type styles', types],
      ['Stroke widths', weights],
      ['Corner radii', corners],
      ['Spacing', gaps],
    ];
    note(g, total + ' layers · ' + (nodes.length ? 'Selection' : 'Current spread') + ' · RGB preview');
    for (const [name, map] of sections)
      note(
        g,
        name +
          '   ' +
          (rank(map)
            .slice(0, 3)
            .map((p) => p[0])
            .join('   /   ') || '—'),
      );
    note(g, 'Grid estimate   ' + grid + (samples === 30000 ? ' · First 30,000 characters sampled' : ''));
    const size = num(g, 'Entries per category', 6, 3, 12);
    const output = g.addSwitch('Create editable style sheet', true);
    if (!ok()) return;
    console.log(
      JSON.stringify({ grid, ...Object.fromEntries(sections.map(([name, m]) => [name, rank(m)])) }),
    );
    if (!output.value) return;
    const count = Math.round(size.value);
    createBoards(() => {
      const board = newBoard('Design DNA', beside(), 0, 820, 320 + count * 72),
        x = box(board).x;
      const builder = Add.create();
      builder.setInsertionTarget(board);
      const ink = [30, 34, 41],
        mute = [77, 87, 104];
      label(builder, x + 36, 54, 'Design DNA', 32, ink);
      label(builder, x + 36, 88, total + ' layers     /     Grid estimate   ' + grid, 15, mute);
      const palette = rank(colors).slice(0, count);
      palette.forEach(([hex], i) => {
        const xx = x + 36 + (i * 748) / count;
        rect(
          builder,
          xx,
          116,
          748 / count - 8,
          56,
          hex
            .slice(1)
            .match(/../g)
            .map((s) => parseInt(s, 16)),
        );
        label(builder, xx, 192, hex, Math.min(14, 86 / count + 3), ink);
      });
      sections.slice(1).forEach(([name, map], i) => {
        const xx = x + 36 + (i % 2) * 410,
          yy = 244 + Math.floor(i / 2) * (48 + count * 36);
        label(builder, xx, yy, name, 19, ink);
        rank(map)
          .slice(0, count)
          .forEach(([key, n], j) =>
            label(builder, xx, yy + 32 + j * 36, key.slice(0, 42) + '   × ' + n, 13, mute),
          );
      });
      doc.executeCommand(builder.createCommand(false));
      return [board];
    });
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
