// name: Paper Cut
// version: 1.2.0
// author: JiriKrblich
// description: Trace transparency with irregular straight cuts and place editable paper behind a selection.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    {
      DocumentCommand: C,
      CompoundCommandBuilder: Batch,
      AddChildNodesCommandBuilder: Add,
    } = require('/commands'),
    { CurveBuilder, PolyCurve } = require('/geometry'),
    { FillDescriptor: F } = require('/fills'),
    { PolyCurveNodeDefinition } = require('/nodes'),
    { RGBA8 } = require('/colours'),
    { UnitType } = require('/units');
  const palettes = {
    Lagoon: ['102349', '12628c', '16a8a3', '89dcc1', 'fff3cd'],
    Sunset: ['42184e', 'a63762', 'ef624b', 'ffac50', 'fff0b6'],
    Forest: ['102936', '175550', '529768', 'bfda83', 'fffbdb'],
    Glacier: ['191747', '3543ad', '7c8aed', 'baebff', 'ffffff'],
    Ivory: ['928072', 'c8bbaa', 'e1d7ca', 'f3eadc', 'fffaf1'],
  };
  function paper(name, t) {
    const p = palettes[name],
      v = t * (p.length - 1),
      k = Math.min(p.length - 2, Math.floor(v));
    return [0, 2, 4].map((i) => {
      const at = (j) => parseInt(p[j].slice(i, i + 2), 16);
      return Math.round(at(k) + (at(k + 1) - at(k)) * (v - k));
    });
  }
  function scissors(doc, node) {
    const {
      NodeRenderingEngine: Engine,
      NodeRenderingEngineOptions: Options,
      RasterFormat,
    } = require('/rasterobject');
    const b = node.getSpreadBaseBox(false),
      long = Math.max(b.width, b.height);
    if (!(long > 0 && b.width > 0 && b.height > 0)) throw Error('Choose a visible object.');
    const options = Options.create();
    options.scale = 360 / long;
    options.isIsolatedRendering = true;
    options.drawBackground = false;
    options.clipToSpread = false;
    const buf = Engine.create(node, RasterFormat.RGBA8, options).createCompatibleBuffer(true);
    const w = buf.width,
      h = buf.height;
    if (!w || !h || w * h > 800000) throw Error('Cannot read this selection.');
    const pixels = new Uint8Array(buf.buffer);
    const dlg = Dialog.create('Paper Cut · Hand cut');
    dlg.initialWidth = 420;
    const g = dlg.addColumn().addGroup('Scissors');
    function slider(name, value, min, max) {
      const f = g.addUnitValueEditor(name, UnitType.Number, UnitType.Number, value, min, max);
      f.showPopupSlider = true;
      return f;
    }
    const margin = slider('Paper border (%)', 5, 1, 16),
      length = slider('Cut length', 42, 10, 95),
      simplify = slider('Simplification (%)', 0, 0, 100),
      rough = slider('Uneven edges (%)', 65, 0, 100),
      cutoff = slider('Alpha threshold (%)', 12, 1, 99),
      seed = slider('Seed', 17, 0, 9999);
    const colors = {
      Cream: [255, 244, 217],
      White: [255, 255, 255],
      Pink: [255, 153, 181],
      Yellow: [255, 209, 71],
      Black: [31, 30, 39],
    };
    const color = g.addComboBox('Paper', Object.keys(colors), 0),
      shadow = slider('Shadow (%)', 35, 0, 100),
      holes = g.addSwitch('Cut out inner holes', false),
      live = g.addSwitch('Live preview', true);
    const layered = node.curvesInterface?.polyCurve
      ? g.addSwitch('Open layered generator instead', false)
      : null;
    const note = g.addStaticText('', '');
    note.isFullWidth = true;
    const pad = 65,
      W = w + 2 * pad,
      H = h + 2 * pad;
    let cache, threshold;
    // Chamfer distance from the visible alpha mask, with room for an outside border.
    function distances() {
      if (cache && threshold === cutoff.value) return cache;
      const a = new Float32Array(W * H).fill(10000);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if (pixels[(y * w + x) * 4 + 3] >= cutoff.value * 2.55) a[(y + pad) * W + x + pad] = 0;
      for (let i = W + 1; i < a.length - W - 1; i++)
        a[i] = Math.min(a[i], a[i - 1] + 1, a[i - W] + 1, a[i - W - 1] + 1.414, a[i - W + 1] + 1.414);
      for (let i = a.length - W - 2; i > W; i--)
        a[i] = Math.min(a[i], a[i + 1] + 1, a[i + W] + 1, a[i + W - 1] + 1.414, a[i + W + 1] + 1.414);
      threshold = cutoff.value;
      cache = a;
      return a;
    }
    function contours() {
      const mask = distances(),
        r = margin.value * 3.6,
        edges = new Map();
      function edge(i, j) {
        if (!edges.has(i)) edges.set(i, []);
        edges.get(i).push(j);
      }
      for (let i = W; i < mask.length - W; i++)
        if (mask[i] <= r) {
          if (mask[i - W] > r) edge(i, i + 1);
          if (mask[i + 1] > r) edge(i + 1, i + 1 + W);
          if (mask[i + W] > r) edge(i + W + 1, i + W);
          if (mask[i - 1] > r) edge(i + W, i);
        }
      let state = Math.round(seed.value) + 1;
      function random() {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      }
      const rings = [];
      let total = 0;
      for (const start of edges.keys())
        while (edges.has(start)) {
          const points = [];
          let i = start,
            area = 0;
          do {
            const list = edges.get(i),
              j = list.pop();
            if (!list.length) edges.delete(i);
            const x = i % W,
              y = Math.floor(i / W);
            area += x * Math.floor(j / W) - y * (j % W);
            points.push([x, y]);
            i = j;
          } while (i !== start);
          if (Math.abs(area) < 24 || (!holes.value && area < 0)) continue;
          // Fit straight scissor strokes. Split long strokes and preserve sharp turns.
          const out = [],
            noise = rough.value / 100;
          function stroke(lo, hi) {
            const p = points[lo],
              q = points[hi % points.length],
              dx = q[0] - p[0],
              dy = q[1] - p[1],
              d = Math.hypot(dx, dy);
            let split = 0,
              max = Math.min(r * 0.81, length.value * 0.15) + 0.6;
            for (let j = lo + 1; j < hi; j++) {
              const x = points[j][0] - p[0],
                y = points[j][1] - p[1],
                err = Math.abs(x * dy - y * dx) / (d || 1);
              if (err > max) {
                split = j;
                max = err;
              }
            }
            if (hi - lo > 6 && (split || d > length.value * (1.15 + noise * random()))) {
              if (!split || split - lo < (hi - lo) * 0.08 || hi - split < (hi - lo) * 0.08)
                split = lo + Math.floor((hi - lo) * (0.5 + noise * (random() - 0.5) * 0.32));
              stroke(lo, split);
              stroke(split, hi);
              return;
            }
            const jitter = () => noise * (random() - 0.5) * Math.min(r * 0.88, d * 0.48);
            out.push([
              b.x + ((p[0] - pad + jitter()) * b.width) / w,
              b.y + ((p[1] - pad + jitter()) * b.height) / h,
            ]);
          }
          const mid = Math.floor(points.length / 2);
          stroke(0, mid);
          stroke(mid, points.length);
          // Remove the least significant corners first. Keep each contour independent.
          if (simplify.value && out.length > 8) {
            const goal = 8 + Math.round((out.length - 8) * (1 - simplify.value / 100) ** 1.6);
            const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
            // At coarse settings use supporting lines so long cuts cannot clip the subject.
            if (area > 0 && goal <= 12) {
              const lines = [];
              const phase = random() * Math.PI * 2;
              for (let k = 0; k < goal; k++) {
                const angle = phase + (2 * Math.PI * (k + noise * (random() - 0.5) * 0.45)) / goal;
                const x = Math.cos(angle),
                  y = Math.sin(angle);
                let support = -Infinity;
                for (const p of points)
                  support = Math.max(
                    support,
                    (x * (p[0] - pad) * b.width) / w + (y * (p[1] - pad) * b.height) / h,
                  );
                lines.push([x, y, support]);
              }
              out.length = 0;
              for (let k = 0; k < goal; k++) {
                const [x, y, z] = lines[k],
                  [u, v, t] = lines[(k + 1) % goal],
                  det = x * v - y * u;
                out.push([b.x + (z * v - y * t) / det, b.y + (x * t - z * u) / det]);
              }
            } else {
              while (out.length > goal) {
                let best = Infinity,
                  index = -1;
                for (let k = 0; k < out.length; k++) {
                  const prev = out[(k + out.length - 1) % out.length],
                    next = out[(k + 1) % out.length];
                  const turn = cross(prev, out[k], next);
                  const score = Math.abs(turn) * (turn * area > 0 ? 2 : 1);
                  if (score >= best) continue;
                  // Avoid shortcuts through another side of a narrow silhouette.
                  const blocked = out.some((v, i) => {
                    const q = out[(i + 1) % out.length];
                    return (
                      cross(prev, next, v) * cross(prev, next, q) < 0 &&
                      cross(v, q, prev) * cross(v, q, next) < 0
                    );
                  });
                  if (!blocked) {
                    best = score;
                    index = k;
                  }
                }
                if (index < 0) break;
                out.splice(index, 1);
              }
            }
          }
          if (out.length >= 3) {
            rings.push(out);
            total += out.length;
          }
          if (total > 4000) throw Error('Too many cuts. Increase border or threshold.');
        }
      if (!rings.length) throw Error('No visible pixels. Lower the alpha threshold.');
      note.text = total + ' straight cuts · original stays editable';
      return rings;
    }
    function build() {
      const rings = contours(),
        add = Add.create();
      add.setInsertionTarget(node);
      add.setInsertionMode(require('/commands').InsertionMode.Behind);
      function layer(offset, rgba, name) {
        const pc = PolyCurve.create();
        for (const ring of rings) {
          const cb = CurveBuilder.create();
          ring.forEach(([x, y], i) => {
            if (!i) cb.beginXY(x + offset * 0.62, y + offset);
            else cb.lineToXY(x + offset * 0.62, y + offset);
          });
          cb.close();
          pc.addCurve(cb.createCurve());
        }
        const def = PolyCurveNodeDefinition.create(
          pc,
          F.createSolid(RGBA8(...rgba)),
          F.createNone(),
          require('/linestyle').LineStyleDescriptor.createDefault(0),
        );
        def.userDescription = name;
        add.addNode(def);
      }
      layer(0, [...Object.values(colors)[color.selectedIndex], 255], 'Hand-cut paper');
      if (shadow.value) layer(long * 0.022, [24, 14, 30, Math.round(shadow.value * 2.55)], 'Paper shadow');
      const batch = Batch.create().addCommand(add.createCommand(true));
      if (shadow.value) batch.addCommand(C.createGroupNodes(null));
      return batch.addCommand(C.createSetDescription(null, 'Paper Cut · Hand cut')).createCommand();
    }
    let preview = false,
      busy = false;
    function clear() {
      if (preview) {
        doc.executeCommand(C.createClearPreviews());
        preview = false;
      }
    }
    function refresh() {
      if (busy) return;
      busy = true;
      try {
        clear();
        if (live.value && !layered?.value) {
          const cmd = build();
          preview = true;
          doc.executeCommand(cmd, true);
        } else note.text = 'Original';
      } catch (e) {
        clear();
        note.text = String(e);
      } finally {
        busy = false;
      }
    }
    for (const f of [margin, length, simplify, rough, cutoff, seed, color, shadow, holes, live, layered])
      if (f) f.onValueChangedHandler = refresh;
    try {
      refresh();
      if (dlg.runModal().value !== DialogResult.Ok.value) return;
    } finally {
      busy = true;
      clear();
    }
    if (layered?.value) return 'layered';
    doc.executeCommand(build());
  }
  function main() {
    const doc = Document.current;
    if (!doc) throw Error('Open a document first.');
    const node = doc.selection.length === 1 ? doc.selection.at(0).node : null;
    if (doc.selection.length > 1) throw Error('Select one object or group the selection first.');
    if (node && !node.artboardInterface?.isArtboardEnabled) {
      if (scissors(doc, node) !== 'layered') return;
    }
    const source = node?.curvesInterface?.polyCurve?.clone();
    let parts = [],
      bounds;
    if (source) {
      source.transform(node.baseToSpreadTransform);
      bounds = node.getSpreadBaseBox(false);
      let count = 0;
      for (const c of source.curves) {
        if (!c.isClosed) {
          parts = [];
          break;
        }
        const list = [];
        for (const z of c.beziers) {
          if (++count > 1200) break;
          list.push([z.start, z.c1, z.c2, z.end]);
        }
        if (count > 1200) {
          parts = [];
          break;
        }
        if (list.length) parts.push(list);
      }
    }
    const boards = Array.from(doc.artboards, (a) => a.node);
    const targets = boards.length ? boards : [doc.currentSpread];
    let parent = node;
    while (parent && !parent.isSpreadNode && !parent.artboardInterface?.isArtboardEnabled)
      parent = parent.parent;
    const dlg = Dialog.create('Paper Cut');
    dlg.initialWidth = 440;
    const g = dlg.addColumn().addGroup('Paper layers');
    const target = g.addComboBox(
      'Canvas',
      targets.map((a, i) =>
        boards.length ? a.userDescription || 'Artboard ' + (i + 1) : 'Current spread',
      ),
      Math.max(
        0,
        targets.findIndex((a) => parent && a.isSameNode(parent)),
      ),
    );
    const modes = ['Organic', 'Petals', 'Landscape'];
    if (parts.length) modes.push('Selected silhouette');
    const mode = g.addComboBox('Cutout', modes, parts.length ? 3 : 0);
    const names = Object.keys(palettes),
      palette = g.addComboBox('Palette', names, 0);
    function number(label, v, min, max) {
      const f = g.addUnitValueEditor(label, UnitType.Number, UnitType.Number, v, min, max);
      f.showPopupSlider = true;
      return f;
    }
    const layers = number('Layers', 8, 2, 18),
      size = number('Opening (%)', 90, 20, 100),
      depth = number('Inner opening (%)', 20, 5, 80),
      twist = number('Twist (°)', 24, -180, 180),
      seed = number('Seed', 7, 0, 9999),
      shadow = number('Shadow (%)', 55, 0, 100),
      angle = number('Shadow angle (°)', 55, 0, 360);
    const reverse = g.addSwitch('Reverse palette', false),
      live = g.addSwitch('Live preview', true);
    const note = g.addStaticText(
      '',
      parts.length
        ? 'The original stays under the new group.'
        : 'Select one closed vector for a custom cutout.',
    );
    note.isFullWidth = true;
    function build() {
      const canvas = targets[target.selectedIndex],
        box = canvas.spreadBaseBox,
        { x, y, width: w, height: h } = box;
      const add = Add.create();
      add.setInsertionTarget(canvas);
      const n = Math.round(layers.value),
        kind = mode.selectedIndex,
        phase = seed.value * 1.713,
        theta = (angle.value * Math.PI) / 180;
      function sheet(index, step) {
        const pc = PolyCurve.create(),
          outer = CurveBuilder.create();
        outer.beginXY(x, y);
        outer.lineToXY(x + w, y);
        outer.lineToXY(x + w, y + h);
        outer.lineToXY(x, y + h);
        outer.close();
        pc.addCurve(outer.createCurve());
        const t = index / n;
        if (index) {
          const u = (index - 1) / (n - 1),
            r = (size.value / 100) * (depth.value / 100 + (1 - depth.value / 100) * u);
          const d = (step * Math.min(w, h) * 0.0035 * shadow.value) / 55;
          const cx = x + w / 2 + d * Math.cos(theta),
            cy = y + h / 2 + d * Math.sin(theta);
          const rot = ((1 - u) * twist.value * Math.PI) / 180;
          if (kind === 3) {
            const co = Math.cos(rot),
              si = Math.sin(rot);
            const scale =
              r *
              Math.min(
                (w - 2 * d) / (bounds.width * Math.abs(co) + bounds.height * Math.abs(si)),
                (h - 2 * d) / (bounds.width * Math.abs(si) + bounds.height * Math.abs(co)),
              );
            function point(p) {
              const a = p.x - bounds.x - bounds.width / 2,
                b = p.y - bounds.y - bounds.height / 2;
              return [cx + scale * (a * co - b * si), cy + scale * (a * si + b * co)];
            }
            for (const list of parts) {
              const cb = CurveBuilder.create();
              cb.beginXY(...point(list[0][0]));
              for (const [, a, b, c] of list) cb.addBezierXY(...point(a), ...point(b), ...point(c));
              cb.close();
              pc.addCurve(cb.createCurve());
            }
          } else {
            const cb = CurveBuilder.create(),
              hill = kind === 2;
            const points = Array.from({ length: 96 }, (_, j) => {
              const a = (j * Math.PI) / 48,
                b = a + rot;
              if (hill) {
                const q = j / 95 - (d * Math.cos(theta)) / w;
                return [
                  x + (w * j) / 95,
                  cy -
                    2 * d * Math.sin(theta) +
                    h *
                      ((u - 0.5) * size.value * 0.0065 +
                        0.077 * Math.sin(q * 7 + phase + u * 5) +
                        0.028 * Math.cos(q * 16 + index) +
                        0.012 * Math.sin(q * 30 + index)),
                ];
              }
              const k =
                kind === 1
                  ? 0.83 + 0.15 * Math.cos(7 * b + phase)
                  : 0.81 +
                    0.095 * Math.sin(3 * b + phase) +
                    0.055 * Math.cos(5 * b - phase) +
                    0.035 * Math.sin(8 * b + u);
              return [cx + w * 0.5 * r * k * Math.cos(a), cy + h * 0.5 * r * k * Math.sin(a)];
            });
            // Interpolate the contour with smooth cubic segments.
            cb.beginXY(...points[0]);
            const at = (j) => points[hill ? Math.max(0, Math.min(95, j)) : (j + 96) % 96];
            for (let j = 0; j < (hill ? 95 : 96); j++) {
              const a = at(j - 1),
                b = at(j),
                c = at(j + 1),
                e = at(j + 2);
              cb.addBezierXY(
                ...b.map((v, i) => v + (c[i] - a[i]) / 6),
                ...c.map((v, i) => v - (e[i] - b[i]) / 6),
                ...c,
              );
            }
            if (hill) {
              cb.lineToXY(x + w, y);
              cb.lineToXY(x, y);
            }
            cb.close();
            pc.addCurve(cb.createCurve());
          }
        }
        const rgba = step
          ? [12, 8, 27, Math.round((6 - step) * shadow.value * 0.22)]
          : [...paper(names[palette.selectedIndex], reverse.value ? 1 - t : t), 255];
        const def = PolyCurveNodeDefinition.create(
          pc,
          F.createSolid(RGBA8(...rgba)),
          F.createNone(),
          require('/linestyle').LineStyleDescriptor.createDefault(0),
        );
        def.userDescription = step
          ? 'Shadow ' + index + ' · ' + step
          : index
            ? 'Paper ' + index
            : 'Backing';
        add.addNode(def);
      }
      sheet(0, 0);
      for (let i = 1; i <= n; i++) {
        if (shadow.value) for (let s = 5; s >= 1; s--) sheet(i, s);
        sheet(i, 0);
      }
      return Batch.create()
        .addCommand(add.createCommand(true))
        .addCommand(C.createGroupNodes(null))
        .addCommand(C.createSetDescription(null, 'Paper Cut · ' + modes[kind] + ' · ' + n))
        .createCommand();
    }
    let busy = false,
      preview = false;
    function clear() {
      if (preview) {
        doc.executeCommand(C.createClearPreviews());
        preview = false;
      }
    }
    function refresh() {
      if (busy) return;
      busy = true;
      try {
        clear();
        seed.isEnabled = mode.selectedIndex !== 3;
        depth.isEnabled = twist.isEnabled = mode.selectedIndex !== 2;
        if (live.value) {
          preview = true;
          doc.executeCommand(build(), true);
        }
      } catch (e) {
        clear();
        note.text = String(e);
      } finally {
        busy = false;
      }
    }
    for (const f of [target, mode, palette, layers, size, depth, twist, seed, shadow, angle, reverse, live])
      f.onValueChangedHandler = refresh;
    try {
      refresh();
      if (dlg.runModal().value !== DialogResult.Ok.value) return;
    } finally {
      busy = true;
      clear();
    }
    doc.executeCommand(build());
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), 'Paper Cut');
  }
})();
