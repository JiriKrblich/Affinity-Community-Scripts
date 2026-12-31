// name: Optical Logo Master
// version: 1.0.0
// author: JiriKrblich
// description: Build small-size vector masters with adjustable weight, counter opening and detail reduction.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    { UnitType } = require('/units');
  const { DocumentCommand: C, AddChildNodesCommandBuilder: Add } = require('/commands');
  const { Selection } = require('/selections'),
    { Rectangle } = require('/geometry');
  const title = 'Optical Logo Master',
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

    // Flatten cubic segments in spread coordinates with a bounded chord error.
    function paths(n, tol, strict = false) {
      const out = [],
        ci = n.curvesInterface;
      if (!ci) {
        for (const child of n.children || [])
          if (child.isVisible !== false) out.push(...paths(child, tol, strict));
        return out;
      }
      const pp = ci.polyPolyCurves;
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      for (let i = 0; i < pp.polyCurveCount; i++) {
        const poly = pp.getTransformedPolyCurve(i);
        poly.transform(n.baseToSpreadTransform);
        for (const curve of poly.curves) {
          if (strict && !curve.isClosed) fail('Close all vector paths first.');
          const pts = [];
          function flat(a, b, c, d, depth) {
            const dx = d.x - a.x,
              dy = d.y - a.y,
              len = Math.hypot(dx, dy);
            const dist = (p) =>
              len
                ? Math.abs(dx * (p.y - a.y) - dy * (p.x - a.x)) / len
                : Math.hypot(p.x - a.x, p.y - a.y);
            if (depth >= 10 || Math.max(dist(b), dist(c)) <= tol) {
              pts.push({ x: a.x, y: a.y });
              return;
            }
            const ab = mid(a, b),
              bc = mid(b, c),
              cd = mid(c, d),
              l = mid(ab, bc),
              r = mid(bc, cd),
              m = mid(l, r);
            flat(a, ab, l, m, depth + 1);
            flat(m, r, cd, d, depth + 1);
          }
          for (const s of curve.beziers) flat(s.start, s.c1, s.c2, s.end, 0);
          if (curve.isClosed && pts.length >= 3) out.push(pts);
        }
      }
      return out;
    }
    if (!nodes.length) fail('Select a filled vector logo or group.');
    const { CurveBuilder, PolyCurve } = require('/geometry'),
      { PolyCurveNodeDefinition } = require('/nodes'),
      { FillDescriptor } = require('/fills'),
      { LineStyleDescriptor } = require('/linestyle');
    const bounds = union(nodes.map(box)),
      extent = Math.max(bounds.w, bounds.h);
    if (!extent) fail('Empty artwork.');
    const sizes = g.addTextBox('Sizes (px)', '16, 24, 32, 48, 64, 128');
    const weight = num(g, 'Outer weight at 16 px (× 0.01 px)', 24, 0, 80);
    const open = num(g, 'Open counters at 16 px (× 0.01 px)', 18, 0, 80);
    const simplify = num(g, 'Detail tolerance (× 0.01 px)', 10, 1, 45);
    const pad = num(g, 'Inset (%)', 8, 3, 25);
    note(
      g,
      'For flat, solid vector artwork. Expand strokes and convert text first. Review sharp corners at 100%.',
    );
    if (!ok()) return;
    const values = [...new Set(sizes.text.split(',').map(Number))];
    if (values.length > 10 || values.some((v) => !Number.isInteger(v) || v < 12 || v > 1024))
      fail('Enter up to ten integer sizes from 12 to 1024.');
    const shapes = [];
    function collect(n) {
      if (n.isVisible === false) return;
      if (n.isGroupNode) {
        for (const c of n.children) collect(c);
        return;
      }
      const fill = n.brushFillDescriptor;
      if (
        n.storyInterface ||
        !fill?.fill?.colour ||
        (n.isLineStyleVisible && n.lineWeight > 0) ||
        n.children?.length
      )
        fail('Use solid, closed vectors without strokes, masks or text.');
      const loops = paths(n, (extent / Math.max(...values)) * 0.03, true);
      if (!loops.length) fail('A layer has no closed outline.');
      shapes.push({ fill, loops });
    }
    nodes.forEach(collect);
    if (!shapes.length) fail('No visible artwork.');
    function inside(p, loop) {
      let hit = false;
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[i],
          b = loop[j];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
      }
      return hit;
    }
    const area = (pts) =>
      pts.reduce((sum, a, i) => {
        const b = pts[(i + 1) % pts.length];
        return sum + a.x * b.y - b.x * a.y;
      }, 0);
    function reduce(points, tolerance) {
      // Remove near-collinear points while retaining sharp turns.
      let p = points;
      for (let pass = 0; pass < 8 && p.length > 3; pass++) {
        const next = [];
        for (let i = 0; i < p.length; i++) {
          const a = p[(i + p.length - 1) % p.length],
            b = p[i],
            c = p[(i + 1) % p.length];
          const x = c.x - a.x,
            y = c.y - a.y,
            l = Math.hypot(x, y);
          const err = l ? Math.abs(x * (a.y - b.y) - y * (a.x - b.x)) / l : Infinity;
          if (i % 2 && err < tolerance && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) >= 0)
            continue;
          next.push(b);
        }
        if (next.length < 3 || next.length === p.length) break;
        p = next;
      }
      return p;
    }
    function offset(p, r) {
      const sign = Math.sign(area(p));
      function normal(a, b) {
        const x = b.x - a.x,
          y = b.y - a.y,
          d = Math.hypot(x, y) || 1;
        return { x: (sign * y) / d, y: (-sign * x) / d };
      }
      return p.map((a, i) => {
        const u = normal(p[(i + p.length - 1) % p.length], a),
          v = normal(a, p[(i + 1) % p.length]);
        const k = r / Math.max(0.5, 1 + u.x * v.x + u.y * v.y);
        return { x: a.x + k * (u.x + v.x), y: a.y + k * (u.y + v.y) };
      });
    }
    let x = beside();
    createBoards(() =>
      values.map((size) => {
        const scale = (size * (1 - (2 * pad.value) / 100)) / extent,
          amount = Math.min(1, 16 / size);
        const ab = newBoard('Optical · ' + size + ' px', x, 0, size, size),
          b = box(ab);
        const builder = Add.create();
        builder.setInsertionTarget(ab);
        for (const { loops, fill } of shapes) {
          const poly = PolyCurve.create();
          for (const path of loops) {
            const depth = loops.filter((other) => other !== path && inside(path[0], other)).length;
            const base = path.map((p) => ({
              x: b.cx + (p.x - bounds.x - bounds.w / 2) * scale,
              y: b.cy + (p.y - bounds.y - bounds.h / 2) * scale,
            }));
            const pts = reduce(base, simplify.value / 100);
            // Outer edges and negative counters expand independently. Limit thin details.
            const width = Math.min(
              Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)),
              Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)),
            );
            const adjusted = offset(
              pts,
              Math.min(
                width * 0.15,
                (size * pad.value) / 210,
                ((depth % 2 ? open : weight).value * amount) / 100,
              ),
            );
            const curve = CurveBuilder.create().beginXY(adjusted[0].x, adjusted[0].y);
            for (const p of adjusted.slice(1)) curve.lineToXY(p.x, p.y);
            poly.addCurve(curve.close().createCurve());
          }
          const none = FillDescriptor.createNone();
          builder.addNode(
            PolyCurveNodeDefinition.create(poly, fill, none, LineStyleDescriptor.createDefault(0), none),
          );
        }
        doc.executeCommand(builder.createCommand(false));
        x += size + 32;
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
