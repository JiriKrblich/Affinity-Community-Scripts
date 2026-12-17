'use strict';
/* Reddprime Offset Path Pro v2.4 (Clean) - Affinity 3.3+ Script
 * Solid fill colour presets (SVG11 / RGBA8), Round/Miter/Bevel joins,
 * Sticker Mode, and live preview.
 */
const { AddChildNodesCommandBuilder, CompoundCommandBuilder, DocumentCommand } = require('/commands.js');
const { Dialog, DialogResult } = require('/dialog.js');
const { Document } = require('/document.js');
const { CurveBuilder, PolyCurve } = require('/geometry.js');
const { PolyCurveNodeDefinition } = require('/nodes.js');
const { UnitType } = require('/units.js');
const { RGBA8, SVG11 } = require('/colours.js');
const { FillDescriptor } = require('/fills.js');

const EPS = 1e-7;
const JoinNames = ['Round', 'Miter', 'Bevel'];
const PresetNames = [
  'Hot Pink',
  'White',
  'Black',
  'Cyan',
  'Yellow',
  'Red',
  'Lime Green',
  'Royal Blue'
];

const pt = (x, y) => ({ x, y });
const add = (a, b) => pt(a.x + b.x, a.y + b.y);
const sub = (a, b) => pt(a.x - b.x, a.y - b.y);
const mul = (a, s) => pt(a.x * s, a.y * s);
const cross = (a, b) => a.x * b.y - a.y * b.x;
const len = a => Math.hypot(a.x, a.y);
const norm = a => {
  const l = len(a);
  return l < EPS ? pt(0, 0) : mul(a, 1 / l);
};
const dist = (a, b) => len(sub(a, b));
const lerp = (a, b, t) => add(mul(a, 1 - t), mul(b, t));

function isOk(result) {
  return (result?.value ?? result) == DialogResult.Ok.value;
}

function compound(cmds) {
  if (cmds.length === 0) return null;
  const builder = CompoundCommandBuilder.create();
  for (const cmd of cmds) builder.addCommand(cmd);
  return builder.createCommand();
}

function buildFillFromOptions(opts, fallbackDescriptor) {
  if (!opts.useCustomColor) return fallbackDescriptor;
  try {
    let col;
    switch (opts.preset) {
      case 'Hot Pink':
        col = SVG11?.deeppink ?? SVG11?.hotpink ?? RGBA8.create(255, 20, 147, 255);
        break;
      case 'White':
        col = SVG11?.white ?? RGBA8.create(255, 255, 255, 255);
        break;
      case 'Black':
        col = SVG11?.black ?? RGBA8.create(0, 0, 0, 255);
        break;
      case 'Cyan':
        col = SVG11?.cyan ?? RGBA8.create(0, 255, 255, 255);
        break;
      case 'Yellow':
        col = SVG11?.yellow ?? RGBA8.create(255, 230, 0, 255);
        break;
      case 'Red':
        col = SVG11?.red ?? RGBA8.create(235, 30, 30, 255);
        break;
      case 'Lime Green':
        col = SVG11?.limegreen ?? RGBA8.create(50, 205, 50, 255);
        break;
      case 'Royal Blue':
        col = SVG11?.royalblue ?? RGBA8.create(65, 105, 225, 255);
        break;
      default:
        col = SVG11?.deeppink ?? RGBA8.create(255, 20, 147, 255);
        break;
    }
    return FillDescriptor.createSolid(col);
  } catch (e) {
    return fallbackDescriptor;
  }
}

function flattenBezier(b, tol, out, depth = 0) {
  const chord = sub(b.end, b.start);
  const l = len(chord);
  const dev = p => (l < EPS ? dist(p, b.start) : Math.abs(cross(chord, sub(p, b.start))) / l);
  if (depth >= 14 || Math.max(dev(b.c1), dev(b.c2)) <= tol) {
    out.push(pt(b.end.x, b.end.y));
    return;
  }
  const p01 = lerp(b.start, b.c1, 0.5);
  const p12 = lerp(b.c1, b.c2, 0.5);
  const p23 = lerp(b.c2, b.end, 0.5);
  const p012 = lerp(p01, p12, 0.5);
  const p123 = lerp(p12, p23, 0.5);
  const p = lerp(p012, p123, 0.5);
  flattenBezier({ start: b.start, c1: p01, c2: p012, end: p }, tol, out, depth + 1);
  flattenBezier({ start: p, c1: p123, c2: p23, end: b.end }, tol, out, depth + 1);
}

function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    s += cross(pts[i], pts[(i + 1) % pts.length]);
  }
  return s / 2;
}

function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > p.y) !== (yj > p.y)) &&
      (p.x < ((xj - xi) * (p.y - yi)) / ((yj - yi) || EPS) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function cleanRing(pts, minDist = 0.05) {
  const out = [];
  for (const p of pts) {
    if (!out.length || dist(p, out[out.length - 1]) > minDist) out.push(p);
  }
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= minDist) out.pop();
  return out;
}

function cleanOpen(pts, minDist = 0.05) {
  const out = [];
  for (const p of pts) {
    if (!out.length || dist(p, out[out.length - 1]) > minDist) out.push(p);
  }
  return out;
}

function flattenCurve(curve, tol) {
  const bs = curve.beziers.toArray();
  if (!bs.length) return [];
  const out = [pt(bs[0].start.x, bs[0].start.y)];
  for (const b of bs) flattenBezier(b, tol, out);
  return curve.isClosed ? cleanRing(out, 0.05) : cleanOpen(out, 0.05);
}

function lineIntersect(p, r, q, s) {
  const d = cross(r, s);
  if (Math.abs(d) < EPS) return null;
  return add(p, mul(r, cross(sub(q, p), s) / d));
}

function addArc(out, center, n0, n1, radius) {
  const start = Math.atan2(n0.y, n0.x);
  const end = Math.atan2(n1.y, n1.x);
  let delta = end - start;
  const dir = Math.sign(cross(n0, n1)) || 1;
  if (dir > 0) {
    while (delta < 0) delta += Math.PI * 2;
  } else {
    while (delta > 0) delta -= Math.PI * 2;
  }
  const steps = Math.min(72, Math.max(3, Math.ceil(Math.abs(delta) / (Math.PI / 24))));
  for (let j = 0; j <= steps; j++) {
    const ang = start + (delta * j) / steps;
    out.push(add(center, pt(Math.cos(ang) * radius, Math.sin(ang) * radius)));
  }
}

function normalizeWinding(pts, wantPositive) {
  const area = signedArea(pts);
  if ((wantPositive && area < 0) || (!wantPositive && area > 0)) {
    return [...pts].reverse();
  }
  return pts;
}

function buildRawOffsetRing(ccwPoints, d, join, miterLimit) {
  const n = ccwPoints.length;
  const r = Math.abs(d);
  const out = [];

  for (let i = 0; i < n; i++) {
    const prev = ccwPoints[(i + n - 1) % n];
    const p = ccwPoints[i];
    const next = ccwPoints[(i + 1) % n];
    const e0 = norm(sub(p, prev));
    const e1 = norm(sub(next, p));
    if (len(e0) < EPS || len(e1) < EPS) continue;

    const n0 = mul(pt(e0.y, -e0.x), d);
    const n1 = mul(pt(e1.y, -e1.x), d);
    const a = add(p, n0);
    const b = add(p, n1);
    const hit = lineIntersect(a, e0, b, e1);
    const convex = cross(e0, e1) * d > 0;

    if (!convex) {
      if (hit && dist(hit, p) <= r * 1.15) {
        out.push(hit);
      } else {
        out.push(a, b);
      }
    } else if (join === 'Miter' && hit && dist(hit, p) <= r * miterLimit) {
      out.push(hit);
    } else if (join === 'Round') {
      addArc(out, p, n0, n1, r);
    } else {
      out.push(a, b);
    }
  }
  return cleanRing(out, 0.05);
}

function extractTrueOffsetLoops(rawRing, d) {
  const n = rawRing.length;
  if (n < 3) return [];

  const splits = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const p = rawRing[i];
    const r = sub(rawRing[(i + 1) % n], p);
    const minX1 = Math.min(p.x, p.x + r.x), maxX1 = Math.max(p.x, p.x + r.x);
    const minY1 = Math.min(p.y, p.y + r.y), maxY1 = Math.max(p.y, p.y + r.y);

    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const q = rawRing[j];
      const s = sub(rawRing[(j + 1) % n], q);
      if (Math.max(q.x, q.x + s.x) < minX1 || Math.min(q.x, q.x + s.x) > maxX1) continue;
      if (Math.max(q.y, q.y + s.y) < minY1 || Math.min(q.y, q.y + s.y) > maxY1) continue;

      const den = cross(r, s);
      if (Math.abs(den) < EPS) continue;
      const t = cross(sub(q, p), s) / den;
      const u = cross(sub(q, p), r) / den;
      if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) {
        const hit = add(p, mul(r, t));
        splits[i].push({ t, pt: hit });
        splits[j].push({ t: u, pt: hit });
      }
    }
  }

  const verts = [];
  for (let i = 0; i < n; i++) {
    verts.push(rawRing[i]);
    if (splits[i].length) {
      splits[i].sort((a, b) => a.t - b.t);
      for (const sp of splits[i]) {
        if (dist(sp.pt, verts[verts.length - 1]) > 1e-4) verts.push(sp.pt);
      }
    }
  }
  const poly = cleanRing(verts, 1e-4);
  const m = poly.length;
  if (m < 3) return [];

  const uniquePts = [];
  const adj = [];
  const getVertexId = p => {
    for (let i = 0; i < uniquePts.length; i++) {
      if (dist(uniquePts[i], p) < 1e-3) return i;
    }
    uniquePts.push(p);
    adj.push([]);
    return uniquePts.length - 1;
  };

  const windingAt = testPt => {
    let wn = 0;
    for (let i = 0; i < m; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % m];
      if (a.y <= testPt.y) {
        if (b.y > testPt.y && cross(sub(b, a), sub(testPt, a)) > 0) wn++;
      } else {
        if (b.y <= testPt.y && cross(sub(b, a), sub(testPt, a)) < 0) wn--;
      }
    }
    return wn;
  };

  const edges = [];
  for (let i = 0; i < m; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % m];
    const seg = sub(b, a);
    const l = len(seg);
    if (l < 1e-4) continue;

    const mid = lerp(a, b, 0.5);
    const leftN = mul(pt(-seg.y / l, seg.x / l), 1e-3);
    const rightN = mul(pt(seg.y / l, -seg.x / l), 1e-3);

    const wLeft = windingAt(add(mid, leftN));
    const wRight = windingAt(add(mid, rightN));

    const isOuterBoundary = d > 0
      ? (wLeft > 0 && wRight <= 0)
      : (wLeft >= 1 && wRight < 1);

    if (isOuterBoundary) {
      const u = getVertexId(a);
      const v = getVertexId(b);
      if (u !== v) {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const edgeIdx = edges.length;
        edges.push({ u, v, angle, used: false });
        adj[u].push(edgeIdx);
      }
    }
  }

  const loops = [];
  for (let startIdx = 0; startIdx < edges.length; startIdx++) {
    if (edges[startIdx].used) continue;
    const cycle = [];
    let currIdx = startIdx;
    let guard = 0;

    while (currIdx !== -1 && !edges[currIdx].used && guard++ < edges.length + 5) {
      const e = edges[currIdx];
      e.used = true;
      cycle.push(uniquePts[e.u]);

      const outgoing = adj[e.v].filter(idx => !edges[idx].used);
      if (outgoing.length === 0) break;
      if (outgoing.length === 1) {
        currIdx = outgoing[0];
      } else {
        const revAngle = Math.atan2(
          uniquePts[e.u].y - uniquePts[e.v].y,
          uniquePts[e.u].x - uniquePts[e.v].x
        );
        let bestIdx = -1;
        let bestDelta = Infinity;
        for (const candIdx of outgoing) {
          let delta = edges[candIdx].angle - revAngle;
          while (delta <= 0) delta += Math.PI * 2;
          if (delta < bestDelta) {
            bestDelta = delta;
            bestIdx = candIdx;
          }
        }
        currIdx = bestIdx;
      }
    }

    const cleaned = cleanRing(cycle, 0.05);
    if (cleaned.length >= 3 && Math.abs(signedArea(cleaned)) > 2.0) {
      loops.push(cleaned);
    }
  }

  return loops;
}

function offsetClosedRing(points, d, join, miterLimit) {
  const n = points.length;
  if (n < 3 || Math.abs(signedArea(points)) < EPS) return [];
  const ccw = normalizeWinding(points, true);
  const raw = buildRawOffsetRing(ccw, d, join, miterLimit);
  return extractTrueOffsetLoops(raw, d);
}

function offsetOpenPath(points, d, join, miterLimit) {
  const n = points.length;
  const r = Math.abs(d);
  if (n < 2 || r < EPS) return [];

  const left = [];
  const right = [];

  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const e = norm(sub(points[1], points[0]));
      const nrm = mul(pt(-e.y, e.x), r);
      left.push(add(points[0], nrm));
      right.push(sub(points[0], nrm));
    } else if (i === n - 1) {
      const e = norm(sub(points[n - 1], points[n - 2]));
      const nrm = mul(pt(-e.y, e.x), r);
      left.push(add(points[n - 1], nrm));
      right.push(sub(points[n - 1], nrm));
    } else {
      const e0 = norm(sub(points[i], points[i - 1]));
      const e1 = norm(sub(points[i + 1], points[i]));
      const nL0 = mul(pt(-e0.y, e0.x), r);
      const nL1 = mul(pt(-e1.y, e1.x), r);
      const hitL = lineIntersect(add(points[i], nL0), e0, add(points[i], nL1), e1);
      if (join === 'Miter' && hitL && dist(hitL, points[i]) <= r * miterLimit) {
        left.push(hitL);
      } else if (join === 'Round' && cross(e0, e1) < 0) {
        addArc(left, points[i], nL0, nL1, r);
      } else {
        left.push(add(points[i], nL0), add(points[i], nL1));
      }

      const nR0 = mul(pt(e0.y, -e0.x), r);
      const nR1 = mul(pt(e1.y, -e1.x), r);
      const hitR = lineIntersect(add(points[i], nR0), e0, add(points[i], nR1), e1);
      if (join === 'Miter' && hitR && dist(hitR, points[i]) <= r * miterLimit) {
        right.push(hitR);
      } else if (join === 'Round' && cross(e0, e1) > 0) {
        addArc(right, points[i], nR0, nR1, r);
      } else {
        right.push(add(points[i], nR0), add(points[i], nR1));
      }
    }
  }

  const outline = [...left];
  if (join === 'Round') {
    const endN = sub(left[left.length - 1], points[n - 1]);
    const endS = sub(right[right.length - 1], points[n - 1]);
    addArc(outline, points[n - 1], endN, endS, r);
  }
  outline.push(...right.reverse());
  if (join === 'Round') {
    const startS = sub(right[0], points[0]);
    const startN = sub(left[0], points[0]);
    addArc(outline, points[0], startS, startN, r);
  }

  const ccw = normalizeWinding(cleanRing(outline, 0.05), true);
  return extractTrueOffsetLoops(ccw, r);
}

function ringToCurve(points) {
  const b = CurveBuilder.create().beginXY(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    b.addBezierXY(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, points[i].x, points[i].y);
  }
  const last = points[points.length - 1];
  const first = points[0];
  b.addBezierXY(last.x, last.y, first.x, first.y, first.x, first.y);
  b.close();
  return b.createCurve();
}

function collectCurveNodes(nodes, out = []) {
  for (const node of nodes) {
    if (node.isPolyCurveNode || node.polyCurve) {
      out.push(node);
    } else if (node.children) {
      collectCurveNodes(node.children.toArray(), out);
    }
  }
  return out;
}

function autoConvertShapesIfNeeded(doc) {
  let selected = doc.selection.nodes.toArray();
  let curves = collectCurveNodes(selected);
  if (curves.length > 0 || selected.length === 0) return curves;

  const convMethod = Object.getOwnPropertyNames(DocumentCommand).find(k => /convert.*curve/i.test(k));
  if (convMethod && typeof DocumentCommand[convMethod] === 'function') {
    try {
      doc.executeCommand(DocumentCommand[convMethod](doc.selection.nodes));
      selected = doc.selection.nodes.toArray();
      curves = collectCurveNodes(selected);
    } catch (e) {}
  }
  return curves;
}

function buildOffsetRings(originalPoly, distancePx, join, miterLimit, stickerMode) {
  if (Math.abs(distancePx) < EPS) {
    return originalPoly.curves.toArray();
  }

  const tolerancePx = 0.08;
  const rawCurves = originalPoly.curves.toArray();
  const closedRings = [];
  const openPaths = [];

  for (const c of rawCurves) {
    const pts = flattenCurve(c, tolerancePx);
    if (c.isClosed && pts.length >= 3) {
      closedRings.push(pts);
    } else if (!c.isClosed && pts.length >= 2) {
      openPaths.push(pts);
    }
  }

  const items = closedRings.map((pts, idx) => {
    let depth = 0;
    const testPt = pts[0];
    for (let j = 0; j < closedRings.length; j++) {
      if (idx !== j && pointInPoly(testPt, closedRings[j])) depth++;
    }
    return { pts, isHole: depth % 2 === 1 };
  });

  const outCurves = [];
  for (const { pts, isHole } of items) {
    if (stickerMode && isHole && distancePx > 0) continue;

    const effectiveDist = isHole ? -distancePx : distancePx;
    const offsetRings = offsetClosedRing(pts, effectiveDist, join, miterLimit);

    for (const ring of offsetRings) {
      if (ring.length >= 3) {
        outCurves.push(ringToCurve(normalizeWinding(ring, !isHole)));
      }
    }
  }

  for (const pts of openPaths) {
    const offsetRings = offsetOpenPath(pts, distancePx, join, miterLimit);
    for (const ring of offsetRings) {
      if (ring.length >= 3) {
        outCurves.push(ringToCurve(normalizeWinding(ring, true)));
      }
    }
  }

  return outCurves;
}

function copyDefinition(node, poly, label, windingFill, fillDesc) {
  const def = PolyCurveNodeDefinition.create(
    poly,
    fillDesc,
    node.penFillDescriptor,
    node.lineStyleDescriptor,
    node.transparencyFillDescriptor
  );
  def.transform = node.baseToSpreadTransform;
  def.userDescription = label;
  if ('isWindingFill' in def) def.isWindingFill = windingFill;
  return def;
}

function createOffsetCommand(sources, opts) {
  const cmds = [];

  for (const { node, original } of sources) {
    const steps = Math.max(1, Math.round(opts.copies));
    const fillDesc = buildFillFromOptions(opts, node.brushFillDescriptor);

    const builder = AddChildNodesCommandBuilder.create();
    let added = 0;

    for (let step = 1; step <= steps; step++) {
      const distPx = opts.distance * step;
      const curves = buildOffsetRings(original, distPx, opts.join, opts.miterLimit, opts.stickerMode);
      if (curves.length === 0) continue;

      const signStr = distPx > 0 ? '+' : '';
      const baseLabel = `Offset Path (${signStr}${Number(distPx.toFixed(1))} px)`;

      if (opts.separateCurves) {
        curves.forEach((c, idx) => {
          const poly = PolyCurve.create();
          poly.addCurve(c);
          builder.addNode(copyDefinition(node, poly, `${baseLabel} #${idx + 1}`, true, fillDesc));
          added++;
        });
      } else {
        const poly = PolyCurve.create();
        for (const c of curves) poly.addCurve(c);

        if (opts.keepOriginal || steps > 1) {
          builder.addNode(copyDefinition(node, poly, baseLabel, opts.stickerMode, fillDesc));
          added++;
        } else {
          cmds.push(DocumentCommand.createSetCurves(node.curvesInterface, poly));
        }
      }
    }

    if (added > 0) cmds.push(builder.createCommand(true));
  }

  return compound(cmds);
}

function buildDialog() {
  const dlg = Dialog.create('Offset Path Pro');
  const col = dlg.addColumn();

  const joinGroup = col.addGroup('Corner Join');
  dlg.join = joinGroup.addRadioGroup('', JoinNames, 0);

  const opts = col.addGroup('Options');
  const unit = UnitType.Pixel ?? UnitType.Number;
  dlg.distance = opts.addUnitValueEditor('Offset Distance', unit, unit, 8, -10000, 10000).setPrecision(2);
  dlg.miterLimit = opts.addUnitValueEditor('Miter Limit', UnitType.Number, UnitType.Number, 4, 1, 50).setPrecision(1);
  dlg.copies = opts.addUnitValueEditor('Copies', UnitType.Number, UnitType.Number, 1, 1, 50).setPrecision(0);
  dlg.stickerMode = opts.addSwitch('Sticker Mode (Solid Fill)', true);
  dlg.separateCurves = opts.addSwitch('Split Each Letter to Own Layer', false);
  dlg.keepOriginal = opts.addSwitch('Keep Original', true);

  const colorGroup = col.addGroup('Fill Colour');
  dlg.useCustomColor = colorGroup.addSwitch('Use Custom Fill Colour', true);
  dlg.preset = colorGroup.addComboBox('Colour Preset', PresetNames, 0);

  return dlg;
}

function readOptions(dlg) {
  return {
    distance: dlg.distance.value,
    join: JoinNames[dlg.join.selectedIndex] || 'Round',
    miterLimit: dlg.miterLimit.value,
    copies: dlg.copies.value,
    stickerMode: dlg.stickerMode.value,
    separateCurves: dlg.separateCurves.value,
    keepOriginal: dlg.keepOriginal.value,
    useCustomColor: dlg.useCustomColor.value,
    preset: PresetNames[dlg.preset.selectedIndex] || 'Hot Pink'
  };
}

function main() {
  const doc = Document.current;
  if (!doc) {
    alert('Open a document first before running Offset Path Pro.');
    return;
  }

  if (doc.selection.nodes.toArray().length === 0) {
    alert('Select a shape, text, or curve first.');
    return;
  }

  const nodes = autoConvertShapesIfNeeded(doc);
  if (nodes.length === 0) {
    alert('Please convert your shape to curves first (Ctrl+Enter on Windows / Cmd+Return on Mac), then run Offset Path Pro.');
    return;
  }

  const sources = nodes.map(node => ({ node, original: node.polyCurve.clone() }));
  const dlg = buildDialog();

  const update = preview => {
    const cmd = createOffsetCommand(sources, readOptions(dlg));
    if (cmd) doc.executeCommand(cmd, preview);
    else doc.clearPreviews();
  };

  dlg.onControlValueChangedHandler = () => update(true);
  update(true);

  if (isOk(dlg.runModal())) {
    update(false);
  }
  doc.clearPreviews();
}

main();
