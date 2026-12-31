// name: Creative Coding Studio
// version: 3.1.0
// author: JiriKrblich
// description: Generate artwork and transform original objects directly in sketch code.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    { UnitType } = require('/units');
  const { DocumentCommand: C, CompoundCommandBuilder: Batch } = require('/commands');
  const { Transform } = require('/geometry');
  const title = 'Creative Coding Studio';
  function fail(message) {
    throw Error(message);
  }
  function note(g, text) {
    const t = g.addStaticText('', text);
    t.isFullWidth = true;
    return t;
  }
  function number(g, label, v, max) {
    const field = g.addUnitValueEditor(label, UnitType.Number, UnitType.Number, v, 0, max);
    field.showPopupSlider = true;
    field.precision = 0;
    return field;
  }
  // BEGIN FORMULAS — identical in both standalone scripts.
  // Parse a bounded language rather than executing pasted code in the host.
  function randomSource(seed) {
    let state = seed >>> 0;
    return (lo, hi) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return lo + ((hi - lo) * state) / 4294967296;
    };
  }
  function valid(value, label = 'Result') {
    if (!Number.isFinite(value) || Math.abs(value) > 1e12)
      throw Error(label + ' is outside the numeric range.');
    return value;
  }
  function parser(source, custom = new Map()) {
    if (source.length > 6000) throw Error('Use at most 6,000 characters.');
    const tokens = [],
      scan = /\s+|\/\/[^\n]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|=>|#[\da-fA-F]{6}|./g;
    let match,
      line = 1;
    while ((match = scan.exec(source))) {
      const s = match[0];
      if (!/^\s|^\/\//.test(s)) tokens.push({ s, line, offset: match.index });
      line += (s.match(/\n/g) || []).length;
    }
    let at = 0;
    const peek = () => tokens[at]?.s || '';
    const location = (index = at) => {
      const token = tokens[index],
        offset = token?.offset ?? source.length;
      return { offset, line: token?.line ?? line, column: offset - source.lastIndexOf('\n', offset - 1) };
    };
    const error = (message, index = at, edit = null) => {
      const pos = location(index);
      throw Object.assign(Error('Line ' + pos.line + ', column ' + pos.column + ': ' + message), pos, {
        edit,
      });
    };
    function take(s) {
      if (s !== peek()) return false;
      at++;
      return true;
    }
    function need(s) {
      if (take(s)) return;
      const prev = tokens[at - 1],
        insert = prev ? prev.offset + prev.s.length : 0;
      const fix = [',', ':', ')', '}', '{', '('].includes(s)
        ? { start: insert, end: insert, text: s }
        : null;
      error('Expected ' + s + ' before ' + (peek() || 'end of sketch'), at, fix);
    }
    function name() {
      const s = peek();
      if (!/^[a-zA-Z_]\w*$/.test(s)) error('Expected a name');
      at++;
      return s;
    }
    const binary = new Map([
      ['+', [1, (x, y) => x + y]],
      ['-', [1, (x, y) => x - y]],
      ['*', [2, (x, y) => x * y]],
      ['/', [2, (x, y) => x / y]],
      ['%', [2, (x, y) => x % y]],
      ['^', [3, (x, y) => x ** y]],
    ]);
    const funcs = new Map(
      [
        'sin',
        'cos',
        'tan',
        'sqrt',
        'abs',
        'round',
        'ceil',
        'floor',
        'log',
        'exp',
        'atan2',
        'min',
        'max',
        'pow',
      ].map((k) => [k, Math[k]]),
    );
    funcs.set('clamp', (x, a, b) => Math.max(a, Math.min(x, b)));
    funcs.set('lerp', (a, b, t) => a + (b - a) * t);
    function expr(vars, min = 0, depth = 0) {
      if (depth > 32) error('Expression too deeply nested');
      let left;
      const s = peek();
      if (take('(')) {
        left = expr(vars, 0, depth + 1);
        need(')');
      } else if (take('-')) {
        const v = expr(vars, 3, depth + 1);
        left = (e) => -v(e);
      } else if (/^[\d.]/.test(s)) {
        at++;
        const n = valid(Number(s));
        left = () => n;
      } else {
        const id = name();
        if (id === 'selection' && vars.has(id) && take('.')) {
          need('length');
          left = (e) => e.selectedItems.length;
        } else if (id === 'selection' && vars.has(id) && take('[')) {
          const index = expr(vars, 0, depth + 1);
          need(']');
          need('.');
          const prop = name();
          if (!['x', 'y', 'width', 'height', 'opacity'].includes(prop))
            error('Unknown selection property ' + prop, at - 1);
          left = (e) => {
            const item = e.selectedItems[index(e)];
            if (!item) fail('Selection index out of range.');
            return item[prop];
          };
        } else if (take('(')) {
          const fn = funcs.get(id) || custom.get(id);
          if (!fn && id !== 'random') error('Unknown function ' + id, at - 2);
          const args = [];
          do {
            args.push(expr(vars, 0, depth + 1));
          } while (take(','));
          need(')');
          if (args.length !== (fn ? fn.length : 2)) error('Wrong number of arguments for ' + id);
          left = (e) => valid((fn || e.random)(...args.map((f) => f(e))), id);
        } else {
          if (!vars.has(id)) error('Unknown variable ' + id, at - 1);
          left = (e) => e[id];
        }
      }
      let count = 0;
      while (binary.has(peek()) && binary.get(peek())[0] >= min) {
        if (++count > 64) error('Split this expression into shorter parts');
        const op = peek(),
          [prio, fn] = binary.get(op);
        at++;
        const a = left,
          b = expr(vars, prio + (op === '^' ? 0 : 1), depth + 1);
        left = (e) => valid(fn(a(e), b(e)));
      }
      return left;
    }
    function finish() {
      take(';');
      if (peek()) error('Unexpected ' + peek());
    }
    return {
      peek,
      take,
      need,
      name,
      error,
      expr,
      finish,
      location,
      index: () => at,
      token: (i) => tokens[i],
    };
  }
  function around(x, y, tx, ty, scale, angle) {
    return Transform.createTranslate(tx, ty).multiply(
      Transform.createRotate((angle * Math.PI) / 180).multiply(
        Transform.createScale(scale).multiply(Transform.createTranslate(-x, -y)),
      ),
    );
  }
  // END FORMULAS

  const { ShapeEllipse, ShapeRectangle, ShapeTriangle } = require('/shapes');
  const { ShapeNodeDefinition } = require('/nodes');
  const { Rectangle } = require('/geometry');
  const { Colour } = require('/colours'),
    { FillDescriptor } = require('/fills');
  const { AddChildNodesCommandBuilder: Add } = require('/commands');
  const examples = [
    [
      'Sunflower',
      `const angle = slider(120, 150, 137.508)
const size = slider(0.3, 1.5, 0.9)
repeat(210, i => {
  const a = i * angle * pi / 180
  const d = min(w,h) * 0.44 * sqrt(t)
  circle({x: cx + cos(a)*d, y: cy + sin(a)*d,
    radius: min(w,h) * (0.008 + t*0.012) * size,
    fill: rainbow(260 + t*155)})
})`,
    ],
    [
      'Wave',
      `const waves = slider(1, 8, 3)
repeat(90, i => {
  rect({x: w*(0.05+t*0.9), y: cy+h*0.21*sin(t*tau*waves),
    width: w/160, height: h*(0.15+0.12*cos(t*tau*waves)),
    rotation: 20*cos(t*tau*waves), fill: rainbow(170+i)})
})`,
    ],
    [
      'Confetti',
      `const spread = slider(0.1, 0.46, 0.4)
repeat(120, i => {
  const x1 = cx+w*random(-spread, spread)
  const y1 = cy+h*random(-spread, spread)
  triangle({x:x1, y:y1, width: w/34, height:h/22,
    rotation: random(0,360), fill: rainbow(random(0,360))})
})`,
    ],
    [
      'Orbit',
      `const turns = slider(1, 10, 4)
repeat(100, i => {
  const a = t*tau*turns
  const d = min(w,h)*0.4*t
  circle({x: cx+cos(a)*d, y: cy+sin(a)*d,
    radius: 2+min(w,h)*0.024*t, fill: #5431FA})
  circle({x: cx-cos(a)*d, y: cy-sin(a)*d,
    radius: 2+min(w,h)*0.024*t, fill: #FF623A})
})`,
    ],
  ];
  // The host never evaluates user JavaScript. All callbacks below come from the parser.
  function noise(x, y, seed) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      u = x - ix,
      v = y - iy;
    function gradient(a, b) {
      let z = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1274126177);
      z = Math.imul(z ^ (z >>> 13), 1274126177);
      const angle = (((z ^ (z >>> 16)) >>> 0) * Math.PI) / 2147483648;
      return Math.cos(angle) * (x - a) + Math.sin(angle) * (y - b);
    }
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10),
      mix = (a, b, t) => a + (b - a) * t;
    return (
      0.5 +
      0.5 *
        mix(
          mix(gradient(ix, iy), gradient(ix + 1, iy), fade(u)),
          mix(gradient(ix, iy + 1), gradient(ix + 1, iy + 1), fade(u)),
          fade(v),
        )
    );
  }
  // Geometry is computed without host calls. Every modifier consumes the previous result.
  function palette(index, hue, scheme) {
    const intervals = [
      [0, 24, 48, 72, 96],
      [0, 180, 18, 198],
      [0, 120, 240],
      [0, 90, 180, 270],
      [0, 150, 210],
    ];
    const steps = intervals[Math.abs(Math.round(scheme)) % intervals.length];
    return rainbow(hue + steps[Math.abs(Math.floor(index)) % steps.length]);
  }
  function poly(points, closed, fill, weight = 1) {
    const [x, y] = points[0];
    return {
      kind: 'path',
      x,
      y,
      segments: points.slice(1).map(([a, b]) => [a - x, b - y]),
      closed,
      fill,
      stroke: closed ? undefined : fill,
      rotation: 0,
      weight,
      opacity: 1,
      scale: 1,
    };
  }
  function mesh(items, w, h, regions) {
    // Clip Voronoi cells to the canvas. Compute Delaunay separately to retain hull edges.
    const sites = [],
      seen = new Set(),
      out = [];
    for (const o of items) {
      const k = o.x.toFixed(5) + ',' + o.y.toFixed(5);
      if (!seen.has(k)) {
        seen.add(k);
        sites.push(o);
      }
    }
    if (sites.length > 220 || sites.length < 2) fail('Mesh requires 2–220 distinct points.');
    if (regions) {
      for (const a of sites) {
        let cell = [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ];
        for (const b of sites) {
          if (b === a || !cell.length) continue;
          const dx = b.x - a.x,
            dy = b.y - a.y,
            c = (dx * (a.x + b.x)) / 2 + (dy * (a.y + b.y)) / 2;
          const distance = ([x, y]) => x * dx + y * dy - c;
          const next = [];
          for (let k = 0; k < cell.length; k++) {
            const p = cell[k],
              q = cell[(k + 1) % cell.length],
              u = distance(p),
              v = distance(q);
            if (u <= 0) next.push(p);
            if (u <= 0 !== v <= 0)
              next.push([p[0] + ((q[0] - p[0]) * u) / (u - v), p[1] + ((q[1] - p[1]) * u) / (u - v)]);
          }
          cell = next;
        }
        if (cell.length >= 3) out.push({ ...poly(cell, true, a.fill), stroke: [255, 255, 255], weight: 2 });
      }
    } else {
      // Bowyer-Watson triangulation. Keep a single copy of each undirected edge.
      const n = sites.length,
        r = 64 * Math.max(1, w, h, ...sites.map((a) => Math.abs(a.x) + Math.abs(a.y)));
      sites.push({ x: -r, y: -r }, { x: r, y: -r }, { x: 0, y: r });
      function triangle(i, j, k) {
        const a = sites[i],
          b = sites[j],
          c = sites[k],
          bx = b.x - a.x,
          by = b.y - a.y,
          cx = c.x - a.x,
          cy = c.y - a.y;
        const d = 2 * (bx * cy - by * cx);
        if (Math.abs(d) < 1e-10) return;
        const u = bx * bx + by * by,
          v = cx * cx + cy * cy,
          x = (cy * u - by * v) / d,
          y = (bx * v - cx * u) / d;
        return {
          x: x + a.x,
          y: y + a.y,
          r: x * x + y * y,
          edges: [
            [i, j],
            [j, k],
            [k, i],
          ],
        };
      }
      let tris = [triangle(n, n + 1, n + 2)];
      const key = ([i, j]) => Math.min(i, j) + ':' + Math.max(i, j);
      for (let i = 0; i < n; i++) {
        const a = sites[i],
          boundary = new Map();
        tris = tris.filter((t) => {
          if ((a.x - t.x) ** 2 + (a.y - t.y) ** 2 > t.r + 1e-8) return true;
          for (const e of t.edges) {
            const id = key(e);
            if (boundary.has(id)) boundary.delete(id);
            else boundary.set(id, e);
          }
          return false;
        });
        for (const [j, k] of boundary.values()) {
          const t = triangle(j, k, i);
          if (t) tris.push(t);
        }
        if (tris.length > 1500) fail('Degenerate mesh. Offset coincident points.');
      }
      const edges = new Map();
      for (const t of tris) for (const e of t.edges) if (e.every((i) => i < n)) edges.set(key(e), e);
      for (const [i, j] of edges.values()) {
        const a = sites[i],
          b = sites[j];
        out.push(
          poly(
            [
              [a.x, a.y],
              [b.x, b.y],
            ],
            false,
            a.fill,
            1.8,
          ),
        );
      }
    }
    if (!out.length) fail('No visible mesh. Check site coordinates.');
    return out;
  }
  function rail(source) {
    const points = [];
    let total = 0;
    for (const part of source?.parts || []) {
      let [x, y] = part.start;
      for (const [a, b, c, d, u, v] of part.segs) {
        let px = x,
          py = y;
        for (let i = 1; i <= 16; i++) {
          const t = i / 16,
            s = 1 - t;
          const X = s ** 3 * x + 3 * s * s * t * a + 3 * s * t * t * c + t ** 3 * u,
            Y = s ** 3 * y + 3 * s * s * t * b + 3 * s * t * t * d + t ** 3 * v;
          const len = Math.hypot(X - px, Y - py);
          if (len > 0) points.push({ x: px, y: py, dx: X - px, dy: Y - py, len, end: (total += len) });
          px = X;
          py = Y;
        }
        x = u;
        y = v;
      }
    }
    if (!total) fail('Select a curve as the path.');
    return (t) => {
      const at = Math.max(0, Math.min(1, t)) * total;
      let lo = 0,
        hi = points.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (points[m].end < at) lo = m + 1;
        else hi = m;
      }
      const p = points[lo],
        k = 1 + (at - p.end) / p.len;
      return [
        source.x + p.x + p.dx * k,
        source.y + p.y + p.dy * k,
        (Math.atan2(p.dy, p.dx) * 180) / Math.PI,
      ];
    };
  }
  function radiusOf(o) {
    return Math.abs(o.scale ?? 1) * (o.radius ?? Math.hypot(o.width || 0, o.height || 0) / 2);
  }
  function separate(items, gap, w, h) {
    if (items.length > 220 || gap < 0) fail('Separate allows 220 objects and a nonnegative gap.');
    const radii = items.map(radiusOf);
    if (radii.some((r) => 2 * r > Math.min(w, h))) fail('Object is larger than the canvas.');
    if (radii.some((r) => !r)) fail('Separate needs bounded shapes, letters or copies.');
    for (let pass = 0; pass < 70; pass++) {
      let worst = 0;
      for (let i = 0; i < items.length; i++) {
        const a = items[i],
          r = radii[i];
        a.x = Math.max(r, Math.min(w - r, a.x));
        a.y = Math.max(r, Math.min(h - r, a.y));
        for (let j = 0; j < i; j++) {
          const b = items[j],
            dx = b.x - a.x,
            dy = b.y - a.y,
            dist = Math.hypot(dx, dy),
            delta = r + radii[j] + gap - dist;
          if (delta <= 0) continue;
          worst = Math.max(worst, delta);
          const x = (dist ? dx / dist : Math.cos(i + j)) * delta * 0.51,
            y = (dist ? dy / dist : Math.sin(i + j)) * delta * 0.51;
          a.x -= x;
          a.y -= y;
          b.x += x;
          b.y += y;
        }
      }
      if (worst < 0.01) return;
    }
    fail('Crowded layout. Reduce size, count or gap.');
  }
  const ops = {
    move: 2,
    rotate: 1,
    scale: 1,
    attract: 3,
    repel: 3,
    flow: 2,
    along: 1,
    separate: 1,
    mirror: 1,
    radial: 1,
    kaleido: 1,
    subdivide: 1,
    voronoi: 0,
    delaunay: 0,
    image: 2,
    tint: 1,
    baseline: 1,
    track: 1,
  };
  function modify(items, op, args, env, ctx) {
    const { w, h, cx, cy } = env;
    if (op === 'voronoi' || op === 'delaunay') return mesh(items, w, h, op === 'voronoi');
    if (op === 'separate') {
      separate(items, args(env)[0], w, h);
      return items;
    }
    if (op === 'subdivide') {
      const depth = args(env)[0];
      if (!Number.isInteger(depth) || depth < 0 || depth > 8 || items.length * 2 ** depth > 1000)
        fail('Subdivision exceeds budget.');
      for (let k = 0; k < depth; k++)
        items = items.flatMap((o) => {
          if (o.kind !== 'rect') fail('Subdivide uses rectangles.');
          const vertical = o.width >= o.height,
            L = vertical ? 'width' : 'height',
            axis = vertical ? 'x' : 'y',
            size = o[L],
            a = size * env.random(0.28, 0.72);
          return [
            { ...o, [L]: a, [axis]: o[axis] - (size - a) / 2 },
            { ...o, [L]: size - a, [axis]: o[axis] + a / 2 },
          ];
        });
      return items;
    }
    const sample = op === 'along' ? rail(ctx.sources?.[0]) : null;
    const closedRail = sample && ctx.sources[0].parts.length === 1 && ctx.sources[0].parts[0].closed;
    const out = [];
    let tracking = 0;
    items.forEach((o, i) => {
      const n = items.length,
        t = i / Math.max(1, n - 1),
        { x, y } = o;
      const [a, b, c] = args({ ...env, i, n, t, x, y, distance: Math.hypot(x - cx, y - cy) });
      if (op === 'move') {
        o.x += a;
        o.y += b;
      }
      if (op === 'rotate') o.rotation += a;
      if (op === 'scale') o.scale = (o.scale ?? 1) * a;
      if (op === 'baseline') o.y += a;
      if (op === 'track') {
        o.x += tracking;
        tracking += a;
      }
      if (op === 'tint') {
        o.fill = rainbow(a);
        o.painted = true;
      }
      if (op === 'attract' || op === 'repel') {
        const s = (op === 'repel' ? -1 : 1) * c;
        o.x += (a - x) * s;
        o.y += (b - y) * s;
      }
      if (op === 'along') {
        const [X, Y, angle] = sample(closedRail ? i / n : t);
        o.x = X;
        o.y = Y;
        o.rotation += angle * a;
      }
      if (op === 'flow') {
        const angle = env.tau * noise((x / w) * b, (y / h) * b, ctx.seed);
        o.x += Math.cos(angle) * a;
        o.y += Math.sin(angle) * a;
        o.rotation += (angle * 180) / Math.PI;
      }
      if (op === 'image') {
        const img = ctx.image;
        if (!img) fail('Select a photo or image layer.');
        const clamp = (v, N) => Math.max(0, Math.min(N - 1, Math.floor(v * N)));
        const idx = 3 * (clamp(x / w, img.w) + clamp(y / h, img.h) * img.w);
        const rgb = img.rgb.slice(idx, idx + 3),
          l = (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722) / 255;
        o.fill = rgb;
        o.painted = true;
        o.rotation += l * b;
        o.scale = (o.scale ?? 1) * (1 - l * (1 - a));
      }
      if (['mirror', 'radial', 'kaleido'].includes(op)) {
        const count = op === 'mirror' ? 1 : a;
        if (!Number.isInteger(count) || count < 1 || count > 100) fail('Symmetry requires 1–100 sectors.');
        for (let j = 0; j < count; j++) {
          const angle = (env.tau * j) / count,
            co = Math.cos(angle),
            si = Math.sin(angle);
          for (const flip of op === 'radial' ? [false] : [false, true]) {
            const horizontal = op !== 'mirror' || a === 0,
              dx = (x - cx) * (flip && horizontal ? -1 : 1),
              dy = (y - cy) * (flip && !horizontal ? -1 : 1);
            out.push({
              ...o,
              x: cx + dx * co - dy * si,
              y: cy + dx * si + dy * co,
              rotation: (flip ? -o.rotation + (horizontal ? 0 : 180) : o.rotation) + (360 * j) / count,
              flip: !!o.flip !== flip,
            });
            if (out.length > 1000) fail('Symmetry exceeds 1,000 objects.');
          }
        }
      } else out.push(o);
    });
    return out;
  }

  const selectionExamples = [
    [
      'Selection · edit originals',
      `const angle = slider(-180, 180, 0)
repeat(selection.length) {
  selection[i].rotate(angle * (i+1)/n)
}`,
    ],
    [
      'Selection · wave',
      `repeat(selection.length) {
  selection[i].move(0,40*sin(t*tau)).rotate(i*15)
}`,
    ],
    [
      'Selection · cascade',
      `repeat(selection.length) {
  selection[i].move(0,40*i).scale(1+.3*sin(i)).opacity(.25+.75*t)
}`,
    ],
    [
      'Selection · orbit originals',
      `repeat(selection.length) {
  selection[i].position(cx+.3*w*cos(tau*i/n),cy+.3*h*sin(tau*i/n)).rotate(360*i/n)
}`,
    ],
    [
      'Selection · scatter',
      `repeat(selection.length) {
  selection[i].move(random(-60,60),random(-60,60)).rotate(random(-30,30)).scale(random(.7,1.3)).opacity(random(.4,1))
}`,
    ],
  ];
  function sketch(code) {
    // Replacing quotes with spaces keeps source offsets intact.
    const custom = new Map(),
      p = parser(code.replace(/(["'])(#[0-9a-f]{6})\1/gi, ' $2 '), custom);
    let context = {},
      fuel = 50000,
      seedValue = 0;
    custom.set('noise', (x, y) => noise(x, y, seedValue));
    const sliders = [],
      init = [],
      names = new Set([
        'pi',
        'tau',
        'w',
        'h',
        'cx',
        'cy',
        'time',
        'frame',
        'seed',
        'selection',
        'letters',
        'objects',
        'ax',
        'ay',
      ]);
    const reserved = new Set([
      'i',
      't',
      'n',
      'random',
      '__proto__',
      'constructor',
      'prototype',
      'repeat',
      'const',
      'fn',
      'slider',
      'selectedItems',
    ]);
    function located(index, fn) {
      return (e) => {
        try {
          return fn(e);
        } catch (err) {
          if (err.line) throw err;
          p.error(err.message, index);
        }
      };
    }
    const expression = (vars) => located(p.index(), p.expr(vars));
    function declare(vars, list, top) {
      const id = p.name();
      if (vars.has(id) || reserved.has(id) || custom.has(id))
        p.error('Reserved or duplicate name ' + id, p.index() - 1);
      p.need('=');
      if (top && p.take('slider')) {
        if (sliders.length === 3) p.error('Up to three sliders');
        p.need('(');
        const read = () => expression(new Set())({});
        const lo = read();
        p.need(',');
        const hi = read();
        p.need(',');
        const start = read();
        p.need(')');
        if (!(lo < hi && lo <= start && start <= hi)) p.error('Use slider(min, max, initial)');
        sliders.push({ id, lo, hi, start });
      } else {
        const fn = expression(vars);
        list.push((e) => {
          e[id] = fn(e);
        });
      }
      vars.add(id);
      p.take(';');
    }
    function define() {
      const id = p.name();
      if (
        names.has(id) ||
        custom.has(id) ||
        reserved.has(id) ||
        /^(sin|cos|tan|pow|min|max|round|ceil|floor|atan2|log|exp|clamp|lerp|sqrt|abs)$/.test(id)
      )
        p.error('Reserved function name', p.index() - 1);
      p.need('(');
      const args = [];
      do {
        const key = p.name();
        if (args.includes(key) || ['constructor', '__proto__', 'random'].includes(key))
          p.error('Invalid parameter');
        args.push(key);
      } while (p.take(','));
      p.need(')');
      p.need('=');
      const formula = expression(new Set(['pi', 'tau', ...args]));
      const f = (...values) => {
        if (--fuel < 0) fail('Too many function calls');
        const env = Object.assign(Object.create(null), { pi: Math.PI, tau: Math.PI * 2 });
        args.forEach((key, i) => (env[key] = values[i]));
        return formula(env);
      };
      Object.defineProperty(f, 'length', { value: args.length });
      custom.set(id, f);
      p.take(';');
    }
    while (p.peek() === 'const' || p.peek() === 'fn') {
      if (p.take('fn')) define();
      else {
        p.need('const');
        declare(names, init, true);
      }
    }
    function paint(vars, gradient = true) {
      if (p.take('palette')) {
        p.need('(');
        const i = expression(vars);
        p.need(',');
        const hue = expression(vars);
        p.need(',');
        const scheme = expression(vars);
        p.need(')');
        return (e) => palette(i(e), hue(e), scheme(e));
      }
      if (p.take('rainbow')) {
        p.need('(');
        const f = expression(vars);
        p.need(')');
        return (e) => rainbow(f(e));
      }
      if (gradient && p.take('gradient')) {
        p.need('(');
        const a = paint(vars, false);
        p.need(',');
        const b = paint(vars, false);
        p.need(')');
        return (e) => ({ from: a(e), to: b(e) });
      }
      const hex = p.peek();
      if (!/^#[a-fA-F0-9]{6}$/.test(hex)) p.error('Use #RRGGBB or rainbow(angle)');
      p.take(hex);
      const rgb = hex
        .slice(1)
        .match(/../g)
        .map((s) => parseInt(s, 16));
      return () => rgb;
    }
    const kinds = {
      polygon: ['x', 'y', 'radius', 'sides'],
      path: ['x', 'y'],
      copy: ['source'],
      letter: ['index', 'x', 'y', 'size'],
      circle: ['x', 'y', 'radius'],
      rect: ['x', 'y', 'width', 'height'],
      triangle: ['x', 'y', 'width', 'height'],
      bezier: ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'x3', 'y3'],
    };
    // Offer a fix only when a single spelling is one edit away.
    function typo(index, options, message) {
      const { s, offset } = p.token(index);
      const matches = options.filter((word) => {
        if (Math.abs(word.length - s.length) > 1) return false;
        let i = 0;
        while (i < s.length && s[i] === word[i]) i++;
        if (s.length !== word.length)
          return s.length > word.length
            ? s.slice(i + 1) === word.slice(i)
            : word.slice(i + 1) === s.slice(i);
        return (
          s.slice(i + 1) === word.slice(i + 1) ||
          (word[i] === s[i + 1] && word[i + 1] === s[i] && word.slice(i + 2) === s.slice(i + 2))
        );
      });
      const edit =
        matches.length === 1 ? { start: offset, end: offset + s.length, text: matches[0] } : null;
      p.error(message, index, edit);
    }
    let editsSelection = false;
    function selected(vars) {
      editsSelection = true;
      const at = p.index();
      p.need('selection');
      p.need('[');
      const index = expression(vars);
      p.need(']');
      const actions = [];
      while (p.take('.')) {
        const name = p.name();
        if (!['move', 'position', 'rotate', 'scale', 'opacity'].includes(name))
          p.error('Unknown selection action ' + name, p.index() - 1);
        p.need('(');
        const first = expression(vars);
        let second;
        if (name === 'move' || name === 'position') {
          p.need(',');
          second = expression(vars);
        }
        p.need(')');
        actions.push({ name, first, second });
      }
      if (!actions.length) p.error('Add .move(), .position(), .rotate(), .scale() or .opacity()', at);
      p.take(';');
      return (env, out) => {
        const id = index(env),
          source = env.selectedItems[id];
        if (!Number.isInteger(id) || !source)
          p.error('Selection index ' + id + ' out of range (starts at 0)', at);
        let o = context.edits.get(id);
        if (!o) {
          if (out.length >= 1000) p.error('Limit of 1,000 objects', at);
          o = { ...source, kind: 'selected', id, scale: 1, rotation: 0 };
          context.edits.set(id, o);
          out.push(o);
        }
        for (const { name, first, second } of actions) {
          if (--fuel < 0) p.error('Sketch too complex', at);
          const a = first(env),
            b = second?.(env);
          if (name === 'move') {
            o.x += a;
            o.y += b;
          }
          if (name === 'position') {
            o.x = a;
            o.y = b;
          }
          if (name === 'rotate') o.rotation += a;
          if (name === 'scale') o.scale *= a;
          if (name === 'opacity') o.opacity = a;
        }
      };
    }
    function shape(vars) {
      if (p.peek() === 'selection') return selected(vars);
      const start = p.index(),
        kind = p.name();
      if (!Object.prototype.hasOwnProperty.call(kinds, kind))
        typo(start, Object.keys(kinds), 'Unknown shape ' + kind);
      const keys = kinds[kind],
        fields = new Map(),
        segments = [];
      let closed = false;
      const prop = (k, at) => {
        if (k === 'rotate') k = 'rotation';
        const allowed = [
          ...keys,
          ...(kind === 'copy' ? ['x', 'y'] : []),
          'scale',
          'opacity',
          'stroke',
          'weight',
          ...(kind === 'bezier' ? [] : ['fill', 'rotation', 'rotate']),
        ];
        if (fields.has(k)) p.error('Duplicate property ' + k, at);
        if (!allowed.includes(k)) typo(at, allowed, 'Unknown property ' + k);

        fields.set(k, k === 'fill' || k === 'stroke' ? paint(vars, k === 'fill') : expression(vars));
      };
      p.need('(');
      if (p.take('{')) {
        while (!p.take('}')) {
          if (!p.peek() || p.peek() === ')') p.need('}');
          const at = p.index(),
            k = p.name();
          p.need(':');
          prop(k, at);
          if (p.peek() !== '}') p.need(',');
        }
      } else
        keys.forEach((k, i) => {
          if (p.peek() === ')') {
            const fallback =
              {
                x: 'cx',
                y: 'cy',
                width: '40',
                height: '40',
                radius: '20',
                size: '30',
                index: '0',
                sides: '6',
                source: 'selection',
              }[k] || '0';
            const offset = p.token(p.index()).offset;
            p.error('Missing ' + k + ' in ' + kind, p.index(), {
              start: offset,
              end: offset,
              text: (i ? ', ' : '') + fallback,
            });
          }
          if (i) p.need(',');
          prop(k, p.index());
        });
      p.need(')');
      while (p.take('.')) {
        const at = p.index(),
          k = p.name();
        p.need('(');
        if (kind === 'path' && ['line', 'curve', 'close'].includes(k)) {
          if (closed) p.error('Path already closed', at);
          if (k === 'close') closed = true;
          else {
            const cmds = [];
            for (let j = 0; j < (k === 'line' ? 2 : 6); j++) {
              if (j) p.need(',');
              cmds.push(expression(vars));
            }
            segments.push(cmds);
          }
        } else if (k === 'move') {
          prop('x', at);
          p.need(',');
          prop('y', at);
        } else prop(k, at);
        p.need(')');
      }
      p.take(';');
      for (const k of keys) if (!fields.has(k)) p.error('Missing ' + k, start);
      return (e, out) => {
        if (out.length >= 1000) p.error('Limit of 1,000 shapes', start);
        const o = { kind, fill: [60, 64, 230], opacity: 1, rotation: 0, weight: 1 };
        for (const [k, f] of fields) o[k] = f(e);
        if (fields.has('fill')) o.painted = true;
        if (kind === 'copy') {
          if (!Number.isInteger(o.source) || o.source < 0 || !context.sources?.length)
            p.error('Select a vector shape or curve', start);
          const source = context.sources[o.source % context.sources.length];
          o.x ??= source.x;
          o.y ??= source.y;
          o.width = source.w;
          o.height = source.h;
          o.parts = source.parts;
          if (!o.painted) o.fill = source.fill;
          if (!fields.has('stroke')) o.stroke = source.stroke;
          if (!fields.has('weight')) o.weight = source.weight;
        }
        if (kind === 'letter') {
          if (!context.chars?.length || !(o.size > 0) || !Number.isInteger(o.index) || o.index < 0)
            p.error('Check text, letter index and size', start);
          o.char = context.chars[o.index % context.chars.length];
          o.width = o.size * 0.72;
          o.height = o.size;
        }
        if (kind === 'path') {
          if (!segments.length) p.error('Add .line(x,y) or .curve(...)', start);
          o.segments = segments.map((row) => row.map((fn, i) => fn(e) - (i % 2 ? o.y : o.x)));
          o.closed = closed;
        }
        if (kind === 'polygon' && (!Number.isInteger(o.sides) || o.sides < 3 || o.sides > 128))
          p.error('Use 3–128 sides', start);
        if (
          o.opacity < 0 ||
          o.opacity > 1 ||
          o.weight <= 0 ||
          o.weight > 10000 ||
          keys.some((k) => Math.abs(o[k]) > 1e6) ||
          o.radius < 0 ||
          o.width < 0 ||
          o.height < 0
        )
          p.error('Check dimensions, weight and opacity (0…1)', start);
        out.push(o);
      };
    }
    function loop(outer, depth) {
      if (depth > 2) p.error('Use at most three nested loops');
      const [index, ratio, size] = [
        ['i', 't', 'n'],
        ['j', 'u', 'm'],
        ['k', 'v', 'l'],
      ][depth];
      if ([index, ratio, size].some((k) => outer.has(k)))
        p.error('Loop variables already used: ' + [index, ratio, size].join(', '));
      const at = p.index();
      p.need('repeat');
      p.need('(');
      const count = expression(outer);
      const arrow = p.take(',');
      if (arrow) {
        p.need(index);
        p.need('=>');
      } else p.need(')');
      p.need('{');
      const vars = new Set([...outer, index, ratio, size]),
        body = [];
      let hasShape = false;
      while (!p.take('}')) {
        if (!p.peek() || p.peek() === ')') p.need('}');
        if (p.take('log')) {
          p.need('(');
          const value = expression(vars);
          p.need(')');
          p.take(';');
          body.push((e) => {
            const val = value(e);
            if (context.logs.length < 8) context.logs.push('i ' + e.i + ' = ' + Number(val.toFixed(3)));
          });
        } else if (p.take('const')) declare(vars, body, false);
        else {
          hasShape = true;
          body.push(p.peek() === 'repeat' ? loop(vars, depth + 1) : shape(vars));
        }
      }
      if (arrow) p.need(')');
      p.take(';');
      if (!hasShape) p.error('Add at least one shape', at);
      return (e, out) => {
        const n = Math.round(count(e));
        if (!Number.isFinite(n) || n < 1 || n > 1000) p.error('Use 1–1,000 repetitions', at);
        e[size] = n;
        for (let i = 0; i < n; i++) {
          e[index] = i;
          e[ratio] = i / Math.max(1, n - 1);
          for (const fn of body) {
            if (--fuel < 0) p.error('Sketch too complex', at);
            fn(e, out);
          }
        }
      };
    }
    const direct = [];
    while (p.peek() === 'selection') direct.push(selected(names));
    const run = direct.length ? (e, out) => direct.forEach((fn) => fn(e, out)) : loop(names, 0);
    const stack = [];
    while (p.peek()) {
      if (stack.length >= 20) p.error('Limit of 20 modifiers');
      const at = p.index(),
        op = p.name();
      if (
        editsSelection &&
        ![
          'move',
          'rotate',
          'scale',
          'attract',
          'repel',
          'flow',
          'separate',
          'track',
          'baseline',
          'along',
        ].includes(op)
      )
        p.error('Use copy(i) for modifiers that create or recolor shapes', at);
      if (!Object.prototype.hasOwnProperty.call(ops, op))
        typo(at, Object.keys(ops), 'Unknown modifier ' + op);
      const vars = ['separate', 'subdivide'].includes(op)
        ? names
        : new Set([...names, 'x', 'y', 'distance', 'i', 't', 'n']);
      const args = [];
      p.need('(');
      for (let j = 0; j < ops[op]; j++) {
        if (j) p.need(',');
        args.push(expression(vars));
      }
      p.need(')');
      p.take(';');
      stack.push({ op, args: (e) => args.map((f) => f(e)), at });
    }
    p.finish();
    return {
      sliders,
      editsSelection,
      run(w, h, seed, values, ctx = {}) {
        context = { ...ctx, seed, edits: new Map(), logs: [], chars: Array.from(ctx.text || 'AFFINITY') };
        const first = ctx.sources?.[0];
        seedValue = seed;
        fuel = 50000;
        const e = Object.assign(
          Object.create(null),
          {
            w,
            h,
            cx: w / 2,
            cy: h / 2,
            time: ctx.time ?? 0,
            frame: ctx.frame ?? 0,
            seed,
            selection: 0,
            selectedItems: ctx.selectedItems ?? [],
            letters: context.chars.length,
            objects: ctx.sources?.length || 0,
            ax: first?.x ?? w / 2,
            ay: first?.y ?? h / 2,
            pi: Math.PI,
            tau: Math.PI * 2,
            random: randomSource(seed),
          },
          values,
        );
        for (const fn of init) fn(e);
        let out = [];
        run(e, out);
        let work = 0;
        for (const { op, args, at } of stack) {
          work += op === 'separate' ? out.length ** 2 : out.length;
          if (work > 65000) p.error('Too much work in the stack', at);
          out = located(at, () => modify(out, op, args, e, context))();
        }
        let cost = 0;
        for (const o of out) {
          if (
            o.kind === 'selected' &&
            (!(o.opacity >= 0 && o.opacity <= 1) || o.scale < 0.001 || o.scale > 100)
          )
            fail('Use scale 0.001–100 and opacity 0–1.');
          if (
            ![o.x, o.y, o.scale ?? 1, o.rotation].every((v) => Number.isFinite(v) && Math.abs(v) < 1e7) ||
            Math.abs(o.scale ?? 1) > 1000 ||
            radiusOf(o) > 1e6
          )
            fail('Check transform bounds.');
          cost += o.sides || o.segments?.length || o.parts?.reduce((n, c) => n + c.segs.length, 0) || 1;
          if (cost > 20000) fail('Limit of 20,000 path segments.');
        }
        this.logs = context.logs;
        this.cost = cost;
        this.variables = [...names]
          .filter(
            (k) =>
              !(
                k in
                {
                  w,
                  h,
                  cx: 1,
                  cy: 1,
                  pi: 1,
                  tau: 1,
                  time: 1,
                  frame: 1,
                  seed: 1,
                  selection: 1,
                  letters: 1,
                  objects: 1,
                  ax: 1,
                  ay: 1,
                }
              ),
          )
          .map((k) => k + ' = ' + Number(e[k].toFixed(3)));
        return out;
      },
    };
  }
  function rainbow(hue) {
    const h = (((hue % 360) + 360) % 360) / 60;
    return [0, 4, 2].map((n) =>
      Math.round(40 + 205 * Math.max(0, Math.min(1, Math.abs(((h + n) % 6) - 3) - 1))),
    );
  }

  const lessons = [
    [
      'Starter',
      `repeat(12) {
  circle(w*(0.1+0.8*t), cy, 5+i)
    .fill("#99FF66").stroke(#224433).weight(2)
}`,
    ],
    [
      'Noise field',
      `const scale = slider(1,8,3)
repeat(18) {
  repeat(12) {
    const z = noise(t*scale,u*scale)
    rect(w*(.1+.8*t),h*(.1+.8*u),w*.035,h*.045)
      .fill(gradient(#8040FF,#99FF66))
      .rotate(180*z).opacity(z)
  }
}`,
    ],
    [
      'Silk',
      `fn wave(a) = sin(a*tau)
repeat(48) {
  bezier(.1*w,h*t, cx,h*wave(t), cx,h*(1-wave(t)), .9*w,h*t)
    .stroke(rainbow(140+t*140)).weight(2)
}`,
    ],
  ];
  function indent(source) {
    let depth = 0;
    return source
      .split('\n')
      .map((line) => {
        const text = line.trim(),
          part = text.split('//')[0];
        const pad = Math.max(0, depth - (part.startsWith('}') ? 1 : 0));
        for (const c of part)
          depth = Math.max(0, Math.min(12, depth + (c === '{' ? 1 : c === '}' ? -1 : 0)));
        return text ? '  '.repeat(pad) + text : '';
      })
      .join('\n');
  }
  function repair(source, edit) {
    let { start, end, text } = edit;
    if (
      start === end &&
      /["']/.test(source[start] || '') &&
      /#[a-f0-9]{6}$/i.test(source.slice(0, start))
    ) {
      start++;
      end++;
    }
    return source.slice(0, start) + text + source.slice(end);
  }
  const studioExamples = [
    [
      'Orbit · timeline',
      `const turns = slider(1, 6, 3)
repeat(100) {
  const a = tau*(turns*t + time)
  const r = min(w,h)*(.08+.33*t)
  polygon(cx+cos(a)*r,cy+sin(a)*r,4+10*t,6)
    .fill(palette(i,190+time*360,2)).rotate(i*14)
  log(r)
}`,
    ],
    [
      'Custom path',
      `repeat(16) {
  path(cx,cy).curve(0,cy, cx,0, cx,cy)
    .close().fill(rainbow(i*16+160)).opacity(.45)
    .rotate(i*360/n).scale(.82)
}`,
    ],
    [
      'Flow field',
      `repeat(25) {
  repeat(18) {
    rect(w*(.1+.8*t),h*(.1+.8*u),w*.026,4)
      .fill(palette(i+j,188,0))
  }
}
flow(16,3+time)`,
    ],
    [
      'Magnetic field',
      `repeat(20) {
  repeat(15) { circle(w*(.1+.8*t),h*(.1+.8*u),5).fill(rainbow(140+120*t)) }
}
repel(ax,ay,.5*exp(-distance/140))
attract(cx,cy,.08)`,
    ],
    [
      'Packed circles',
      `repeat(90) {
  circle(random(.25*w,.75*w),random(.25*h,.75*h),random(7,18))
    .fill(palette(i,245,4))
}
separate(3)`,
    ],
    [
      'Subdivision',
      `repeat(1) { rect(cx,cy,w*.85,h*.85) }
subdivide(6)
scale(.95)
tint(195+125*noise(x/80,y/80))`,
    ],
    ...['Delaunay', 'Voronoi'].map((name) => [
      name,
      `repeat(80) {
  circle(random(.05*w,.95*w),random(.06*h,.94*h),3)
    .fill(palette(i,180,0))
}
${name.toLowerCase()}()`,
    ]),
    [
      'Kaleidoscope',
      `repeat(10) {
  triangle(cx+40+t*min(w,h)*.3,cy+12*t,18,12+40*t)
    .rotate(t*80).fill(rainbow(255+t*120)).opacity(.8)
}
kaleido(9)`,
    ],
    [
      'Procedural type',
      `const size = .82*w/letters
repeat(letters) {
  letter(i,.08*w+i*size,cy,size*.97).fill(palette(i,225,0))
}
baseline(.13*h*sin(tau*(t+time)))
rotate(18*cos(tau*(t+time)))
scale(.8+.24*sin(tau*t))
track(size*.02)`,
    ],
    [
      'Selection · stack',
      `repeat(objects) { copy(i) }
rotate(45*t)
scale(.65+.35*t)
move(0,30*sin(t*tau+time*tau))`,
    ],
    [
      'Selection · orbit',
      `repeat(24) {
  copy(selection).move(cx+.32*h*cos(i*tau/n),cy+.32*h*sin(i*tau/n))
    .rotate(i*360/n).scale(30/min(w,h)).fill(rainbow(160+180*t))
}`,
    ],
    [
      'Selection · path',
      `repeat(48) {
  rect(0,0,7,10+30*t).fill(rainbow(180+140*t))
}
along(1)`,
    ],
    [
      'Selection · image',
      `repeat(34) {
  repeat(24) {
    rect(w*(.03+.94*t),h*(.03+.94*u),w*.025,h*.036)
  }
}
image(.2,90)`,
    ],
  ];
  function selectedSources(nodes, box) {
    const sources = [];
    let segments = 0,
      visited = 0;
    function visit(node) {
      if (++visited > 500) fail('Select a smaller group.');
      if (node.isGroupNode || node.isContainerNode) {
        for (const child of node.children) visit(child);
        return;
      }
      const original = node.curvesInterface?.polyCurve;
      if (!original) return;
      const pc = original.clone();
      pc.transform(node.baseToSpreadTransform);
      const b = node.getSpreadBaseBox(false),
        cx = b.x + b.width / 2,
        cy = b.y + b.height / 2;
      const pair = (p) => [p.x - cx, p.y - cy];
      const parts = [];
      for (const curve of pc.curves) {
        const segs = [];
        let start;
        for (const z of curve.beziers) {
          if (++segments > 1600) fail('Selection exceeds 1,600 segments. Simplify first.');
          start ??= pair(z.start);
          segs.push([...pair(z.c1), ...pair(z.c2), ...pair(z.end)]);
        }
        if (start) parts.push({ start, segs, closed: curve.isClosed });
      }
      function rgb(fd) {
        try {
          const c = fd?.fill?.colour?.rgba8;
          return c ? [c.r, c.g, c.b] : null;
        } catch {
          return null;
        }
      }
      const stroke = node.hasPenFill ? rgb(node.penFillDescriptor) : null;
      if (parts.length)
        sources.push({
          parts,
          x: cx - box.x,
          y: cy - box.y,
          w: b.width,
          h: b.height,
          fill: node.hasBrushFill ? rgb(node.brushFillDescriptor) || [65, 80, 225] : null,
          stroke,
          weight: Math.max(0.1, node.lineWeight || 1),
        });
    }
    nodes.forEach(visit);
    return sources;
  }
  function sampleImage(node) {
    if (!node) fail('Select a photo or image layer.');
    const { NodeRenderingEngine, NodeRenderingEngineOptions, RasterFormat } = require('/rasterobject');
    const box = node.getSpreadBaseBox(false),
      o = NodeRenderingEngineOptions.create();
    o.scale = 64 / Math.max(1, box.width, box.height);
    const pb = NodeRenderingEngine.create(node, RasterFormat.RGBA8, o).createCompatibleBuffer(true);
    const w = pb.width,
      h = pb.height;
    if (!w || !h || w * h > 16384) fail('Cannot sample this layer.');
    const bytes = new Uint8Array(pb.buffer),
      rgb = [];
    for (let i = 0; i < w * h * 4; i += 4)
      for (let k = 0; k < 3; k++) rgb.push(Math.min(255, bytes[i + k] + 255 - bytes[i + 3]));
    return { w, h, rgb };
  }
  function selectedText(node) {
    if (!node?.isTextNode) return '';
    const si = node.storyInterface,
      r = si.storyRange;
    return si.story.getText(r.begin, Math.min(160, r.end - r.begin)).trim();
  }
  function validState(data) {
    const finite = (n) => Number.isFinite(n) && Math.abs(n) <= 1e7;
    const array = (a, n) => Array.isArray(a) && a.length === n && a.every(finite);
    const rgb = (a) =>
      a == null || (array(a, 3) && a.every((n) => Number.isInteger(n) && n >= 0 && n <= 255));
    if (
      !data ||
      typeof data.code !== 'string' ||
      data.code.length > 6000 ||
      !Number.isInteger(data.seed) ||
      data.seed < 0 ||
      data.seed > 999999 ||
      !array(data.values, 3) ||
      data.values.some((n) => n < 0 || n > 100)
    )
      return false;
    if (data.time !== undefined && (!finite(data.time) || data.time < 0 || data.time > 1)) return false;
    if (data.frame !== undefined && (!Number.isInteger(data.frame) || data.frame < 0 || data.frame > 24))
      return false;
    if (data.text !== undefined && (typeof data.text !== 'string' || data.text.length > 512)) return false;
    if (data.fontName !== undefined && (typeof data.fontName !== 'string' || data.fontName.length > 256))
      return false;
    if (data.sources) {
      let count = 0;
      if (!Array.isArray(data.sources) || data.sources.length > 500) return false;
      for (const s of data.sources) {
        if (
          !s ||
          ![s.x, s.y, s.w, s.h, s.weight].every(finite) ||
          !rgb(s.fill) ||
          !rgb(s.stroke) ||
          !Array.isArray(s.parts) ||
          !s.parts.length
        )
          return false;
        for (const part of s.parts) {
          if (
            !part ||
            typeof part.closed !== 'boolean' ||
            !array(part.start, 2) ||
            !Array.isArray(part.segs) ||
            !part.segs.length ||
            !part.segs.every((row) => array(row, 6))
          )
            return false;
          count += part.segs.length;
          if (count > 1600) return false;
        }
      }
    }
    if (data.image) {
      const { w, h, rgb } = data.image;
      if (
        ![w, h].every((n) => Number.isInteger(n) && n > 0) ||
        w * h > 16384 ||
        !array(rgb, 3 * w * h) ||
        !rgb.every((n) => n >= 0 && n <= 255 && Number.isInteger(n))
      )
        return false;
    }
    return true;
  }
  const key = 'ccs.sketch';
  function saved(node) {
    try {
      const tag = node.tagInterface;
      if (!tag?.hasKey(key)) return;
      const raw = tag.getValueForKey(key);
      if (raw.length > 400000) return;
      const data = JSON.parse(raw);
      if (validState(data)) return data;
    } catch {}
  }
  function draw(item, box) {
    const { kind, x, y, radius, fill, opacity, rotation, stroke, weight, scale = 1 } = item;
    if (!scale) return;
    const color = ([r, g, b]) => Colour.createRGBA8({ r, g, b, alpha: Math.round(opacity * 255) });
    const solid = (rgb) => FillDescriptor.createSolid(color(rgb));
    const line = () => require('/linestyle').LineStyleDescriptor.createDefault(weight);
    const w = radius !== undefined ? radius * 2 : item.width,
      h = radius !== undefined ? radius * 2 : item.height;
    const xf = around(0, 0, x + box.x, y + box.y, scale, rotation);
    function place(def) {
      def.transform = item.flip ? xf.multiply(Transform.createScale(-1, 1)) : xf;
      return def;
    }
    let brush;
    if (fill?.from) {
      const { GradientFill, GradientFillType } = require('/fills');
      const gradient = require('/colours').Gradient.create(
        [fill.from, fill.to].map((rgb, position) => ({
          position,
          midpoint: 0.5,
          smoothness: 0,
          colour: color(rgb),
        })),
      );
      const tr = Transform.createIdentity(),
        span = w || 100;
      tr.data[0] = span;
      tr.data[4] = span;
      tr.data[2] = -span / 2;
      brush = FillDescriptor.create(
        GradientFill.create(gradient, GradientFillType.Linear),
        false,
        tr,
        solid(fill.from).blendMode,
        false,
      );
    } else brush = fill ? solid(fill) : FillDescriptor.createNone();
    if (kind === 'letter') {
      if (!item.char.trim()) return;
      const sb = require('/storybuilder').StoryBuilder.create(),
        ga = require('/glyphatts').GlyphAtts.create();
      ga.height = item.size;
      ga.brushFill = brush;
      if (item.font) ga.font = item.font;
      sb.setGlyphAtts(ga);
      sb.addText(item.char);
      return place(require('/nodes').ArtTextNodeDefinition.createFromStoryBuilder({ x: 0, y: 0 }, sb));
    }
    if (['copy', 'polygon', 'path', 'bezier'].includes(kind)) {
      const { CurveBuilder, PolyCurve } = require('/geometry'),
        pc = PolyCurve.create();
      const parts = item.parts || [];
      if (kind === 'polygon') {
        const points = Array.from({ length: item.sides }, (_, i) => [
          radius * Math.sin((i * 2 * Math.PI) / item.sides),
          -radius * Math.cos((i * 2 * Math.PI) / item.sides),
        ]);
        parts.push({ start: points[0], segs: points.slice(1), closed: true });
      } else if (kind === 'path') parts.push({ start: [0, 0], segs: item.segments, closed: item.closed });
      else if (kind === 'bezier')
        parts.push({
          start: [0, 0],
          segs: [[item.x1 - x, item.y1 - y, item.x2 - x, item.y2 - y, item.x3 - x, item.y3 - y]],
        });
      for (const part of parts) {
        const cb = CurveBuilder.create();
        cb.beginXY(...part.start);
        for (const row of part.segs) {
          if (row.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7)) fail('Path too large.');
          if (row.length === 2) cb.lineToXY(...row);
          else cb.addBezierXY(...row);
        }
        if (part.closed) cb.close();
        pc.addCurve(cb.createCurve());
      }
      const open = kind === 'bezier' || (kind === 'path' && !item.closed);
      const pen = stroke || (open ? fill?.from || fill : null);
      return place(
        require('/nodes').PolyCurveNodeDefinition.create(
          pc,
          open ? FillDescriptor.createNone() : brush,
          pen ? solid(pen) : FillDescriptor.createNone(),
          pen ? line() : require('/linestyle').LineStyleDescriptor.createDefault(0),
        ),
      );
    }
    if (!w || !h) return;
    const shape =
      kind === 'circle'
        ? ShapeEllipse.create()
        : kind === 'rect'
          ? ShapeRectangle.create()
          : ShapeTriangle.create();
    return place(
      ShapeNodeDefinition.create(
        shape,
        new Rectangle(-w / 2, -h / 2, w, h),
        brush,
        stroke ? solid(stroke) : undefined,
        stroke ? line() : undefined,
      ),
    );
  }

  function serialize(state) {
    const data = JSON.stringify(state);
    if (data.length > 400000) fail('Large source. Simplify the selection or bake.');
    return data;
  }
  function main() {
    const doc = Document.current;
    if (!doc) fail('Open a document first.');
    const targets = [doc.currentSpread, ...Array.from(doc.artboards, (a) => a.node)];
    let parent = doc.selection.length ? doc.selection.at(0).node : null,
      original,
      initial;
    while (parent && !parent.isSpreadNode && !parent.artboardInterface?.isArtboardEnabled) {
      if (!initial && doc.selection.length === 1) {
        initial = saved(parent);
        if (initial) original = parent;
      }
      parent = parent.parent;
    }
    const inputNodes = Array.from({ length: doc.selection.length }, (_, i) => doc.selection.at(i).node);
    const textNode = inputNodes.find((n) => n.isTextNode);
    const defaultText = selectedText(textNode) || 'AFFINITY';
    let font;
    if (textNode)
      try {
        const si = textNode.storyInterface;
        font = si.story.getGlyphAtts(si.storyRange.begin).font;
      } catch {}
    const inputFont = font;
    function fontFor(name) {
      if (!name || name === inputFont?.postscriptName) return inputFont;
      return require('/fonts').Font.all.find((f) => f.postscriptName === name);
    }
    if (initial?.fontName) font = fontFor(initial.fontName);
    const gallery = [...studioExamples, ...examples, ...lessons];
    if (inputNodes.length && !initial) gallery.unshift(...selectionExamples);
    if (initial) gallery.unshift(['Selected sketch', initial.code]);
    const dialog = Dialog.create(title + ' 3');
    dialog.initialWidth = 940;
    const left = dialog.addColumn(),
      right = dialog.addColumn(),
      editor = left.addGroup('Sketch + modifier stack');
    const example = editor.addComboBox(
      'Source',
      gallery.map((x) => x[0]),
      0,
    );
    const code = editor.addTextBox('', gallery[0][1]);
    code.isFullWidth = true;
    code.isMultiLine = true;
    code.rowSpan = 10;
    const consoleGroup = left.addGroup('Live console');
    const status = note(consoleGroup, ''),
      detail = note(consoleGroup, '');
    const more = note(consoleGroup, '');
    function buttons(group, labels) {
      const stack = group.addColumnStack();
      return labels.map((label) => stack.addColumn().addGroup('').addButton(label));
    }
    const [fix, format, restore, undo] = buttons(editor, ['Fix', 'Indent', 'Restore', 'Undo tool']);
    const tools = left.addGroup('Modifiers · applied from top to bottom');
    const snippets = [
      'move(0,30*sin(t*tau))',
      'rotate(90*t)',
      'scale(.5+t)',
      'tint(180+140*t)',
      'attract(ax,ay,.25)',
      'repel(ax,ay,.3)',
      'flow(30,3)',
      'along(1)',
      'separate(2)',
      'image(.25,65)',
      'subdivide(4)',
      'radial(6)',
      'mirror(0)',
      'kaleido(5)',
      'delaunay()',
      'voronoi()',
      'baseline(30*sin(t*tau))',
      'track(1)',
    ];
    const choice = tools.addComboBox('Append', snippets, 0);
    const [append, open, save] = buttons(tools, ['Add modifier', 'Load JSON', 'Save JSON']);
    const g = right.addGroup('Output');
    const target = g.addComboBox(
      'Canvas',
      targets.map((n, i) => (i ? n.userDescription || 'Artboard ' + i : 'Current spread')),
      Math.max(
        0,
        targets.findIndex((n) => parent && n.isSameNode(parent)),
      ),
    );
    const words = g.addTextBox('Type', initial?.text ?? defaultText);
    const seed = number(g, 'Seed', initial?.seed ?? 42, 999999);
    const [randomize] = buttons(g, ['Randomize seed']);
    const locked = g.addSwitch('Lock seed', false);
    const clock = number(g, 'Time (%)', (initial?.time ?? 0) * 100, 100);
    clock.precision = 2;
    const output = g.addComboBox(
      'On OK',
      ['Current canvas', 'Frames → new document', 'Variations → new document'],
      0,
    );
    const frames = number(g, 'Artboards', 4, 24);
    frames.isVisible = false;
    const live = g.addSwitch('Live preview · off for Before', true);
    const bake = g.addSwitch('Bake without source code', false);
    const hide = inputNodes.length ? g.addSwitch('Hide input on apply', false) : null;
    const params = right.addGroup('Parameters'),
      valuesLabel = note(params, '');
    const fields = ['A', 'B', 'C'].map((k) => number(params, k + ' (%)', 0, 100));
    fields.forEach((f) => (f.precision = 3));
    const help = right.addGroup('Syntax');
    const hints = [
      ['Console', 'log(value) inside repeat · up to eight samples', 'Use time (0–1) or frame (0-based)'],
      [
        'Edit originals',
        'selection[0].move(40,0).rotate(15)',
        'repeat(selection.length) { selection[i].scale(1+t) }',
      ],
      ['Selection', 'copy(selection).move(cx,cy).scale(.5)', 'copy(i) cycles through vector leaves'],
      ['Paths', 'path(0,0).line(30,0).line(0,30).close()', '.curve(x1,y1,x2,y2,x3,y3)'],
      ['Palette', 'palette(index, hue, scheme)', '0 neighbours · 1 pair · 2 triad · 3 square · 4 split'],
      ['Stack', 'After repeat: x, y, i, t, n, distance', 'ax, ay = first selected vector centre'],
      ['Shapes', 'circle(cx, cy, 20)', 'rect(x, y, width, height)'],
      ['Colors', '.fill(gradient(#6633FF, #99FF66))', '.stroke(#112233).weight(2)'],
      ['Transforms', '.rotate(45).opacity(0.5)', 'Angles in degrees · opacity 0–1'],
      ['Loops', 'repeat(10) { circle(i*20, cy, 8) }', 'Index / progress · i/t, j/u, k/v'],
      ['Sliders', 'const size = slider(1, 50, 20)', 'Declare above repeat()'],
      ['Functions', 'fn wave(x) = sin(x*tau)', 'noise(x, y) · random(min, max)'],
      ['Curves', 'bezier(x,y, x1,y1, x2,y2, x3,y3)', 'Start, two controls, end'],
    ];
    const hint = help.addComboBox(
        'Guide',
        hints.map((a) => a[0]),
        0,
      ),
      one = note(help, hints[0][1]),
      two = note(help, hints[0][2]);
    hint.onValueChangedHandler = () => {
      one.text = hints[hint.selectedIndex][1];
      two.text = hints[hint.selectedIndex][2];
    };
    const drafts = new Map();
    let current = 0,
      signature = '',
      pending = initial?.values,
      last,
      previous,
      edit,
      active = false,
      busy = false,
      validDraft = false;
    let assets = {},
      cache = { sources: initial?.sources, image: initial?.image },
      frameIndex = initial?.frame ?? 0;
    const selectionInfo = inputNodes.map((node, i) => {
      const b = node.getSpreadBaseBox(false);
      return {
        x: b.x + b.width / 2,
        y: b.y + b.height / 2,
        width: b.width,
        height: b.height,
        opacity: node.globalOpacity,
        blocked:
          node.isLocked ||
          node.artboardInterface?.isArtboardEnabled ||
          !!doc.selection.at(i).subSelectionCount,
      };
    });
    function assetContext(box) {
      const src = code.text.replace(/\/\/[^\n]*/g, '');
      const wantsVectors = /\b(copy|along|ax|ay|objects)\b/.test(src);
      if (wantsVectors && !cache.sources) {
        const nodes = inputNodes.filter((n) => !original || !n.isSameNode(original));
        cache.sources = selectedSources(nodes, box);
      }
      if (/\bimage\s*\(/.test(src) && !cache.image)
        cache.image = sampleImage(original ? null : inputNodes[0]);
      return {
        sources: wantsVectors ? cache.sources : undefined,
        image: /\bimage\s*\(/.test(src) ? cache.image : undefined,
      };
    }
    const snapshot = () => ({
      code: code.text,
      seed: seed.value,
      values: fields.map((f) => f.value),
      time: clock.value / 100,
      frame: frameIndex,
      text: words.text,
      fontName: font?.postscriptName,
      ...assets,
    });
    function load(state) {
      code.text = state.code;
      seed.value = state.seed;
      pending = state.values;
      signature = '';
      words.text = state.text ?? defaultText;
      font = fontFor(state.fontName);
      clock.value = (state.time ?? 0) * 100;
      frameIndex = state.frame ?? 0;
      cache = { sources: state.sources, image: state.image };
    }
    function compute(state, box, program = sketch(state.code)) {
      const values = Object.create(null);
      program.sliders.forEach((s, i) => (values[s.id] = s.lo + ((s.hi - s.lo) * state.values[i]) / 100));
      const selectedItems = selectionInfo.map((o) => ({ ...o, x: o.x - box.x, y: o.y - box.y }));
      const items = program.run(box.width, box.height, state.seed, values, { ...state, selectedItems });
      if (items.some((o) => o.kind === 'selected' && o.blocked))
        fail('Use the Move Tool to select whole unlocked objects.');
      return {
        items,
        state,
        cost: program.cost,
        log: [...program.variables, ...program.logs].join(' · '),
      };
    }
    function command(canvas, model, bake, hideNode) {
      const box = canvas.spreadBaseBox;
      const add = Add.create();
      add.setInsertionTarget(canvas);
      const batch = Batch.create();
      let drawn = 0,
        edited = 0;
      for (const item of model.items) {
        if (item.kind === 'selected') {
          const original = selectionInfo[item.id],
            node = inputNodes[item.id];
          const tx = item.x + box.x,
            ty = item.y + box.y;
          const move = tx !== original.x || ty !== original.y || item.scale !== 1 || item.rotation !== 0;
          if (move)
            batch.addCommand(
              C.createTransform(
                node.selfSelection,
                around(original.x, original.y, tx, ty, item.scale, item.rotation),
              ),
            );
          if (item.opacity !== original.opacity)
            batch.addCommand(C.createSetOpacity(node.selfSelection, item.opacity));
          if (move || item.opacity !== original.opacity) edited++;
          continue;
        }
        if (item.kind === 'letter' && font) item.font = font;
        const def = draw(item, box);
        if (def) {
          add.addNode(def);
          drawn++;
        }
      }
      const direct = model.items.some((o) => o.kind === 'selected');
      if (!drawn && !direct) fail('No visible objects. Check size and text.');
      if (drawn) {
        if (hideNode)
          for (const n of hideNode) batch.addCommand(C.createSetVisibility(n.selfSelection, false));
        batch.addCommand(add.createCommand(true));
        if (
          bake &&
          model.items.some((item) => ['letter', 'circle', 'rect', 'triangle'].includes(item.kind))
        )
          batch.addCommand(C.createConvertToCurves(null));
        if (drawn > 1) batch.addCommand(C.createGroupNodes(null));
        batch.addCommand(
          C.createSetDescription(null, title + ' · ' + drawn + ' · Seed ' + model.state.seed),
        );
        if (!bake && !direct)
          batch.addCommand(C.createSetTagValueForKey(null, key, serialize(model.state)));
      }
      return {
        cmd: drawn || edited ? batch.createCommand() : null,
        message: direct
          ? edited + ' originals changed · ' + drawn + ' new objects'
          : drawn + ' / 1000 objects · seed ' + model.state.seed + ' · time ' + model.state.time.toFixed(2),
        log: model.log,
      };
    }
    function build() {
      const program = sketch(code.text);
      output.isEnabled = bake.isEnabled = !program.editsSelection;
      if (hide) hide.isEnabled = !program.editsSelection;
      if (program.editsSelection) {
        output.selectedIndex = 0;
        frames.isVisible = false;
        if (!inputNodes.length) fail('Select objects before running the sketch.');
      }
      const specData = program.sliders;
      const spec = JSON.stringify(specData);
      fields.forEach((field, i) => {
        const s = specData[i];
        field.isVisible = !!s;
        if (s && signature !== spec) field.value = pending?.[i] ?? (100 * (s.start - s.lo)) / (s.hi - s.lo);
      });
      signature = spec;
      pending = null;
      params.isVisible = specData.length > 0;
      valuesLabel.text = specData
        .map(
          (s, i) =>
            'ABC'[i] +
            ' · ' +
            s.id +
            ' = ' +
            Number((s.lo + ((s.hi - s.lo) * fields[i].value) / 100).toFixed(3)),
        )
        .join('   ');
      const canvas = targets[target.selectedIndex],
        box = canvas.spreadBaseBox;
      assets = assetContext(box);
      const state = snapshot();
      if (!validState(state)) fail('Check seed, text (512 characters) and source bounds.');
      return command(
        canvas,
        compute(state, box, program),
        !program.editsSelection && bake.value,
        !program.editsSelection && hide?.value && !output.selectedIndex
          ? original
            ? [original]
            : inputNodes
          : null,
      );
    }
    function series() {
      const count = Math.round(frames.value);
      if (count < 2 || count > 24) fail('Choose 2–24 boards.');
      const box = targets[target.selectedIndex].spreadBaseBox;
      const state = snapshot(),
        models = [];
      let total = 0,
        cost = 0;
      const timeline = output.selectedIndex === 1;
      for (let j = 0; j < count; j++) {
        const next = {
          ...state,
          frame: j,
          time: timeline ? j / (count - 1) : state.time,
          seed: timeline ? state.seed : (state.seed + j) % 1000000,
        };
        const model = compute(next, box);
        total += model.items.length;
        cost += model.cost;
        if (total > 4800 || cost > 60000) fail('Series too complex. Reduce count or objects.');
        models.push(model);
      }
      const opts = require('/document').NewDocumentOptions.createDefault();
      opts.units = UnitType.Pixel;
      opts.width = box.width;
      opts.height = box.height;
      opts.dpi = doc.dpi;
      opts.createArtboard = false;
      const result = Document.create(opts);
      if (!result) fail('Could not open a new document.');
      try {
        const boards = [];
        for (let i = 0; i < models.length; i++) {
          const shape = ShapeNodeDefinition.createDefault();
          shape.shape = ShapeRectangle.create();
          shape.setBoundingRectangle(
            new Rectangle(
              (i % 4) * (box.width + 48),
              Math.floor(i / 4) * (box.height + 48),
              box.width,
              box.height,
            ),
          );
          shape.userDescription = timeline ? 'Frame ' + (i + 1) : 'Seed ' + models[i].state.seed;
          const add = C.createAddArtboard(shape);
          result.executeCommand(add);
          const board = add.newNodes.find((n) => n.artboardInterface?.isArtboardEnabled);
          if (!board) fail('Could not create artboard.');
          result.executeCommand(command(board, models[i], bake.value, null).cmd);
          boards.push(board);
        }
        result.selection = boards;
        return result;
      } catch (e) {
        result.close();
        throw e;
      }
    }
    function clear() {
      if (active) {
        doc.executeCommand(C.createClearPreviews());
        active = false;
      }
    }
    function refresh() {
      if (busy) return;
      busy = true;
      edit = null;
      validDraft = false;
      try {
        if (!live.value) clear();
        const result = build();
        clear();
        if (live.value && result.cmd) {
          active = true;
          doc.executeCommand(result.cmd, true);
        }
        status.text = result.message;
        detail.text =
          result.log.slice(0, 64) ||
          (!output.isEnabled
            ? 'OK updates originals. Save JSON to reuse the code.'
            : bake.value
              ? 'Baked output has no sketch data.'
              : 'Select the result and run again to edit.');
        more.text = result.log.slice(64, 128);
        last = snapshot();
        validDraft = true;
      } catch (e) {
        more.text = '';
        status.text = String(e.message || e).slice(0, 68);
        edit = e.edit;
        if (!edit && e.offset !== undefined && /Unknown function/.test(e.message)) {
          const id = code.text.slice(e.offset).match(/^\w+/)?.[0];
          const choices = [
            'sin',
            'cos',
            'tan',
            'sqrt',
            'lerp',
            'clamp',
            'random',
            'noise',
            'floor',
            'round',
            'ceil',
            'abs',
            'atan2',
            'min',
            'max',
            'log',
            'exp',
            'pow',
          ];
          const matched = choices.filter(
            (word) =>
              id && word.length === id.length && [...word].filter((c, i) => c !== id[i]).length === 1,
          );
          if (matched.length === 1) edit = { start: e.offset, end: e.offset + id.length, text: matched[0] };
        }
        const excerpt = e.line
          ? (code.text.split('\n')[e.line - 1] || '')
              .slice(Math.max(0, e.column - 14), e.column + 19)
              .trim()
          : '';
        detail.text =
          (edit ? 'Fix → ' + edit.text + '   ' : '') + excerpt + (active ? ' · Previous preview' : '');
      } finally {
        fix.isEnabled = !!edit;
        restore.isEnabled = !!last && !validDraft;
        undo.isEnabled = !!previous;
        busy = false;
      }
    }
    function change(fn) {
      if (busy) return;
      busy = true;
      try {
        fn();
      } finally {
        busy = false;
      }
      refresh();
    }
    example.onValueChangedHandler = () =>
      change(() => {
        drafts.set(current, { state: snapshot(), last, previous });
        current = example.selectedIndex;
        const draft = drafts.get(current);
        last = draft?.last;
        previous = draft?.previous;
        const incoming = draft?.state ?? { code: gallery[current][1], seed: 42 };
        load(locked.value ? { ...incoming, seed: seed.value } : incoming);
      });
    function tool(fn) {
      change(() => {
        previous = snapshot();
        fn();
      });
    }
    function applyFix() {
      if (edit) tool(() => (code.text = repair(code.text, edit)));
    }
    fix.onClickHandler = applyFix;
    format.onClickHandler = () => tool(() => (code.text = indent(code.text)));
    restore.onClickHandler = () => {
      if (last) tool(() => load(last));
    };
    undo.onClickHandler = () => {
      if (previous)
        change(() => {
          load(previous);
          previous = null;
        });
    };
    append.onClickHandler = () =>
      tool(() => (code.text = code.text.trimEnd() + '\n' + snippets[choice.selectedIndex]));
    randomize.onClickHandler = () => {
      if (!locked.value) tool(() => (seed.value = Math.floor(Math.random() * 1000000)));
    };
    locked.onValueChangedHandler = () => {
      seed.isEnabled = randomize.isEnabled = !locked.value;
    };
    output.onValueChangedHandler = () => {
      frames.isVisible = output.selectedIndex !== 0;
      if (hide) hide.isEnabled = !frames.isVisible;
      refresh();
    };
    target.onValueChangedHandler = () => {
      if (!original) cache.sources = null;
      refresh();
    };
    clock.onValueChangedHandler = () => {
      if (!busy) {
        frameIndex = 0;
        refresh();
      }
    };
    save.onClickHandler = () => {
      try {
        if (!validDraft) fail('Fix the sketch before saving.');
        const name = 'Sketch-' + Date.now() + '-' + Math.floor(Math.random() * 100000) + '.json';
        const json = serialize(snapshot());
        const file = require('/fs').File.create(
          require('/application').app.userDesktopPath + '/' + name,
          'wb',
        );
        try {
          file.writeString(json);
        } finally {
          file.close();
        }
        detail.text = 'Saved to Desktop · ' + name;
      } catch (e) {
        detail.text = String(e.message || e).slice(0, 64);
      }
    };
    open.onClickHandler = () => {
      try {
        const path = require('/application').app.chooseFile();
        if (!path) return;
        const { File } = require('/fs');
        if (!/\.json$/i.test(String(path)) || File.size(String(path)) > 1600000)
          fail('Choose a small sketch JSON file.');
        const state = JSON.parse(File.readAll(String(path)).toString());
        if (!validState(state)) fail('Invalid sketch data.');
        tool(() => load(state));
      } catch (e) {
        detail.text = String(e.message || e).slice(0, 64);
      }
    };
    for (const control of [code, ...fields, live, seed, hide, words, bake])
      if (control) control.onValueChangedHandler = refresh;
    try {
      refresh();
      while (dialog.runModal().value === DialogResult.Ok.value) {
        refresh();
        if (!validDraft) continue;
        busy = true;
        clear();
        try {
          if (output.selectedIndex) series();
          else {
            const { cmd } = build();
            if (cmd) doc.executeCommand(cmd);
          }
          break;
        } catch (e) {
          busy = false;
          status.text = String(e.message || e).slice(0, 75);
        }
      }
    } finally {
      busy = true;
      clear();
    }
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
