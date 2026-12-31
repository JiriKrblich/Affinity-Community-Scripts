// name: Smart Negative Space
// version: 1.0.0
// author: JiriKrblich
// description: Inspect optical gaps between selected silhouettes and preview balanced spacing.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    { UnitType } = require('/units');
  const {
    DocumentCommand: C,
    CompoundCommandBuilder: Batch,
    AddChildNodesCommandBuilder: Add,
  } = require('/commands');
  const { Selection } = require('/selections'),
    { Transform, Rectangle } = require('/geometry');
  const title = 'Smart Negative Space',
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
    // Temporary commands never enter the undo history. Rebuild from clean bounds.
    function preview(fields, build) {
      const live = g.addSwitch('Live preview', true),
        info = note(g, '');
      let active = false,
        busy = false;
      function clear() {
        if (active) {
          doc.executeCommand(C.createClearPreviews());
          active = false;
        }
      }
      function refresh() {
        if (busy) return;
        busy = true;
        try {
          clear();
          const plan = build();
          info.text = plan.label;
          if (live.value && plan.cmd) {
            active = true;
            doc.executeCommand(plan.cmd, true);
          }
        } catch (e) {
          clear();
          info.text = String(e.message || e);
        } finally {
          busy = false;
        }
      }
      for (const f of fields.concat(live)) f.onValueChangedHandler = refresh;
      let apply = false;
      try {
        refresh();
        apply = ok();
      } finally {
        busy = true;
        clear();
      }
      if (apply) {
        const plan = build();
        if (plan.cmd) doc.executeCommand(plan.cmd);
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
    if (
      nodes.length < 2 ||
      nodes.length > 60 ||
      nodes.some((n) => n.isLocked || n.artboardInterface?.isArtboardEnabled)
    )
      fail('Select 2–60 unlocked shapes or groups.');
    const axis = g.addComboBox('Direction', ['Horizontal', 'Vertical'], 0);
    const mode = g.addComboBox(
      'On OK',
      ['Create gap map', 'Balance between endpoints', 'Set optical gap'],
      0,
    );
    const distance = num(g, 'Optical gap (px)', 24, 0, 2000);
    const weight = num(g, 'Silhouette influence (%)', 85, 0, 100);
    const data = nodes.map((n) => ({ n, b: box(n), loops: paths(n, 0.5) }));
    note(
      g,
      'Blue is wider than average, orange tighter. Red marks overlap. The map adds editable layers.',
    );
    preview([axis, mode, distance, weight], () => {
      const v = axis.selectedIndex === 1,
        action = mode.selectedIndex;
      distance.isEnabled = action === 2;
      const group = data
        .map(({ n, b, loops }) => ({
          n,
          x: v ? b.y : b.x,
          y: v ? b.x : b.y,
          w: v ? b.h : b.w,
          h: v ? b.w : b.h,
          loops,
        }))
        .sort((a, b) => a.x - b.x);
      function edge(o, t, right) {
        let value = right ? -Infinity : Infinity;
        for (const loop of o.loops)
          for (let i = 0; i < loop.length; i++) {
            const a = loop[i],
              b = loop[(i + 1) % loop.length],
              y = v ? a.x : a.y,
              z = v ? b.x : b.y;
            if (y > t === z > t) continue;
            const x = (v ? a.y : a.x) + ((t - y) / (z - y)) * (v ? b.y - a.y : b.x - a.x);
            value = right ? Math.max(value, x) : Math.min(value, x);
          }
        return o.loops.length ? value : o.x + (right ? o.w : 0);
      }
      const gaps = [];
      for (let i = 1; i < group.length; i++) {
        const a = group[i - 1],
          b = group[i],
          lo = Math.max(a.y, b.y),
          hi = Math.min(a.y + a.h, b.y + b.h);
        if (hi <= lo) fail('Align the objects into a row or column first.');
        const samples = [];
        for (let k = 0; k < 41; k++) {
          const t = lo + ((hi - lo) * (k + 0.5)) / 41,
            l = edge(a, t, true),
            r = edge(b, t, false);
          if (Number.isFinite(l + r)) samples.push({ l, r, t, d: r - l });
        }
        if (!samples.length) fail('No shared silhouette on this axis.');
        samples.sort((a, b) => a.d - b.d);
        const mid = samples[Math.floor(samples.length / 2)],
          base = b.x - a.x - a.w;
        gaps.push({ ...mid, value: base + ((mid.d - base) * weight.value) / 100, min: samples[0].d });
      }
      const mean = gaps.reduce((s, p) => s + p.value, 0) / gaps.length;
      const summary =
        'Mean ' +
        mean.toFixed(1) +
        ' px · ' +
        gaps
          .slice(0, 7)
          .map((p) => p.value.toFixed(1))
          .join(' / ') +
        (gaps.length > 7 ? ' …' : '');
      if (!action) {
        const builder = Add.create();
        builder.setInsertionTarget(spread);
        for (const p of gaps) {
          const c = p.min < 0 ? [225, 55, 75] : p.value < mean ? [245, 145, 35] : [45, 141, 248],
            start = Math.min(p.l, p.r),
            w = Math.max(1, Math.abs(p.d)),
            t = p.t;
          rect(builder, v ? t - 2 : start, v ? start : t - 2, v ? 4 : w, v ? w : 4, c, 205);
          label(builder, v ? t + 5 : start, v ? start : t - 6, p.value.toFixed(1), 11, c);
        }
        return { cmd: builder.createCommand(false), label: summary };
      }
      if (action === 1 && group.length < 3) fail('Balance needs at least three objects.');
      const batch = Batch.create();
      let shift = 0;
      for (let i = 1; i < group.length - (action === 1 ? 1 : 0); i++) {
        shift += (action === 1 ? mean : distance.value) - gaps[i - 1].value;
        batch.addCommand(
          C.createTransform(
            group[i].n.selfSelection,
            Transform.createTranslate(v ? 0 : shift, v ? shift : 0),
          ),
        );
      }
      return { cmd: batch.createCommand(), label: summary };
    });
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
