// name: Vectorize Effects
// version: 1.2.0
// author: JiriKrblich
// description: Bake color adjustments and geometric live filters into native vector copies, preserving the original artwork.
'use strict';
(function () {
  const { Document, NewDocumentOptions } = require('/document');
  const N = require('/nodes');
  const {
    DocumentCommand: C,
    AddChildNodesCommandBuilder: Add,
    CompoundCommandBuilder: Batch,
  } = require('/commands');
  const { Selection, TextSelection } = require('/selections');
  const { StoryDelta } = require('/storydelta');
  const { Colour, Gradient } = require('/colours');
  const { PixelBuffer, RasterFormat } = require('/rasterobject');
  const { NodeMoveType, NodeChildType } = require('affinity:dom');
  const { Dialog, DialogResult } = require('/dialog');
  const title = 'Vectorize Effects';
  const types = [
    'BlackAndWhite',
    'BrightnessContrast',
    'ColourBalance',
    'Curves',
    'Exposure',
    'HSLShift',
    'Invert',
    'Levels',
    'Normals',
    'Posterise',
    'Recolour',
    'SelectiveColour',
    'ShadowsHighlights',
    'SplitToning',
    'Threshold',
    'ToneCompression',
    'ToneStretch',
    'Vibrance',
    'WhiteBalance',
  ];
  const formats = {
    RGBA8: { fields: 'rgb', max: 255, array: Uint8Array },
    RGBA16: { fields: 'rgb', max: 65535, array: Uint16Array },
    CMYKA8: { fields: 'cmyk', max: 255, array: Uint8Array },
  };
  function fail(s) {
    throw Error(s);
  }
  const same = (a, b) => a.isSameNode(b);
  const children = (n) => Array.from(n.children);
  const stackName = (n) => types.find((k) => n['is' + k + 'AdjustmentRasterNode']);
  const isControl = (n) => n.isAdjustmentRasterNode || n.isFilterRasterNode || n.isMaskRasterNode;
  function checkMask(n) {
    const ri = n.rasterInterface;
    if (!ri) return;
    const kind = String(ri.format);
    if (!['M8', 'M16'].includes(kind) || ri.width * ri.height > 40000000)
      fail(
        'Cannot verify the adjustment mask. Use an unmasked RGB/8, RGB/16 or CMYK/8 adjustment up to 40 MP.',
      );
    const mask = ri.createCompatibleBuffer(true);
    if (new Uint8Array(mask.buffer).some((v) => v !== 255))
      fail('Painted adjustment masks cannot be represented by one color per fill.');
  }
  // Affinity samples the source at each output pixel. Vector paths instead
  // need the forward map. Invert monotone radial profiles by bisection.
  const distortions = ['Twirl', 'PinchPunch', 'Spherical', 'Ripple'];
  function deformation(n, key) {
    const p = n.parameters,
      { x, y } = p.position,
      radius = p.radius,
      v = key === 'Twirl' ? p.angle : p.intensity;
    if (
      n.globalOpacity !== 1 ||
      String(n.blendMode) !== 'Normal' ||
      ![x, y, v].every(Number.isFinite) ||
      (key !== 'Ripple' && (!Number.isFinite(radius) || radius <= 0)) ||
      !v
    )
      fail(key + ' needs a nonzero effect with Normal blending at full opacity.');
    if (key === 'PinchPunch' && Math.abs(v) > 100) fail('Pinch/Punch beyond 100% can fold the contour.');
    const step =
      key === 'Ripple' ? 180 / Math.abs(v) : radius / (key === 'Twirl' ? Math.max(3, Math.abs(v) * 2) : 4);
    function map(q) {
      const dx = q.x - x,
        dy = q.y - y,
        r = Math.hypot(dx, dy);
      if (!r || (key !== 'Ripple' && r >= radius)) return q;
      if (key === 'Twirl' || key === 'Ripple') {
        const angle =
          key === 'Twirl'
            ? v * (1 - r / radius) ** 2
            : ((-(v + 5) * Math.PI) / 7200) * Math.sin((r * v * Math.PI) / 720);
        const c = Math.cos(angle),
          s = Math.sin(angle);
        return { x: x + dx * c - dy * s, y: y + dy * c + dx * s };
      }
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 30; i++) {
        const t = (lo + hi) / 2;
        const source =
          key === 'PinchPunch'
            ? t * (1 - (v / 100) * (1 - t) ** 2)
            : t * (1 - Math.abs(v)) +
              Math.abs(v) * (v > 0 ? (2 * Math.asin(t)) / Math.PI : Math.sin((t * Math.PI) / 2));
        if (source < r / radius) lo = t;
        else hi = t;
      }
      const scale = (radius * (lo + hi)) / (2 * r);
      return { x: x + dx * scale, y: y + dy * scale };
    }
    function inverse(q) {
      const dx = q.x - x,
        dy = q.y - y,
        r = Math.hypot(dx, dy),
        t = r / radius;
      if (!r || (key !== 'Ripple' && t >= 1)) return q;
      if (key === 'Twirl' || key === 'Ripple') {
        const a =
          key === 'Twirl'
            ? -v * (1 - t) ** 2
            : (((v + 5) * Math.PI) / 7200) * Math.sin((r * v * Math.PI) / 720);
        return { x: x + dx * Math.cos(a) - dy * Math.sin(a), y: y + dx * Math.sin(a) + dy * Math.cos(a) };
      }
      const scale =
        key === 'PinchPunch'
          ? 1 - (v / 100) * (1 - t) ** 2
          : 1 -
            Math.abs(v) +
            (Math.abs(v) * (v > 0 ? (2 * Math.asin(t)) / Math.PI : Math.sin((t * Math.PI) / 2))) / t;
      return { x: x + dx * scale, y: y + dy * scale };
    }
    return { key, map, inverse, step, x, y, radius };
  }
  function cubic([a, b, c, d], t) {
    const u = 1 - t;
    const value = (k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    return { x: value('x'), y: value('y') };
  }
  // Fit cubics through the 1/3 and 2/3 samples. Check intermediate
  // positions in spread pixels and subdivide before a ripple can alias.
  function warpPath(node, maps, budget) {
    const { PolyCurve, CurveBuilder } = require('/geometry');
    const pc = node.polyCurve,
      out = PolyCurve.create(),
      tr = node.baseToSpreadTransform,
      back = node.spreadToBaseTransform;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const step = Math.min(...maps.map((m) => m.step)) * (budget.density || 1);
    const warp = (q) => maps.reduce((pt, m) => m.map(pt), q);
    if (!pc?.curveCount) fail('Convert this shape to curves first.');
    for (let i = 0; i < pc.curveCount; i++) {
      const path = pc.at(i),
        builder = CurveBuilder.create();
      let started = false;
      for (const b of path.beziers) {
        const src = [b.start, b.c1, b.c2, b.end].map((pt) => tr.applyToPoint(pt));
        // Straight segments with collapsed handles can be parameterised uniformly.
        if (dist(src[0], src[1]) < 1e-8 && dist(src[2], src[3]) < 1e-8) {
          for (const k of ['x', 'y']) {
            src[1][k] = (2 * src[0][k] + src[3][k]) / 3;
            src[2][k] = (src[0][k] + 2 * src[3][k]) / 3;
          }
        }
        const bound = 3 * Math.max(...src.slice(1).map((p, j) => dist(p, src[j])));
        function fit(l, h, depth) {
          if (++budget.visits > 100000 || depth > 21)
            fail('Too much distortion. Reduce intensity or select fewer paths.');
          const split = () => {
            const mid = (l + h) / 2;
            fit(l, mid, depth + 1);
            fit(mid, h, depth + 1);
          };
          const span = (h - l) * bound;
          const center = cubic(src, (l + h) / 2);
          if (span > step && maps.some((m) => m.key === 'Ripple' || dist(center, m) <= m.radius + span / 2))
            return split();
          const f = (t) => warp(cubic(src, l + (h - l) * t));
          const a = f(0),
            u = f(1 / 3),
            v = f(2 / 3),
            d = f(1);
          const handle = (a, u, v, d) => {
            const k = (i) => (-5 * a[i] + 18 * u[i] - 9 * v[i] + 2 * d[i]) / 6;
            return { x: k('x'), y: k('y') };
          };
          const seg = [a, handle(a, u, v, d), handle(d, v, u, a), d];
          if (
            [0.125, 0.25, 0.5, 0.75, 0.875].some(
              (t) => dist(f(t), cubic(seg, t)) > (budget.tolerance || 0.16),
            )
          )
            return split();
          const pts = seg.map((p) => back.applyToPoint(p));
          if (!pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))
            fail('Invalid path transform.');
          if (!started) {
            builder.begin(pts[0]);
            started = true;
          }
          builder.addBezier(pts[1], pts[2], pts[3]);
        }
        fit(0, 1, 0);
      }
      if (!started) fail('Empty path in selection.');
      if (path.isClosed) builder.close();
      out.addCurve(builder.createCurve());
    }
    return out;
  }
  function adjustment(n) {
    const key =
      stackName(n) ||
      [...distortions, 'GaussianBlur', 'Halftone'].find((k) => n['is' + k + 'FilterRasterNode']);
    if (!key) fail('Unsupported adjustment or live filter: ' + String(n));
    if (n.children.length || n.enclosures.length || n.layerEffectsInterface?.hasAnyVisibleEffects)
      fail(key + ' has a mask, child layer or effect.');
    checkMask(n);
    if (key === 'Halftone' || key === 'GaussianBlur') {
      if (n.globalOpacity !== 1 || String(n.blendMode) !== 'Normal')
        fail('Use a filter at full opacity and Normal blending.');
      return { key, special: true, parameters: n.parameters, radius: n.parameters.radius };
    }
    if (n.isFilterRasterNode) return deformation(n, key);
    const def = N[key + 'AdjustmentRasterNodeDefinition'];
    const make = () =>
      key === 'Invert'
        ? def.create()
        : key === 'Levels' || key === 'Curves'
          ? def.create(n.parameters, n.colourSpace)
          : def.create(n.parameters);
    return { key, make, opacity: n.globalOpacity, mode: n.blendMode };
  }
  // Only a synthetic color chart is composited. No artwork is rendered, traced,
  // exported or transferred to the temporary document.
  function resolvePalette(doc, format, stack, colors) {
    const { fields, max, array: View } = formats[format],
      stride = fields.length + 1;
    const opt = NewDocumentOptions.createDefault();
    opt.units = require('/units').UnitType.Pixel;
    opt.dpi = 72;
    opt.rasterFormat = RasterFormat[format];
    opt.colourProfile = doc.colourProfile;
    const width = Math.max(8, Math.ceil(Math.sqrt(colors.length))),
      height = Math.max(8, Math.ceil(colors.length / width));
    opt.width = width;
    opt.height = height;
    const palette = PixelBuffer.create(width, height, RasterFormat[format]),
      data = new View(palette.buffer);
    for (let i = 0; i < width * height; i++) {
      const c = colors[i % colors.length];
      data.set(c, i * stride);
      data[i * stride + fields.length] = max;
    }
    const tmp = Document.create(opt);
    try {
      function add(def) {
        const builder = Add.create();
        builder.setInsertionTarget(tmp.currentSpread);
        builder.addNode(def);
        const cmd = builder.createCommand(true);
        tmp.executeCommand(cmd);
        return cmd.newNodes[0];
      }
      const chart = N.RasterNodeDefinition.create(RasterFormat[format]);
      chart.bitmap = palette.createCompatibleBitmap(true);
      add(chart);
      for (const a of stack) {
        const layer = add(a.make());
        if (a.opacity !== 1) tmp.executeCommand(C.createSetOpacity(layer.selfSelection, a.opacity));
        if (String(a.mode) !== 'Normal')
          tmp.executeCommand(C.createSetBlendMode(layer.selfSelection, a.mode));
      }
      const merge = C.createMergeVisible();
      tmp.executeCommand(merge);
      const ri = merge.newNodes[0]?.rasterInterface;
      if (!ri || ri.width !== width || ri.height !== height || String(ri.format) !== format)
        fail('Affinity could not evaluate this color chart.');
      const buffer = ri.createCompatibleBuffer(true),
        pixels = new View(buffer.buffer);
      return colors.map((_, i) => {
        if (pixels[(i + 1) * stride - 1] !== max)
          fail('Adjustment changes alpha. A flat color conversion is unsafe.');
        return Array.from(pixels.slice(i * stride, (i + 1) * stride - 1));
      });
    } finally {
      tmp.close();
    }
  }
  function paletteFor(format, stack, profiles) {
    const { fields, max } = formats[format],
      ids = new Map(),
      values = [];
    let result;
    function read(color) {
      if (color.noise || color.overprint || /Spot|Registration/i.test(String(color.type)))
        fail('Spot, overprint and noise colors require manual review.');
      const c = color['get' + format](true, profiles);
      return Array.from(fields, (k) => c[k]);
    }
    function request(channels, alpha) {
      const key = channels.join(',');
      if (!ids.has(key)) {
        ids.set(key, values.length);
        values.push(channels);
      }
      const index = ids.get(key);
      return () => {
        const data = { alpha: Math.round(alpha * max) };
        Array.from(fields).forEach((k, i) => (data[k] = result[index][i]));
        return Colour['create' + format](data);
      };
    }
    function paint(desc, detail) {
      const fill = desc?.fill;
      if (!fill || String(fill.fillType) === 'None') return null;
      if (fill.gradient && fill.gradient.stops.length < 2) fail('The gradient has no usable color ramp.');
      if (fill.colour) {
        const mapped = request(read(fill.colour), fill.colour.alpha);
        return () => {
          const f = fill.clone();
          f.colour = mapped();
          return desc.cloneWithNewFill(f);
        };
      }
      if (!fill.gradient) fail('Bitmap, mesh, hatch and diffusion fills are not flat colors or gradients.');
      // Inversion is affine. Extra stops would only introduce rounding errors.
      if (stack.every((a) => a.key === 'Invert' && String(a.mode) === 'Normal')) detail = 1;
      const gradient = fill.gradient,
        stops = gradient.stops,
        list = [];
      if (gradient.hasNoise) fail('Gradient noise cannot be represented by solid stops.');
      // Additional samples approximate nonlinear adjustments on straight ramps.
      for (let i = 0; i < stops.length; i++) {
        const a = stops[i],
          b = stops[i + 1],
          ca = read(a.colour);
        list.push({ ...a, lookup: request(ca, a.colour.alpha) });
        if (
          !b ||
          detail <= 1 ||
          Math.abs(a.midpoint - 0.5) > 0.001 ||
          a.smoothness ||
          b.position <= a.position
        )
          continue;
        const cb = read(b.colour);
        const steps = Math.min(detail, Math.floor(240 / stops.length));
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          list.push({
            position: a.position + (b.position - a.position) * t,
            midpoint: 0.5,
            smoothness: 0,
            lookup: request(
              ca.map((v, j) => Math.round(v + (cb[j] - v) * t)),
              a.colour.alpha * (1 - t) + b.colour.alpha * t,
            ),
          });
        }
      }
      return () => {
        const grad = Gradient.create(
          list.map((s) => ({
            position: s.position,
            midpoint: s.midpoint,
            smoothness: s.smoothness,
            colour: s.lookup(),
          })),
        );
        return desc.cloneWithNewFill(fill.cloneWithNewGradient(grad));
      };
    }
    return {
      values,
      paint,
      resolve(doc) {
        if (values.length) result = resolvePalette(doc, format, stack, values);
      },
    };
  }
  const { Curve, CurveBuilder, PolyCurve, Transform, Rectangle } = require('/geometry');
  const { FillDescriptor, MeshFill, ColourMesh } = require('/fills');
  const solid = (c) => FillDescriptor.createSolid(c);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  function polygon(poly, pts) {
    if (pts.length < 3) return;
    const b = CurveBuilder.create();
    b.begin(pts[0]);
    for (const pt of pts.slice(1)) b.lineTo(pt);
    b.close();
    poly.addCurve(b.createCurve());
  }
  function rectangle(r) {
    const pc = PolyCurve.create();
    pc.addCurve(Curve.createRectangle(new Rectangle(r.x, r.y, r.width, r.height)));
    return pc;
  }
  // Sample only the paint definition, never the rendered document.
  function meshPaint(box, resolution, paint, mode) {
    const m = ColourMesh.createFromColour(paint(0.5, 0.5), resolution + 1);
    const { xSize: w, ySize: h } = m.size;
    for (let i = 0; i <= w; i++) for (let j = 0; j <= h; j++) m.setNodeColour(i, j, paint(i / w, j / h));
    const tr = Transform.createIdentity(),
      d = tr.data;
    d[0] = box.width;
    d[4] = box.height;
    d[2] = box.x;
    d[5] = box.y;
    return FillDescriptor.create(MeshFill.create(m), false, tr, mode, false);
  }
  function gradientMesh(n, maps, pc, res) {
    const desc = n.brushFillDescriptor,
      fill = desc.fill,
      stops = fill.gradient.stops;
    const type = String(fill.gradientFillType);
    if (!['Linear', 'Radial', 'Elliptical'].includes(type) || fill.gradient.hasNoise)
      fail('Use a linear or radial gradient without noise.');
    const box = pc.exactBoundingBox,
      tr = n.baseToSpreadTransform,
      back = n.spreadToBaseTransform,
      axis = desc.transform.inverted;
    if (!box.width || !box.height) fail('The gradient has no area.');
    return meshPaint(
      box,
      res,
      (u, v) => {
        let q = tr.applyToPoint({ x: box.x + box.width * u, y: box.y + box.height * v });
        for (let i = maps.length - 1; i >= 0; i--) q = maps[i].inverse(q);
        const pt = axis.applyToPoint(desc.isAnchoredToSpread ? q : back.applyToPoint(q));
        const t = clamp(type === 'Linear' ? pt.x : Math.hypot(pt.x, pt.y));
        const i = stops.findIndex((s) => s.position >= t);
        if (i <= 0) return stops[i === 0 ? 0 : stops.length - 1].colour;
        const a = stops[i - 1],
          b = stops[i],
          f = clamp((t - a.position) / Math.max(1e-8, b.position - a.position));
        const x = a.colour.rgba8,
          y = b.colour.rgba8,
          out = {};
        for (const k of ['r', 'g', 'b', 'alpha']) out[k] = Math.round(x[k] + (y[k] - x[k]) * f);
        return Colour.createRGBA8(out);
      },
      desc.blendMode,
    );
  }
  // Expand a constant-width centre stroke into two offset boundaries.
  function strokePath(n, tol) {
    const l = n.lineStyleInterface,
      r = l.lineWeight / 2,
      out = PolyCurve.create();
    if (
      String(l.lineType) !== 'Solid' ||
      String(l.strokeAlignment) !== 'Centre' ||
      !n.penFillDescriptor?.fill?.colour ||
      !(r > 0)
    )
      fail('Use a solid, centred stroke of constant width.');
    const pc = n.polyCurve;
    for (let k = 0; k < pc.curveCount; k++) {
      const path = pc.at(k),
        pts = [];
      const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      for (const b of path.beziers) {
        const src = [b.start, b.c1, b.c2, b.end];
        if (!pts.length) pts.push(src[0]);
        function sample(l, h, a, d, depth) {
          const mid = (l + h) / 2,
            m = cubic(src, mid);
          if (
            depth < 14 &&
            [0.25, 0.5, 0.75].some((t) => dist(cubic(src, l + (h - l) * t), mix(a, d, t)) > tol)
          ) {
            sample(l, mid, a, m, depth + 1);
            sample(mid, h, m, d, depth + 1);
          } else if (dist(pts[pts.length - 1], d) > 1e-6) pts.push(d);
          if (pts.length > 12000) fail('Stroke too complex to expand.');
        }
        if (dist(src[0], src[1]) + dist(src[2], src[3]) < 1e-6) pts.push(src[3]);
        else sample(0, 1, src[0], src[3], 0);
      }
      if (path.isClosed && pts.length && dist(pts[0], pts[pts.length - 1]) < 1e-5) pts.pop();
      const count = pts.length;
      if (count < 2) fail('Degenerate path. Expand the stroke manually.');
      const normals = pts.map((a, i) => {
        const b = pts[(i + 1) % count],
          w = dist(a, b) || 1;
        return { x: (a.y - b.y) / w, y: (b.x - a.x) / w };
      });
      function side(sign) {
        const result = [];
        for (let i = 0; i < count; i++) {
          const p = pts[i],
            a = normals[(i + count - 1) % count],
            b = normals[i];
          const add = (x, y) => result.push({ x: p.x + x * r * sign, y: p.y + y * r * sign });
          if (!path.isClosed && (i === 0 || i === count - 1)) {
            const v = i ? a : b;
            add(v.x, v.y);
            continue;
          }
          const dot = a.x * b.x + a.y * b.y,
            cross = a.x * b.y - a.y * b.x;
          if (cross * sign < 0 && String(l.lineJoin) === 'Round') {
            const start = Math.atan2(a.y, a.x),
              angle = Math.atan2(cross, dot),
              steps = Math.ceil(Math.abs(angle) * Math.sqrt(r / tol));
            for (let j = 0; j <= steps; j++) {
              const v = start + (angle * j) / steps;
              add(Math.cos(v), Math.sin(v));
            }
          } else if (dot < -0.85 || (cross * sign < 0 && String(l.lineJoin) === 'Bevel')) {
            add(a.x, a.y);
            add(b.x, b.y);
          } else add((a.x + b.x) / (1 + dot), (a.y + b.y) / (1 + dot));
        }
        return result;
      }
      const left = side(1),
        right = side(-1).reverse();
      if (path.isClosed) {
        polygon(out, left);
        polygon(out, right);
      } else {
        if (String(l.lineCap) !== 'Butt') fail('Open strokes require butt caps.');
        polygon(out, left.concat(right));
      }
    }
    return out;
  }
  function manualWarp(n, index, amount) {
    const b = n.spreadBaseBox,
      w = b.width,
      h = b.height;
    if (!w || !h || !amount) fail('Choose a nonzero deformation for artwork with area.');
    const k = amount / 100;
    function project(q, reverse) {
      const x = (q.x - b.x) / w,
        y = (q.y - b.y) / h;
      let u = x,
        v = y;
      if (index === 1) {
        const a = reverse ? -k / (1 + k) : k;
        u = 0.5 + (x - 0.5) / (1 + a * y);
        v = (y * (1 + a)) / (1 + a * y);
      } else if (index === 2) {
        const a = 1.6 * k * x * (1 - x);
        if (reverse) {
          for (let j = 0; j < 12; j++) v = y - a * (0.5 + v * (1 - v));
        } else v = y + a * (0.5 + y * (1 - y));
      } else u = x + (reverse ? -1 : 1) * 0.2 * k * Math.sin(4 * Math.PI * y);
      return { x: b.x + w * u, y: b.y + h * v };
    }
    return {
      map: (q) => project(q, false),
      inverse: (q) => project(q, true),
      step: Math.min(w, h) / 6,
      radius: Infinity,
      x: 0,
      y: 0,
    };
  }
  function halftone(n, p) {
    if (String(p.screenType) !== 'Mono' || String(p.dotType) !== 'Cosine' || p.contrast !== 100)
      fail('Use Mono, Cosine and 100% contrast for vector halftone.');
    const box = n.spreadBaseBox,
      cell = p.cellSize,
      s = Math.sin(p.screenAngle),
      c = Math.cos(p.screenAngle);
    const { r, g, b } = n.brushFillDescriptor.fill.colour.rgba8;
    const light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
      white = light < 0.5;
    const ink = (v) => solid(Colour.createRGBA8({ r: v, g: v, b: v, alpha: 255 }));
    const poly = PolyCurve.create(),
      rad = (cell * Math.acos(1 - 2 * Math.min(light, 1 - light))) / (Math.PI * Math.sqrt(2));
    const { x, y, width: w, height: h } = box;
    const m = Math.ceil((w + h) / cell) + 3;
    if (!(cell > 0) || m > 180) fail('Increase halftone cell size.');
    const cx = Document.current.widthPixels / 2,
      cy = Document.current.heightPixels / 2;
    const ix = Math.floor(((x - cx) * c + (y - cy) * s) / cell),
      iy = Math.floor(((y - cy) * c - (x - cx) * s) / cell);
    const start = white ? 0.5 : 0;
    for (let i = ix - m; i <= ix + m && rad > 0; i++)
      for (let j = iy - m; j <= iy + m; j++) {
        const a = cx + cell * ((i + start) * c - (j + start) * s),
          b = cy + cell * ((i + start) * s + (j + start) * c);
        if (a + rad <= x || a - rad >= x + w || b + rad <= y || b - rad >= y + h) continue;
        if (poly.curveCount >= 5000) fail('More than 5,000 dots. Increase cell size.');
        if (a - rad >= x && a + rad <= x + w && b - rad >= y && b + rad <= y + h)
          poly.addCurve(Curve.createEllipse(new Rectangle(a - rad, b - rad, 2 * rad, 2 * rad)));
        else {
          let pts = Array.from({ length: 32 }, (_, t) => ({
            x: a + rad * Math.cos((t * Math.PI) / 16),
            y: b + rad * Math.sin((t * Math.PI) / 16),
          }));
          for (const [k, v, sign] of [
            ['x', x, 1],
            ['x', x + w, -1],
            ['y', y, 1],
            ['y', y + h, -1],
          ]) {
            const clipped = [];
            pts.forEach((q, i) => {
              const prev = pts[(i + pts.length - 1) % pts.length],
                inside = (q) => (q[k] - v) * sign >= 0;
              if (inside(prev) !== inside(q)) clipped.push(mix(prev, q, (v - prev[k]) / (q[k] - prev[k])));
              if (inside(q)) clipped.push(q);
            });
            pts = clipped;
          }
          polygon(poly, pts);
        }
      }
    const parts = [[rectangle(box), ink(white ? 0 : 255)]];
    if (poly.curveCount) parts.push([poly, ink(white ? 255 : 0)]);
    return parts;
  }
  function appearance(n, e, res) {
    const box = n.spreadBaseBox,
      fd = n.brushFillDescriptor;
    if (!fd?.fill?.colour || fd.fill.hasNonFullAlpha || n.isLineStyleVisible)
      fail('Use a solid opaque shape without a stroke.');
    const plain =
      n.isShapeNode &&
      n.shape?.isPlainRectangle &&
      Math.abs(n.baseToSpreadTransform.data[1]) + Math.abs(n.baseToSpreadTransform.data[3]) < 1e-6;
    if (!plain) {
      const tr = n.baseToSpreadTransform,
        copy = [n.polyCurve, fd, tr];
      const paint = () =>
        solid(Colour.createRGBA8({ ...e.colour.rgba8, alpha: Math.round(e.opacity * 255) }));
      if (e.isOuterShadowLayerEffect && !e.radius && ['Multiply', 'Normal'].includes(String(e.blendMode))) {
        const offset = n.baseToSpreadTransform;
        offset.data[2] += e.offset * Math.cos(e.angle);
        offset.data[5] += e.offset * Math.sin(e.angle);
        return [[n.polyCurve, paint(), offset], copy];
      }
      if (
        e.isOutlineLayerEffect &&
        String(e.fillType) === 'Solid' &&
        String(e.blendMode) === 'Normal' &&
        String(e.alignment) === 'Outside'
      ) {
        const { LineStyleDescriptor } = require('/linestyle');
        return [[n.polyCurve, fd, tr, paint(), LineStyleDescriptor.createDefault(2 * e.radius)], copy];
      }
      fail(
        'Use an unrotated rectangle for soft effects, inside outlines or halftones. Other paths support outside outlines and hard shadows.',
      );
    }
    if (e.key === 'Halftone') return halftone(n, e.parameters);
    const orig = [rectangle(box), fd],
      r = e.radius;
    const alpha = (col, a) => Colour.createRGBA8({ ...col.rgba8, alpha: Math.round(255 * clamp(a)) });
    const expand = (b, t) => ({ x: b.x - t, y: b.y - t, width: b.width + 2 * t, height: b.height + 2 * t });
    if (e.isOutlineLayerEffect) {
      if (String(e.fillType) !== 'Solid' || String(e.blendMode) !== 'Normal')
        fail('Use a normal solid outline.');
      const alignment = String(e.alignment),
        outside = alignment === 'Outside' ? r : alignment === 'Inside' ? 0 : r / 2;
      const inner = expand(box, outside - r),
        ring = rectangle(expand(box, outside));
      if (inner.width > 0 && inner.height > 0) {
        const { x, y, width: w, height: h } = inner;
        polygon(ring, [
          { x, y },
          { x, y: y + h },
          { x: x + w, y: y + h },
          { x: x + w, y },
        ]);
      }
      return [orig, [ring, solid(alpha(e.colour, e.opacity))]];
    }
    const shadow = e.isOuterShadowLayerEffect;
    if (shadow && (!['Normal', 'Multiply'].includes(String(e.blendMode)) || e.intensity !== 0))
      fail('Use a simple outer shadow without spread.');
    const color = shadow ? e.colour : fd.fill.colour,
      opacity = shadow ? e.opacity : 1;
    const source = { ...box };
    if (shadow) {
      source.x += e.offset * Math.cos(e.angle);
      source.y += e.offset * Math.sin(e.angle);
    }
    if (!r) return shadow ? [[rectangle(source), solid(alpha(color, opacity))], orig] : [orig];
    const bounds = expand(source, 2 * r);
    const sigma = r / 2.4;
    const cdf = (t) => 0.5 + 0.5 * Math.tanh(0.797885 * t * (1 + 0.044715 * t * t));
    const axis = (v, l) => cdf(v / sigma) - cdf((v - l) / sigma);
    const mesh = meshPaint(
      bounds,
      res,
      (u, v) =>
        alpha(
          color,
          opacity * axis(u * bounds.width - 2 * r, box.width) * axis(v * bounds.height - 2 * r, box.height),
        ),
      fd.blendMode,
    );
    const soft = [rectangle(bounds), mesh];
    return shadow ? [soft, orig] : [soft];
  }
  function precision(panel) {
    return panel.addComboBox('Curve precision', ['Fewer nodes', 'Balanced', 'Fine'], 1);
  }
  function limits(index) {
    return {
      visits: 0,
      tolerance: [0.6, 0.16, 0.04][index],
      density: [2, 1, 0.65][index],
      res: [12, 24, 40][index],
    };
  }
  function standalone(doc, n, stack, manual) {
    const fx = n.layerEffectsInterface?.effects.filter((e) => e.enabled) || [];
    const special = stack.filter((a) => a.special);
    const maps = stack.filter((a) => a.map);
    if (
      !manual &&
      !fx.length &&
      !special.length &&
      !(maps.length && (n.isLineStyleVisible || n.brushFillDescriptor?.fill?.gradient))
    )
      return false;
    if (
      !n.parent.isSpreadNode ||
      n.isLocked ||
      n.enclosures.length ||
      n.artboardInterface?.isArtboardEnabled ||
      n.globalOpacity !== 1 ||
      n.fillOpacity !== 1 ||
      String(n.blendMode) !== 'Normal' ||
      !n.isVisible ||
      n.transparencyInterface?.isTransparencyNone === false ||
      (!n.isShapeNode && !n.isPolyCurveNode) ||
      n.children.length ||
      n.brushFillInterface?.descriptorCount > 1 ||
      n.penFillDescriptors?.length > 1
    )
      fail(
        'Use a single visible, unlocked top-level shape or curve at full opacity, without masks. Place the filter above it.',
      );
    if (
      fx.length + special.length > 1 ||
      (fx.length && stack.length) ||
      (special.length && stack.length > 1) ||
      stack.some((a) => a.make)
    )
      fail('Bake separate effects one at a time for this object.');
    const effect = fx[0] || special[0];
    if (
      fx.length &&
      !(
        effect.isOuterShadowLayerEffect ||
        effect.isOutlineLayerEffect ||
        (effect.isGaussianBlurLayerEffect && !effect.preserveAlpha && effect.opacity === 1)
      )
    )
      fail('Supported layer FX are solid outline, outer shadow and Gaussian blur without Preserve Alpha.');
    if (
      !effect &&
      !n.isLineStyleVisible &&
      !n.brushFillDescriptor?.fill?.colour &&
      !n.brushFillDescriptor?.fill?.gradient
    )
      fail('Use flat colors or a gradient.');
    const dialog = Dialog.create(title),
      panel = dialog.addColumn().addGroup('Editable vector copy');
    dialog.initialWidth = 480;
    const mode = manual
      ? panel.addComboBox(
          'New deformation',
          ['Choose an effect', 'Perspective', 'Mesh bend', 'Wave displacement'],
          0,
        )
      : null;
    const units = require('/units').UnitType.Number;
    const amount = manual
      ? panel
          .addUnitValueEditor('Strength (%)', units, units, 35, -80, 80)
          .setPrecision(0)
          .setShowPopupSlider()
      : null;
    const quality = precision(panel),
      preview = panel.addSwitch('Live preview', true),
      hide = panel.addSwitch('Hide original artwork', true);
    panel.addStaticText(
      '',
      manual
        ? 'Manual effects use the selected shape bounds.'
        : 'Experimental approximation · check the edges before export.',
    );
    panel.addStaticText('', 'The new paths are placed at the top of the layer stack.');
    const status = panel.addStaticText('', '');
    function build() {
      const budget = limits(quality.selectedIndex);
      if (manual && !mode.selectedIndex) fail('Choose a deformation or cancel.');
      const warps = manual ? [manualWarp(n, mode.selectedIndex, amount.value)] : maps;
      const parts = [];
      if (effect) parts.push(...appearance(n, effect, budget.res));
      else {
        const tr = n.baseToSpreadTransform;
        if (n.hasBrushFill) {
          const pc = warpPath(n, warps, budget);
          const fd = n.brushFillDescriptor;
          if (!fd.fill.colour && !fd.fill.gradient) fail('Unsupported paint.');
          parts.push([pc, fd.fill.gradient ? gradientMesh(n, warps, pc, budget.res) : fd, tr]);
        }
        if (n.isLineStyleVisible) {
          const src = {
            polyCurve: strokePath(n, budget.tolerance),
            baseToSpreadTransform: tr,
            spreadToBaseTransform: n.spreadToBaseTransform,
          };
          parts.push([warpPath(src, warps, budget), n.penFillDescriptor, tr]);
        }
      }
      if (!parts.length) fail('No visible paths.');
      const add = Add.create();
      add.setInsertionTarget(doc.currentSpread);
      let count = 0;
      for (const [pc, fd, tr, pen, line] of parts) {
        for (let i = 0; i < pc.curveCount; i++) count += pc.at(i).beziers.length;
        const def = N.PolyCurveNodeDefinition.create(pc, fd, pen, line);
        if (tr) def.transform = tr;
        def.userDescription = (n.userDescription || 'Vector') + ' · Baked';
        add.addNode(def);
      }
      const batch = Batch.create();
      if (hide.value) batch.addCommand(C.createSetVisibility(n.selfSelection, false));
      const cmd = add.createCommand(true);
      batch.addCommand(cmd);
      return { batch: batch.createCommand(), cmd, count };
    }
    function refresh() {
      doc.clearPreviews();
      try {
        if (!preview.value) {
          status.text = 'Preview off';
          return;
        }
        const b = build();
        doc.executeCommand(b.batch, true);
        status.text = b.count + ' curve segments';
      } catch (e) {
        doc.clearPreviews();
        status.text = e.message;
      }
    }
    dialog.onControlValueChangedHandler = refresh;
    try {
      refresh();
      if (dialog.runModal().value !== DialogResult.Ok.value) return true;
    } finally {
      doc.clearPreviews();
    }
    const b = build(),
      pos = doc.history.position;
    try {
      doc.executeCommand(b.batch);
      if (!b.cmd.newNodes.length) fail('Could not create paths.');
      doc.selection = b.cmd.newNodes;
    } catch (e) {
      if (doc.history.position > pos) doc.history.position = pos;
      throw e;
    }
    return true;
  }
  function main() {
    const doc = Document.current;
    if (!doc || !doc.selection.length) fail('Select vector artwork, a group or an adjustment.');
    const format = String(doc.format);
    if (!formats[format]) fail('Use RGB/8, RGB/16 or CMYK/8.');
    const profiles = require('/colours').ColourProfileSet.create();
    profiles.setProfileForFormat(RasterFormat[format], doc.colourProfile);
    const selected = Array.from({ length: doc.selection.length }, (_, i) => doc.selection.at(i).node);
    let roots = selected.filter((n) => !isControl(n));
    if (!roots.length) {
      if (selected.length !== 1) fail('Select one adjustment or the artwork it affects.');
      const adj = selected[0],
        owner = adj.parent;
      if (!adj.isVisible) fail('Select a visible adjustment.');
      if (
        !owner.isSpreadNode &&
        !owner.isGroupNode &&
        !owner.isContainerNode &&
        !owner.artboardInterface?.isArtboardEnabled
      )
        roots = [owner];
      else {
        const layers = children(owner);
        roots = layers
          .slice(
            0,
            layers.findIndex((n) => same(n, adj)),
          )
          .filter((n) => n.isVisible && !isControl(n));
      }
    }
    if (!roots.length) fail('No visible artwork below this adjustment.');
    const parent = roots[0].parent;
    if (
      !roots.every((n) => same(n.parent, parent)) ||
      selected.some(
        (n) =>
          isControl(n) && roots.length && !same(n.parent, parent) && !roots.some((r) => same(n.parent, r)),
      )
    )
      fail('Select siblings under one parent.');
    const siblings = children(parent),
      idx = (n) => siblings.findIndex((v) => same(v, n));
    if (roots.some((n) => idx(n) < 0)) fail('Select artwork in the main layer stack.');
    roots.sort((a, b) => idx(a) - idx(b));
    const adjustments = [],
      palettes = new Map(),
      warnings = new Set();
    function control(n) {
      if (!n.isVisible) return [];
      let i = adjustments.findIndex((a) => same(a.node, n));
      if (i < 0) {
        i = adjustments.length;
        adjustments.push({ ...adjustment(n), node: n });
      }
      return [i];
    }
    function above(list, i) {
      return list
        .slice(i + 1)
        .filter(isControl)
        .flatMap(control);
    }
    for (let p = parent; !p.isSpreadNode; p = p.parent) {
      if (p.isLocked || p.enclosures.length || p.layerEffectsInterface?.hasAnyVisibleEffects)
        fail('Select the parent group to include its effects.');
      const outside = children(p.parent);
      if (outside.slice(outside.findIndex((n) => same(n, p)) + 1).some((n) => isControl(n) && n.isVisible))
        fail('An adjustment above the parent would apply twice. Select the outer group instead.');
    }
    if (roots.length === 1) {
      const n = roots[0],
        stack = above(siblings, idx(n)).map((i) => adjustments[i]);
      const manual =
        !stack.length &&
        !n.children.length &&
        !n.layerEffectsInterface?.hasAnyVisibleEffects &&
        (n.isShapeNode || n.isPolyCurveNode);
      if (standalone(doc, n, stack, manual)) return;
    }
    let total = 0,
      painted = 0;
    function inspect(n, stack) {
      if (++total > 1500) fail('Select at most 1,500 layers.');
      if (
        n.isLocked ||
        n.artboardInterface?.isArtboardEnabled ||
        n.enclosures.length ||
        n.layerEffectsInterface?.hasAnyVisibleEffects
      )
        fail('Select unlocked vectors without masks or layer FX.');
      const list = children(n),
        group = n.isGroupNode || n.isContainerNode;
      if (!group && !n.isShapeNode && !n.isPolyCurveNode && !n.isArtTextNode && !n.isFrameTextNode)
        fail('Unsupported artwork: ' + String(n) + '. Select vector objects only.');
      if (!group && list.some((c) => !isControl(c))) fail('Clipped artwork requires separate processing.');
      if (
        n.globalOpacity !== 1 ||
        n.fillOpacity !== 1 ||
        !['Normal', 'Passthrough', 'Pass Through'].includes(String(n.blendMode))
      )
        warnings.add('Transparency or blending can change overlapping colors.');
      const plan = { stack, items: [], remove: [], effects: [] };
      if (!group) plan.stack = list.flatMap(control).concat(stack);
      list.forEach((v, i) => {
        if (isControl(v)) {
          plan.remove.push(i);
          return;
        }
        plan.items.push([i, inspect(v, above(list, i).concat(stack))]);
      });
      if (!group && plan.stack.length) {
        painted++;
        if (plan.stack.some((i) => adjustments[i].map)) {
          if (
            !n.storyInterface &&
            (n.isLineStyleVisible ||
              n.brushFillDescriptor?.fill?.gradient ||
              !n.brushFillDescriptor?.fill?.colour)
          )
            fail(
              'For deformation, use solid shapes or curves. Select strokes or gradients individually at the top level.',
            );
          if (n.storyInterface) warnings.add('Text becomes curves. Small type may render differently.');
          warnings.add('Live distortions become approximate editable curves.');
        }
        if (
          n.storyInterface &&
          plan.stack.some((i) => adjustments[i].map && same(adjustments[i].node.parent, n))
        )
          fail('Place distortions above text instead of inside it.');
        if (n.storyInterface && n.storyInterface.isMultiFrameTextFlow)
          fail('Linked text frames must be unlinked first.');
        if (n.brushFillInterface?.descriptorCount > 1 || n.penFillDescriptors?.length > 1)
          fail('Multiple fills or strokes require separate processing.');
        if (n.storyInterface && !plan.stack.some((i) => adjustments[i].map))
          warnings.add('Text stays editable. Check decorations and fallback fonts.');
        if (n.brushFillDescriptor?.fill?.gradient || n.penFillDescriptor?.fill?.gradient)
          warnings.add('Gradient transitions are sampled approximations.');
      }
      return plan;
    }
    const jobs = roots
      .map((n) => ({ n, plan: inspect(n, above(siblings, idx(n))) }))
      .filter((j) => affected(j.plan));
    function affected(plan) {
      return plan.stack.length || plan.items.some(([, p]) => affected(p));
    }
    if (adjustments.some((a) => a.special)) fail('Choose one plain rectangle with the filter above it.');
    if (!painted) fail('No supported visible effects affect the selected artwork.');
    if (
      siblings
        .slice(
          idx(jobs[0].n) + 1,
          Math.max(...adjustments.map((a) => idx(a.node)), ...jobs.map((j) => idx(j.n))),
        )
        .some((n) => n.isVisible && !isControl(n) && !jobs.some((j) => same(j.n, n)))
    )
      warnings.add('Copies move above intervening layers. Check overlaps.');
    if (adjustments.length > 48) fail('Process fewer effect layers at once.');
    if (
      adjustments.some((a) =>
        ['ShadowsHighlights', 'ToneCompression', 'ToneStretch', 'Normals'].includes(a.key),
      )
    )
      warnings.add('Context-dependent effects are estimated on color samples.');
    const dialog = Dialog.create(title);
    dialog.initialWidth = 510;
    const panel = dialog.addColumn().addGroup('Native vector copies');
    const note = (s) => {
      panel.addStaticText('', s).isFullWidth = true;
    };
    note(painted + ' objects · ' + adjustments.length + ' effects · ' + format);
    const names = [...new Set(adjustments.map((a) => a.key))];
    for (let i = 0; i < names.length; i += 3) note(names.slice(i, i + 3).join(' · '));
    const quality = warnings.has('Gradient transitions are sampled approximations.')
      ? panel.addComboBox('Gradient samples per segment', ['Stops only', '8', '32', '64'], 2)
      : null;
    function canPreview(n) {
      return (
        !n.storyInterface &&
        n.globalOpacity === 1 &&
        n.isVisible &&
        n.fillOpacity === 1 &&
        children(n).every(canPreview)
      );
    }
    const accuracy = adjustments.some((a) => a.map) ? precision(panel) : null;
    const hide = panel.addSwitch('Hide original artwork after baking', true);
    note('Originals are preserved. The artwork is never rasterized.');
    for (const s of warnings) note(s);
    if (
      accuracy &&
      parent.isSpreadNode &&
      adjustments.every((a) => a.map && same(a.node.parent, parent)) &&
      jobs.every((j) => canPreview(j.n))
    ) {
      const show = panel.addSwitch('Live preview', true),
        status = panel.addStaticText('', '');
      function preview() {
        doc.clearPreviews();
        if (!show.value) {
          status.text = 'Preview off';
          return;
        }
        try {
          const batch = Batch.create(),
            add = Add.create(),
            budget = limits(accuracy.selectedIndex);
          add.setInsertionTarget(doc.currentSpread);
          let count = 0;
          for (const j of jobs) {
            function draw(n, p) {
              if (p.items.length) {
                const list = children(n);
                for (const [i, child] of p.items) draw(list[i], child);
                return;
              }
              if (!n.isShapeNode && !n.isPolyCurveNode) return;
              const pc = warpPath(
                n,
                p.stack.map((i) => adjustments[i]),
                budget,
              );
              for (let i = 0; i < pc.curveCount; i++) count += pc.at(i).beziers.length;
              const def = N.PolyCurveNodeDefinition.create(pc, n.brushFillDescriptor);
              def.transform = n.baseToSpreadTransform;
              add.addNode(def);
            }
            draw(j.n, j.plan);
            if (hide.value) batch.addCommand(C.createSetVisibility(j.n.selfSelection, false));
          }
          batch.addCommand(add.createCommand(true));
          doc.executeCommand(batch.createCommand(), true);
          status.text = count + ' curve segments';
        } catch (e) {
          doc.clearPreviews();
          status.text = e.message;
        }
      }
      dialog.onControlValueChangedHandler = preview;
      try {
        preview();
        if (dialog.runModal().value !== DialogResult.Ok.value) return;
      } finally {
        doc.clearPreviews();
      }
    } else if (dialog.runModal().value !== DialogResult.Ok.value) return;
    const detail = [1, 8, 32, 64][quality?.selectedIndex ?? 2];
    const budget = limits(accuracy?.selectedIndex ?? 1);
    function prepare(n, plan) {
      const list = children(n);
      for (const [i, p] of plan.items) prepare(list[i], p);
      if (!plan.stack.length || n.isGroupNode || n.isContainerNode) return;
      const maps = plan.stack.map((i) => adjustments[i]).filter((a) => a.map);
      if (maps.length) {
        plan.warp = maps;
        plan.clipped = maps.filter((m) => same(m.node.parent, n)).length;
      }
      const colors = plan.stack.filter((i) => !adjustments[i].map);
      if (!colors.length) return;
      const key = colors.join(',');
      if (!palettes.has(key))
        palettes.set(
          key,
          paletteFor(
            format,
            colors.map((i) => adjustments[i]),
            profiles,
          ),
        );
      const palette = palettes.get(key);
      function fill(desc, fn) {
        const map = palette.paint(desc, detail);
        if (map) plan.effects.push((copy) => fn(copy, map()));
      }
      if (n.hasBrushFill)
        fill(n.brushFillDescriptor, (copy, desc) => C.createSetBrushFill(copy.selfSelection, desc));
      if (n.hasPenFill)
        fill(n.penFillDescriptor, (copy, desc) => C.createSetPenFill(copy.selfSelection, desc));
      if (n.storyInterface) {
        const { story, storyRange: r } = n.storyInterface;
        const text = story.getText(r.begin, r.end - r.begin);
        if (text.includes('<FillerText>') || r.end - r.begin > 30000)
          fail('Use editable text of up to 30,000 characters per frame.');
        const runs = new Map();
        for (let i = r.begin; i < r.end; i++) {
          if (!story.getGlyph(i).isCharGlyph) continue;
          const att = story.getGlyphAtts(i);
          for (const field of ['brushFill', 'penFill', 'highlightFill', 'underlineFill', 'strikeoutFill']) {
            const desc = att[field],
              f = desc?.fill;
            if (!f || String(f.fillType) === 'None') continue;
            if (!f.colour) fail('Use solid text colors or convert the text to curves.');
            const key = field + JSON.stringify(f.colour['get' + format](true, profiles));
            if (!runs.has(key)) runs.set(key, { field, ranges: [], desc });
            const arr = runs.get(key).ranges;
            if (arr.length && arr[arr.length - 1].end === i) arr[arr.length - 1].end++;
            else arr.push({ begin: i, end: i + 1 });
          }
        }
        for (const { field, ranges, desc } of runs.values())
          fill(desc, (copy, mapped) => {
            const sel = Selection.create(doc, copy);
            sel.addSubSelectionForNode(copy, TextSelection.create(ranges));
            const method = 'create' + field[0].toUpperCase() + field.slice(1);
            return C.createFormatText(sel, StoryDelta[method](mapped));
          });
      }
    }
    for (const j of jobs) prepare(j.n, j.plan);
    const count = Array.from(palettes.values()).reduce((s, p) => s + p.values.length, 0);
    if ((!count && palettes.size) || count > 32768 || palettes.size > 32)
      fail('Use 1–32,768 color samples and at most 32 distinct adjustment stacks.');
    for (const palette of palettes.values()) palette.resolve(doc);
    if (!Document.current?.currentSpread.isSameNode(doc.currentSpread))
      fail('The source document changed.');
    const anchorIndex = Math.max(...jobs.map((j) => idx(j.n)), ...adjustments.map((a) => idx(a.node)));
    const anchor = siblings[anchorIndex],
      before = doc.history.position,
      copies = [];
    try {
      for (const { n, plan } of jobs) {
        let copy = n.duplicate();
        if (!copy || same(n, copy) || !same(copy.parent, parent))
          fail('Affinity could not duplicate this object.');
        const edits = Batch.create(),
          remove = [];
        function apply(v, p) {
          const list = children(v);
          for (const [i, child] of p.items) apply(list[i], child);
          for (const i of p.remove) {
            if (!isControl(list[i])) fail('Layer order changed.');
            remove.push(list[i]);
          }
          for (const fn of p.effects) edits.addCommand(fn(v));
        }
        apply(copy, plan);
        if (remove.length) edits.addCommand(C.createDeleteSelection(Selection.create(doc, remove), true));
        edits.addCommand(
          C.createSetDescription(copy.selfSelection, (n.userDescription || 'Vector') + ' · Baked'),
        );
        const previous = copies[copies.length - 1] || anchor;
        if (!same(n, previous))
          edits.addCommand(
            C.createMoveNodes(copy.selfSelection, previous, NodeMoveType.After, NodeChildType.Main),
          );
        if (hide.value) edits.addCommand(C.createSetVisibility(n.selfSelection, false));
        doc.executeCommand(edits.createCommand());
        function verify(v) {
          for (const child of children(v)) {
            if (isControl(child)) fail('An adjustment remained on the copy. Conversion cancelled.');
            verify(child);
          }
        }
        verify(copy);
        function distort(v, p) {
          const list = children(v);
          p.items.forEach(([, child], i) => distort(list[i], child));
          if (!p.warp) return v;
          if (v.storyInterface) {
            if (p.clipped) fail('Move the distortion above the text before baking.');
            const parent = v.parent,
              index = children(parent).findIndex((c) => same(v, c));
            doc.executeCommand(C.createConvertToCurves(v.selfSelection));
            const converted = children(parent)[index];
            function glyph(g) {
              if (g.isGroupNode || g.isContainerNode) {
                children(g).forEach(glyph);
                return;
              }
              if (!g.isPolyCurveNode || g.isLineStyleVisible || !g.brushFillDescriptor?.fill?.colour)
                fail('Use solid text without outlines.');
              doc.executeCommand(C.createSetCurves(g.curvesInterface, warpPath(g, p.warp, budget)));
            }
            glyph(converted);
            return converted;
          }
          if (v.isShapeNode) {
            const container = v.parent,
              index = children(container).findIndex((c) => same(v, c));
            doc.executeCommand(C.createConvertToCurves(v.selfSelection));
            v = children(container)[index];
          }
          if (!v?.isPolyCurveNode || !v.curvesInterface.isMutable)
            fail('Could not convert the duplicate to editable curves.');
          function transform(maps) {
            const path = warpPath(v, maps, budget);
            doc.executeCommand(C.createSetCurves(v.curvesInterface, path));
          }
          if (p.clipped) {
            // Filters attached directly to a shape are clipped by its original silhouette.
            const container = v.parent,
              size = children(container).length;
            const mask = v.duplicate();
            if (!mask || same(mask, v)) fail('Unable to duplicate clipping outline.');
            transform(p.warp.slice(0, p.clipped));
            doc.executeCommand(C.createBoolOpIntersect(Selection.create(doc, [v, mask])));
            if (doc.selection.length !== 1 || children(container).length !== size)
              fail('The clipped effect has no usable intersection.');
            v = doc.selection.at(0).node;
            if (!v.isPolyCurveNode || !same(v.parent, container))
              fail('Could not construct a clipped vector.');
          }
          if (p.warp.length > p.clipped) transform(p.warp.slice(p.clipped));
          return v;
        }
        copy = distort(copy, plan);
        copies.push(copy);
      }
      doc.selection = copies;
      console.log(title + ': ' + copies.length + ' copies, ' + count + ' color samples.');
    } catch (e) {
      if (doc.history.position > before) doc.history.position = before;
      throw e;
    }
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
