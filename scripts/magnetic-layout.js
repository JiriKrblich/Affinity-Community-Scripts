// name: Magnetic Layout
// version: 1.0.0
// author: JiriKrblich
// description: Arrange objects in a cluster, ring, flow or around a silhouette with collision avoidance and live preview.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    { UnitType } = require('/units');
  const { DocumentCommand: C, CompoundCommandBuilder: Batch } = require('/commands');
  const { Selection } = require('/selections'),
    { Transform } = require('/geometry');
  const title = 'Magnetic Layout',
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
    if (
      nodes.length < 2 ||
      nodes.length > 120 ||
      nodes.some((n) => n.isLocked || n.artboardInterface?.isArtboardEnabled)
    )
      fail('Select 2–120 unlocked objects inside one spread.');
    const items = nodes.map((n, i) => ({ ...box(n), n, i }));
    const names = items.map(
      (b) =>
        b.i +
        1 +
        ' · ' +
        (b.n.userDescription || b.n.description || 'Object') +
        '   ' +
        Math.round(b.w) +
        ' × ' +
        Math.round(b.h),
    );
    const largest = items.reduce((a, b) => (a.w * a.h >= b.w * b.h ? a : b));
    const mode = g.addComboBox('Arrangement', ['Cluster', 'Ring', 'Stream', 'Contour'], 0);
    const anchor = g.addComboBox('Fixed magnet', names, largest.i);
    const end = g.addComboBox('Stream endpoint', names, largest.i ? 0 : 1);
    const gap = num(g, 'Clearance (px)', 12, 0, 500),
      pull = num(g, 'Attraction (%)', 80, 0, 100),
      radius = num(g, 'Orbit / stream width (px)', 80, 0, 3000),
      noise = num(g, 'Scatter (%)', 10, 0, 100);
    note(g, 'The magnet stays fixed. Stream also keeps the endpoint fixed.');
    const contain = g.addSwitch('Keep inside page or artboard', true);
    function canvas(n) {
      for (let parent = n.parent; parent && !parent.isSpreadNode; parent = parent.parent)
        if (parent.artboardInterface?.isArtboardEnabled) return parent;
      return spread;
    }
    const root = canvas(nodes[0]);
    if (nodes.some((n) => !canvas(n).isSameNode(root))) fail('Use objects from a single artboard.');
    const bounds = root.spreadBaseBox;
    const cache = new Map();
    preview([mode, anchor, end, gap, pull, radius, noise, contain], () => {
      const a = items[anchor.selectedIndex],
        b = items[end.selectedIndex],
        m = mode.selectedIndex;
      end.isEnabled = m === 2;
      if (m === 2 && (a === b || items.length < 3))
        fail('Choose two different magnets and at least one moving object.');
      const fixed = m === 2 ? [a, b] : [a],
        free = items.filter((o) => !fixed.includes(o));
      free.sort((p, q) => Math.atan2(p.cy - a.cy, p.cx - a.cx) - Math.atan2(q.cy - a.cy, q.cx - a.cx));
      const pad = gap.value,
        orbit = radius.value,
        amount = pull.value / 100;
      let edge = [],
        total = 0;
      if (m === 3) {
        if (!cache.has(a.i)) cache.set(a.i, paths(a.n, 1));
        const loop = cache
          .get(a.i)
          .slice()
          .sort((x, y) => perimeter(y) - perimeter(x))[0];
        if (!loop) fail('Contour needs a closed vector magnet.');
        function perimeter(p) {
          return p.reduce((sum, v, i) => {
            const u = p[(i + 1) % p.length];
            return sum + Math.hypot(u.x - v.x, u.y - v.y);
          }, 0);
        }
        for (let i = 0; i < loop.length; i++) {
          const p = loop[i],
            q = loop[(i + 1) % loop.length],
            len = Math.hypot(q.x - p.x, q.y - p.y);
          if (len > 0) {
            edge.push({ p, q, len, start: total });
            total += len;
          }
        }
        if (!total) fail('Empty contour.');
      }
      const places = free.map((o, i) => {
        const f = i / free.length,
          theta = 2 * Math.PI * f - Math.PI / 2,
          j = (Math.sin(71 * (i + 1)) * noise.value) / 100;
        let x = a.cx,
          y = a.cy;
        if (m === 3) {
          const s = total * f,
            e = edge.find((e) => e.start + e.len >= s),
            t = (s - e.start) / e.len;
          x = e.p.x + (e.q.x - e.p.x) * t;
          y = e.p.y + (e.q.y - e.p.y) * t;
          const ang = Math.atan2(y - a.cy, x - a.cx),
            r = pad + Math.hypot(o.w, o.h) / 2 + orbit * (1 + j);
          x += r * Math.cos(ang);
          y += r * Math.sin(ang);
        } else if (m === 2) {
          const k = (i + 1) / (free.length + 1),
            dx = b.cx - a.cx,
            dy = b.cy - a.cy,
            r = (orbit * j) / (Math.hypot(dx, dy) || 1);
          x += dx * k - dy * r;
          y += dy * k + dx * r;
        } else {
          const r =
            (m === 1 ? orbit + Math.max(a.w, a.h) / 2 : (Math.sqrt(i + 1) * orbit) / 3) * (1 + j * 0.5);
          x += r * Math.cos(theta);
          y += r * Math.sin(theta);
        }
        return { ...o, x: o.cx + (x - o.cx) * amount, y: o.cy + (y - o.cy) * amount };
      });
      // Separate intersecting boxes along the shallower penetration axis.
      const all = places.concat(fixed.map((o) => ({ ...o, x: o.cx, y: o.cy, fixed: true })));
      let conflicts = 0;
      for (let step = 0; step < 120; step++) {
        conflicts = 0;
        for (let i = 0; i < places.length; i++)
          for (let k = i + 1; k < all.length; k++) {
            const p = all[i],
              q = all[k],
              dx = p.x - q.x,
              dy = p.y - q.y;
            const u = (p.w + q.w) / 2 + pad - Math.abs(dx),
              v = (p.h + q.h) / 2 + pad - Math.abs(dy);
            if (Math.min(u, v) < 0.01) continue;
            conflicts++;
            const axis = u < v ? 'x' : 'y',
              delta = (((u < v ? dx : dy) < 0 ? -1 : 1) * Math.min(u, v)) / (q.fixed ? 1 : 2);
            p[axis] += delta;
            if (!q.fixed) q[axis] -= delta;
          }
        if (contain.value)
          for (const p of places) {
            const x = Math.min(bounds.x + bounds.width - p.w / 2, Math.max(bounds.x + p.w / 2, p.x));
            const y = Math.min(bounds.y + bounds.height - p.h / 2, Math.max(bounds.y + p.h / 2, p.y));
            if (p.w > bounds.width || p.h > bounds.height) fail('An object is larger than the canvas.');
            if (Math.abs(x - p.x) + Math.abs(y - p.y) > 0.01) conflicts++;
            p.x = x;
            p.y = y;
          }
        if (!conflicts) break;
      }
      const batch = Batch.create();
      for (const p of places)
        batch.addCommand(
          C.createTransform(p.n.selfSelection, Transform.createTranslate(p.x - p.cx, p.y - p.cy)),
        );
      return {
        cmd: batch.createCommand(),
        label:
          places.length +
          ' moving objects · ' +
          (conflicts ? 'Tight fit — increase orbit or reduce clearance' : 'Clearance verified'),
      };
    });
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
