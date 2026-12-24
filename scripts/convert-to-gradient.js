/**
 * name: Convert to Gradient v11 (EN)
 * description: Converts the solid fill (and optionally solid stroke) of the selected
 * objects, including all children of selected groups, into a gradient (Linear, Radial
 * or Elliptical). Supports text objects (art text and frame text) with solid fill/stroke.
 * Separate reversal for lightness and saturation, angle jitter, 2/3/5 stops, random
 * variation, presets in the AffinityScriptPresets folder (prefix identical to the
 * German version).
 *
 * NEW in v11:
 *  - BUGFIX stroke: with the "Stroke" option enabled, objects without a stroke received a
 *    default stroke (0.2 pt). Affinity reports a solid pen colour even for objects without
 *    a visible stroke. The stroke width is now checked as well: only objects with a stroke
 *    width > 0 are processed (stroke width 0 = no stroke). Applies to vector objects
 *    (lineStyleInterface.lineWeight) and text (GlyphAtts.lineStyleDescriptor).
 *    The check runs at start-up and again on every pass.
 *  - Resizable dialog.
 * v10: guarded colour access (fill.colour = undefined), fill re-checked on every pass.
 * v9: separate lightness/saturation reversal, File.create(), null check on dialog result.
 * v8: robust rollback (fallback to stepwise history.undo() at position 0).
 * version: 11.0.0
 * author: Claude
 */
"use strict";

const { Document } = require("/document.js");
const { Colour, Gradient } = require("/colours.js");
const { GradientFill, FillDescriptor, GradientFillType, FillType } = require("/fills.js");
const { Transform } = require("/geometry.js");
const { DocumentCommand, CompoundCommandBuilder } = require("/commands.js");
const { Selection, TextSelection } = require("/selections.js");
const { Story } = require("/story.js");
const { StoryDelta } = require("/storydelta.js");
const { Dialog, DialogResult } = require("/dialog.js");
const { UnitType } = require("/units.js");
const { app } = require("/application.js");
const { File, FileSystemApi } = require("/fs.js");

const TITLE = "Convert to Gradient";

// ─── Initial checks ────────────────────────────────────────────────────
const doc = Document.current;
if (!doc) {
  console.log("ERROR: No document open.");
  app.alert("Please open a document first.", TITLE);
  return;
}

const initialItems = [...doc.selection.nodes];
if (initialItems.length === 0) {
  console.log("ERROR: Please select at least one object first.");
  app.alert("Please select at least one object first.", TITLE);
  return;
}
const initialSelection = Selection.create(doc, initialItems);

// ─── v10: guarded colour access ─────────────────────────────────────────
function toColour(c) { return (c instanceof Colour) ? c : new Colour(c); }
function nodeName(node) {
  try { return node.userDescription || node.defaultDescription || "Object"; } catch (e) { return "Object"; }
}
// Returns {h,s,l,alpha} of a FillDescriptor's base colour, or null.
function baseHslOf(fd) {
  try {
    if (!fd || !fd.fill) return null;
    const f = fd.fill;
    const ft = f.fillType ? f.fillType.value : -1;
    if (ft === FillType.Solid.value) {
      const c = f.colour;
      if (!c) return null;
      const h = toColour(c).hslaf;
      return h ? { h: h.h, s: h.s, l: h.l, alpha: h.alpha } : null;
    }
    if (ft === FillType.Gradient.value && f.gradient && f.gradient.stopCount > 0) {
      const g = f.gradient;
      const h = toColour(g.getStop(Math.floor(g.stopCount / 2)).colour).hslaf;
      return h ? { h: h.h, s: h.s, l: h.l, alpha: h.alpha } : null;
    }
  } catch (e) {}
  return null;
}
function isSolidFD(fd) {
  try { return !!fd && fd.fillType.value === FillType.Solid.value; } catch (e) { return false; }
}

// ─── v11: stroke width check (width 0 = no stroke) ──────────────────────
const MIN_STROKE_WEIGHT = 1e-6;
function strokeWeightOfNode(node) {
  try {
    const ls = node.lineStyleInterface;
    if (!ls) return 0;
    const w = ls.lineWeight;
    return (typeof w === "number" && isFinite(w)) ? w : 0;
  } catch (e) { return 0; }
}
function strokeWeightOfGlyphAtts(atts) {
  try {
    const w = atts.lineStyleDescriptor.lineStyle.weight;
    return (typeof w === "number" && isFinite(w)) ? w : 0;
  } catch (e) { return 0; }
}
function nodeHasRealStroke(node) {
  try {
    if (!node.hasPenFill) return false;
  } catch (e) {}
  return strokeWeightOfNode(node) > MIN_STROKE_WEIGHT;
}
function textHasRealStroke(atts) {
  return strokeWeightOfGlyphAtts(atts) > MIN_STROKE_WEIGHT;
}

// ─── Robust history rollback (v8) ───────────────────────────────────────
function rollbackToPosition(pos) {
  try {
    if (doc.history.position !== pos) doc.history.position = pos;
  } catch (e) {
    console.log("History jump failed (" + e.message + ") – falling back to stepwise undo.");
  }
  let guard = 0;
  while (doc.history.position > pos && doc.history.canUndo && guard < 10000) {
    try { doc.history.undo(); } catch (e) { console.log("Undo error: " + e.message); break; }
    guard++;
  }
  if (doc.history.position !== pos) {
    console.log("Warning: history rollback incomplete (position " + doc.history.position + " instead of " + pos + ").");
  }
}

// ─── Text node detection ────────────────────────────────────────────────
function isTextNode(node) {
  const tag = node[Symbol.toStringTag] || "";
  return tag === "ArtTextNode" || tag === "FrameTextNode";
}

function getMarkingCharIndexes(story) {
  const idxs = [];
  for (let i = 0; i < story.length; i++) {
    try {
      if (story.getGlyph(i).isMarking) idxs.push(i);
    } catch (e) {
      idxs.push(i);
    }
  }
  return idxs;
}

// ─── Collect leaf objects ───────────────────────────────────────────────
const leaves = [];
function collectLeaves(node, out) {
  if (node.children && node.children.length > 0) {
    for (const ch of node.children) collectLeaves(ch, out);
  } else {
    out.push(node);
  }
}
for (const item of initialItems) collectLeaves(item, leaves);

const brushTargets = [];
const penTargets = [];
let penSkippedNoWeight = 0;
leaves.forEach((node, idx) => {
  if (isTextNode(node)) {
    try {
      const story = node.story;
      if (story && story.length > 0) {
        const atts = story.getGlyphAtts(0);
        if (isSolidFD(atts.brushFill)) brushTargets.push({ node, idx, isText: true });
        if (isSolidFD(atts.penFill)) {
          if (textHasRealStroke(atts)) penTargets.push({ node, idx, isText: true });
          else penSkippedNoWeight++;
        }
      }
    } catch (e) {}
    return;
  }
  try {
    if (node.curvesInterface && isSolidFD(node.brushFillDescriptor)) {
      brushTargets.push({ node, idx, isText: false });
    }
  } catch (e) {}
  try {
    if (node.curvesInterface && node.hasPenFill && isSolidFD(node.penFillDescriptor)) {
      if (nodeHasRealStroke(node)) penTargets.push({ node, idx, isText: false });
      else penSkippedNoWeight++;
    }
  } catch (e) {}
});

const textTargetCount = brushTargets.filter((t) => t.isText).length + penTargets.filter((t) => t.isText).length;

if (brushTargets.length === 0 && penTargets.length === 0) {
  const msg = "No objects with a solid fill or stroke found in the selection (or the children of selected groups).\n\nNote: objects that already have a gradient, hatch or bitmap fill, or no fill at all, are skipped - only solid colours can be converted. Strokes are only considered if their width is greater than 0.";
  console.log(msg);
  app.alert(msg, TITLE);
  return;
}

// ─── Seedable PRNG (mulberry32) ─────────────────────────────────────────
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRandomDeltas(seed, count) {
  const rng = mulberry32(seed);
  const arr = [];
  for (let i = 0; i < count; i++) arr.push(rng() * 2 - 1);
  return arr;
}

// ─── Angle jitter (only with Extent = Manual angle) ─────────────────────
function jitterOffsetDeg(cfg, leafIndex, sub) {
  if (cfg.extentMode !== 2 || !(cfg.jitterAmount > 0)) return 0;
  const rng = mulberry32((Math.imul(cfg.seed | 0, 1000003) + Math.imul(leafIndex, 7919) + Math.imul(sub, 104729) + 12345) >>> 0);
  rng();
  const r = rng() * 2 - 1;
  const amount = cfg.jitterAmount, step = cfg.jitterStep;
  if (!(step > 0)) return r * amount;
  const n = Math.floor(amount / step + 1e-9);
  if (n === 0) return 0;
  const idx = Math.min(2 * n, Math.floor(((r + 1) / 2) * (2 * n + 1))) - n;
  return idx * step;
}

function cfgWithJitter(cfg, leafIndex, sub) {
  const off = jitterOffsetDeg(cfg, leafIndex, sub);
  return off === 0 ? cfg : Object.assign({}, cfg, { angleDeg: cfg.angleDeg + off });
}

// ─── Geometry helpers ───────────────────────────────────────────────────
const SAMPLES_PER_SEGMENT = 24;

function collectSamplePoints(node) {
  const pc = node.curvesInterface.polyCurve;
  const pts = [];
  for (let ci = 0; ci < pc.curveCount; ci++) {
    const curve = pc.at(ci);
    for (const bz of curve.beziers) {
      for (let s = 0; s <= SAMPLES_PER_SEGMENT; s++) pts.push(bz.evaluate(s / SAMPLES_PER_SEGMENT));
    }
  }
  return pts;
}

function collectAnchorPoints(node) {
  const pc = node.curvesInterface.polyCurve;
  const pts = [];
  for (let ci = 0; ci < pc.curveCount; ci++) {
    const curve = pc.at(ci);
    for (const bz of curve.beziers) pts.push(bz.start);
  }
  return pts;
}

function findExtreme(points, refPt, wantFarthest, minDistSq) {
  let best = null;
  let bestDSq = wantFarthest ? -1 : Infinity;
  for (const pt of points) {
    const dx = pt.x - refPt.x, dy = pt.y - refPt.y;
    const dSq = dx * dx + dy * dy;
    if (minDistSq != null && dSq < minDistSq) continue;
    if (wantFarthest ? dSq > bestDSq : dSq < bestDSq) {
      bestDSq = dSq;
      best = pt;
    }
  }
  return best ? { pt: best, distSq: bestDSq } : null;
}

function getBBoxCenter(node) {
  const bb = node.curvesInterface.polyCurve.getExactBoundingBox(null);
  if (!bb) return { x: 0, y: 0 };
  return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 };
}

function getRefPoint(node, refMode) {
  if (refMode === 0) {
    const pc = node.curvesInterface.polyCurve;
    if (pc.curveCount === 0) return null;
    const firstBez = [...pc.at(0).beziers];
    if (firstBez.length === 0) return null;
    return firstBez[0].start;
  }
  if (refMode === 2) {
    try {
      const fp = node.transformInterface.focalPoint;
      if (fp.isValid) return { x: fp.point.x, y: fp.point.y };
    } catch (e) {}
  }
  return getBBoxCenter(node);
}

function symmetrizeAxisForCenteredLinear(axis, cfg) {
  if (cfg.gradType !== 0 || cfg.refMode === 0) return axis;
  const vx = axis.end.x - axis.start.x, vy = axis.end.y - axis.start.y;
  return { start: { x: axis.start.x - vx, y: axis.start.y - vy }, end: axis.end };
}

function computeAxis(node, cfg) {
  const refPt = getRefPoint(node, cfg.refMode);
  if (!refPt) return null;

  const bb = node.curvesInterface.polyCurve.getExactBoundingBox(null);
  const bboxDiag = bb ? Math.sqrt(bb.width * bb.width + bb.height * bb.height) : 1;

  let extentPt;
  if (cfg.extentMode === 2) {
    const points = collectSamplePoints(node);
    if (points.length === 0) return null;
    const far = findExtreme(points, refPt, true, null);
    const reach = far ? Math.sqrt(far.distSq) : bboxDiag;
    const rad = (cfg.angleDeg * Math.PI) / 180;
    extentPt = { x: refPt.x + Math.cos(rad) * reach, y: refPt.y + Math.sin(rad) * reach };
  } else if (cfg.extentMode === 1) {
    const anchors = collectAnchorPoints(node);
    if (anchors.length === 0) return null;
    const minThreshold = Math.pow(bboxDiag * 0.02, 2);
    let nearest = findExtreme(anchors, refPt, false, minThreshold);
    if (!nearest) nearest = findExtreme(anchors, refPt, true, null);
    extentPt = nearest ? nearest.pt : null;
  } else {
    const points = collectSamplePoints(node);
    if (points.length === 0) return null;
    const far = findExtreme(points, refPt, true, null);
    extentPt = far ? far.pt : null;
  }
  if (!extentPt) return null;

  const dx = extentPt.x - refPt.x, dy = extentPt.y - refPt.y;
  if (dx * dx + dy * dy <= 1e-6) return null;
  return symmetrizeAxisForCenteredLinear({ start: refPt, end: extentPt }, cfg);
}

function buildTransform(axis, gradType, bboxForRatio) {
  const axisX = axis.end.x - axis.start.x;
  const axisY = axis.end.y - axis.start.y;
  const tr = Transform.createIdentity();
  const d = tr.data;
  if (gradType === 2) {
    let ratio = 1;
    if (bboxForRatio && bboxForRatio.width > 0 && bboxForRatio.height > 0) {
      ratio = Math.min(bboxForRatio.width, bboxForRatio.height) / Math.max(bboxForRatio.width, bboxForRatio.height);
    }
    d[0] = axisX; d[3] = axisY;
    d[1] = -axisY * ratio; d[4] = axisX * ratio;
  } else {
    d[0] = axisX; d[3] = axisY;
    d[1] = -axisY; d[4] = axisX;
  }
  d[2] = axis.start.x; d[5] = axis.start.y;
  return tr;
}

function computeAxisForTextBB(bb, cfg) {
  if (!bb || bb.width <= 0 || bb.height <= 0) return null;

  const refPt = cfg.refMode === 0
    ? { x: bb.x, y: bb.y + bb.height / 2 }
    : { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 };

  let extentPt;
  if (cfg.extentMode === 2) {
    const reach = Math.sqrt(bb.width * bb.width + bb.height * bb.height) / 2;
    const rad = (cfg.angleDeg * Math.PI) / 180;
    extentPt = { x: refPt.x + Math.cos(rad) * reach, y: refPt.y + Math.sin(rad) * reach };
  } else if (cfg.extentMode === 1) {
    extentPt = { x: refPt.x, y: bb.y + bb.height };
  } else {
    extentPt = { x: bb.x + bb.width, y: refPt.y };
  }
  const dx = extentPt.x - refPt.x, dy = extentPt.y - refPt.y;
  if (dx * dx + dy * dy <= 1e-6) return null;
  return symmetrizeAxisForCenteredLinear({ start: refPt, end: extentPt }, cfg);
}

// ─── Colour helpers ─────────────────────────────────────────────────────
function clamp01(v) { return Math.max(0, Math.min(1, v)); }

// stopMode: 0 = 2 stops, 1 = 3 stops, 2 = 5 stops
function buildStops(baseHsl, facL, facS, facA, stopMode, reverseL, reverseS) {
  let lStart = clamp01(baseHsl.l + (0 - baseHsl.l) * facL);
  let lEnd   = clamp01(baseHsl.l + (1 - baseHsl.l) * facL);
  let sStart = clamp01(baseHsl.s + (0 - baseHsl.s) * facS);
  let sEnd   = clamp01(baseHsl.s + (1 - baseHsl.s) * facS);
  const aStart = clamp01(baseHsl.alpha * (1 - facA));
  const aEnd   = clamp01(baseHsl.alpha * (1 - facA));

  if (reverseL) { const t = lStart; lStart = lEnd; lEnd = t; }
  if (reverseS) { const t = sStart; sStart = sEnd; sEnd = t; }

  function mk(l, s, a) {
    return Colour.createHSLAf({ h: baseHsl.h, s: s, l: l, alpha: a });
  }

  const start = mk(lStart, sStart, aStart);
  const mid = mk(baseHsl.l, baseHsl.s, baseHsl.alpha);
  const end = mk(lEnd, sEnd, aEnd);

  if (stopMode === 0) {
    return [
      { colour: start, position: 0, midpoint: 0.5 },
      { colour: end, position: 1, midpoint: 0.5 },
    ];
  }
  if (stopMode === 1) {
    return [
      { colour: start, position: 0, midpoint: 0.5 },
      { colour: mid, position: 0.5, midpoint: 0.5 },
      { colour: end, position: 1, midpoint: 0.5 },
    ];
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  const lQ1 = lerp(lStart, baseHsl.l, 0.5), sQ1 = lerp(sStart, baseHsl.s, 0.5), aQ1 = lerp(aStart, baseHsl.alpha, 0.5);
  const lQ3 = lerp(baseHsl.l, lEnd, 0.5), sQ3 = lerp(baseHsl.s, sEnd, 0.5), aQ3 = lerp(baseHsl.alpha, aEnd, 0.5);
  return [
    { colour: start, position: 0, midpoint: 0.5 },
    { colour: mk(lQ1, sQ1, aQ1), position: 0.25, midpoint: 0.5 },
    { colour: mid, position: 0.5, midpoint: 0.5 },
    { colour: mk(lQ3, sQ3, aQ3), position: 0.75, midpoint: 0.5 },
    { colour: end, position: 1, midpoint: 0.5 },
  ];
}

// ─── FillDescriptor for a VECTOR object ─────────────────────────────────
function buildGradientFDFor(node, baseFD, cfg, leafIndex, randomDeltas) {
  const baseHsl = baseHslOf(baseFD);
  if (!baseHsl) return null;

  const cfgJ = cfgWithJitter(cfg, leafIndex, 0);
  const axis = computeAxis(node, cfgJ);
  if (!axis) return null;

  let facL = cfg.facL, facS = cfg.facS;
  if (cfg.randomEnabled && randomDeltas) {
    const delta = randomDeltas[leafIndex] * (cfg.randomStrength / 100);
    facL = clamp01(facL + delta);
    facS = clamp01(facS + delta);
  }

  const stops = buildStops(baseHsl, facL, facS, cfg.facA, cfg.stopMode, cfg.reverseL, cfg.reverseS);
  const grad = Gradient.create(stops);
  const gradFill = GradientFill.create(grad, [GradientFillType.Linear, GradientFillType.Radial, GradientFillType.Elliptical][cfg.gradType]);
  const bboxForRatio = node.curvesInterface.polyCurve.getExactBoundingBox(null);
  const tr = buildTransform(axis, cfg.gradType, bboxForRatio);

  return FillDescriptor.create(gradFill, false, tr, baseFD.blendMode, false);
}

// ─── FillDescriptor for TEXT (local bbox → spread, isAnchoredToSpread) ──
function buildGradientFDForText(baseFD, cfg, localBB, toSpreadTransform, facLOverride, facSOverride) {
  const baseHsl = baseHslOf(baseFD);
  if (!baseHsl) return null;

  const localAxis = computeAxisForTextBB(localBB, cfg);
  if (!localAxis) return null;

  const spreadStart = toSpreadTransform.applyToPoint(localAxis.start);
  const spreadEnd = toSpreadTransform.applyToPoint(localAxis.end);
  const axis = { start: spreadStart, end: spreadEnd };

  const facL = facLOverride != null ? facLOverride : cfg.facL;
  const facS = facSOverride != null ? facSOverride : cfg.facS;

  const stops = buildStops(baseHsl, facL, facS, cfg.facA, cfg.stopMode, cfg.reverseL, cfg.reverseS);
  const grad = Gradient.create(stops);
  const gradFill = GradientFill.create(grad, [GradientFillType.Linear, GradientFillType.Radial, GradientFillType.Elliptical][cfg.gradType]);
  const tr = buildTransform(axis, cfg.gradType, localBB);

  return FillDescriptor.create(gradFill, false, tr, baseFD.blendMode, true);
}

function effectiveFactors(cfg, leafIndex, randomDeltas) {
  if (!cfg.randomEnabled || !randomDeltas) return { facL: cfg.facL, facS: cfg.facS };
  const delta = randomDeltas[leafIndex] * (cfg.randomStrength / 100);
  return { facL: clamp01(cfg.facL + delta), facS: clamp01(cfg.facS + delta) };
}

function addTextFormatCommands(builder, node, baseFD, cfg, leafIndex, randomDeltas, usePen) {
  const { facL, facS } = effectiveFactors(cfg, leafIndex, randomDeltas);
  let added = 0;
  const toSpread = node.baseToSpreadTransform;

  if (cfg.textMode === 1) {
    const markIdxs = getMarkingCharIndexes(node.story);
    const n = markIdxs.length;
    if (n === 0) return 0;
    const bbFull = node.baseBox;
    for (let k = 0; k < n; k++) {
      // v11: for strokes, only process characters with a real stroke width
      if (usePen) {
        try { if (!textHasRealStroke(node.story.getGlyphAtts(markIdxs[k]))) continue; } catch (e) { continue; }
      }
      const charBB = {
        x: bbFull.x + (k / n) * bbFull.width,
        y: bbFull.y,
        width: bbFull.width / n,
        height: bbFull.height,
      };
      const cfgJ = cfgWithJitter(cfg, leafIndex, k + 1);
      const fd = buildGradientFDForText(baseFD, cfgJ, charBB, toSpread, facL, facS);
      if (!fd) continue;
      const range = new Story.Range(markIdxs[k], markIdxs[k] + 1);
      const textSel = TextSelection.create([range]);
      const sel = Selection.createEmpty(doc);
      sel.addNode(node);
      sel.addSubSelectionForNode(node, textSel);
      const delta = usePen ? StoryDelta.createPenFill(fd) : StoryDelta.createBrushFill(fd);
      builder.addCommand(DocumentCommand.createFormatText(sel, delta));
      added++;
    }
  } else {
    const bb = node.baseBox;
    const cfgJ = cfgWithJitter(cfg, leafIndex, 0);
    const fd = buildGradientFDForText(baseFD, cfgJ, bb, toSpread, facL, facS);
    if (fd) {
      const delta = usePen ? StoryDelta.createPenFill(fd) : StoryDelta.createBrushFill(fd);
      builder.addCommand(DocumentCommand.createFormatText(node.selfSelection, delta));
      added = 1;
    }
  }
  return added;
}

// v10: every object guarded individually; skipped objects are reported
let lastSkipped = [];
function applyGradients(cfg) {
  const randomDeltas = cfg.randomEnabled ? buildRandomDeltas(cfg.seed, leaves.length) : null;
  const builder = CompoundCommandBuilder.create();
  let count = 0;
  const skipped = [];

  function handle(target, usePen) {
    const { node, idx, isText } = target;
    try {
      if (isText) {
        const atts = node.story.getGlyphAtts(0);
        const baseFD = usePen ? atts.penFill : atts.brushFill;
        if (usePen && !textHasRealStroke(atts)) return;          // v11: width 0 = no stroke
        if (!isSolidFD(baseFD) || !baseHslOf(baseFD)) { skipped.push(nodeName(node)); return; }
        const n = addTextFormatCommands(builder, node, baseFD, cfg, idx, randomDeltas, usePen);
        if (n === 0) skipped.push(nodeName(node));
        count += n;
        return;
      }
      if (usePen && !nodeHasRealStroke(node)) return;              // v11: width 0 = no stroke
      const baseFD = usePen ? node.penFillDescriptor : node.brushFillDescriptor;
      if (!isSolidFD(baseFD)) { skipped.push(nodeName(node)); return; }
      const fd = buildGradientFDFor(node, baseFD, cfg, idx, randomDeltas);
      if (!fd) { skipped.push(nodeName(node)); return; }
      const sel = Selection.create(doc, [node]);
      builder.addCommand(usePen ? DocumentCommand.createSetPenFill(sel, fd) : DocumentCommand.createSetBrushFill(sel, fd));
      count++;
    } catch (e) {
      skipped.push(nodeName(node) + " (" + e.message + ")");
    }
  }

  for (const t of brushTargets) handle(t, false);
  if (cfg.includeStroke) for (const t of penTargets) handle(t, true);

  lastSkipped = skipped;
  if (skipped.length) console.log("Note: " + skipped.length + " object(s) skipped (no readable solid colour): " + skipped.slice(0, 10).join(", ") + (skipped.length > 10 ? " …" : ""));

  if (count === 0) return 0;
  doc.executeCommand(builder.createCommand());
  return count;
}

// ─── Presets (prefix identical to the German version) ───────────────────
const PRESETS_DIR = app.userDesktopPath + "/AffinityScriptPresets";
const PRESET_PREFIX = "FarbverlaufWandeln_";   // identical to the German version

function sanitizePresetName(name) {
  return String(name || "").trim().replace(/[^a-zA-Z0-9 _-]/g, "_").slice(0, 80);
}
function presetPath(name) {
  return PRESETS_DIR + "/" + PRESET_PREFIX + sanitizePresetName(name) + ".json";
}
function savePresetToDisk(name, dataObj) {
  try {
    FileSystemApi.createDirectories(PRESETS_DIR);
    const f = File.create(presetPath(name), "w");
    f.writeStringAsUtf8(JSON.stringify(dataObj, null, 2));
    f.close();
    return true;
  } catch (e) {
    console.log("WARNING: preset could not be saved - " + e);
    return false;
  }
}
function loadPresetFromPath(path) {
  try {
    const buf = File.readAll(path);
    return JSON.parse(buf.toString("utf8"));
  } catch (e) {
    console.log("WARNING: preset could not be loaded - " + e);
    return null;
  }
}
function deletePresetAtPath(path) {
  try {
    FileSystemApi.remove(path);
    return true;
  } catch (e) {
    console.log("WARNING: preset could not be deleted - " + e);
    return false;
  }
}

// ─── Dialog defaults ────────────────────────────────────────────────────
let defGradType = 0;
let defRefMode = 0;
let defExtentMode = 0;
let defAngle = 0;
let defJitterAmount = 0;
let defJitterStep = 0;
let defReverseL = false;
let defReverseS = false;
let defFacL = 40;
let defFacS = 0;
let defFacA = 0;
let defStopMode = 1;
let defRandomEnabled = false;
let defRandomStrength = 10;
let defSeed = 1;
let defIncludeStroke = false;
let defTextMode = 0;

// ─── Preview ────────────────────────────────────────────────────────────
const posBeforePreview = doc.history.position;
let hasPreview = false;

function readCfg(ctrls) {
  return {
    gradType: ctrls.gradTypeCombo.selectedIndex,
    refMode: ctrls.refCombo.selectedIndex,
    extentMode: ctrls.extentCombo.selectedIndex,
    angleDeg: ctrls.angleEditor.value,
    jitterAmount: ctrls.jitterAmountEditor.value,
    jitterStep: ctrls.jitterStepEditor.value,
    reverseL: ctrls.reverseLCheck.value,
    reverseS: ctrls.reverseSCheck.value,
    facL: ctrls.facLEditor.value / 100,
    facS: ctrls.facSEditor.value / 100,
    facA: ctrls.facAEditor.value / 100,
    stopMode: ctrls.stopCombo.selectedIndex,
    randomEnabled: ctrls.randomCheck.value,
    randomStrength: ctrls.randomStrengthEditor.value,
    seed: Math.round(ctrls.seedEditor.value),
    includeStroke: ctrls.strokeCheck.value,
    textMode: ctrls.textModeCombo.selectedIndex,
  };
}

function updatePreview(ctrls) {
  if (hasPreview) rollbackToPosition(posBeforePreview);
  const cfg = readCfg(ctrls);
  const n = applyGradients(cfg);
  hasPreview = true;
  doc.executeCommand(DocumentCommand.createSetSelection(initialSelection));
  return n;
}

function infoLine(includeStroke) {
  return brushTargets.length + " object(s) with solid fill" +
    ", " + penTargets.length + " with solid stroke" + (includeStroke ? " (included)" : "") +
    (textTargetCount > 0 ? " (incl. " + textTargetCount + " text object(s))" : "") + "." +
    (penSkippedNoWeight > 0 ? "\n" + penSkippedNoWeight + " object(s) without a stroke (width 0) are left unchanged." : "");
}

// ─── Dialog ─────────────────────────────────────────────────────────────
let applyResult = false;
let finalCfg = null;

while (true) {
  const dlg = Dialog.create(TITLE);
  dlg.initialWidth = 780;
  dlg.isResizable = true;                       // v11: resizable dialog

  const colLeft = dlg.addColumn();
  const colRight = dlg.addColumn();
  colLeft.widthProportion = 1;
  colRight.widthProportion = 1;

  const grpInfo = colLeft.addGroup("");
  const infoText = grpInfo.addStaticText("", infoLine(defIncludeStroke));

  const grpGeo = colLeft.addGroup("Gradient geometry");
  const gradTypeCombo = grpGeo.addComboBox("Gradient type", ["Linear", "Radial", "Elliptical"], defGradType);
  const refCombo = grpGeo.addComboBox("Reference point", ["Curve start / text start", "Object centre", "Focal point"], defRefMode);
  const extentCombo = grpGeo.addComboBox("Extent", ["Longest axis / text direction", "Shortest axis / text height", "Manual angle"], defExtentMode);
  const angleEditor = grpGeo.addUnitValueEditor("Angle (with manual extent)", UnitType.Degree, UnitType.Degree, defAngle, -180, 180);
  angleEditor.value = defAngle;
  const jitterAmountEditor = grpGeo.addUnitValueEditor("Angle jitter ± (added to the angle)", UnitType.Degree, UnitType.Degree, defJitterAmount, 0, 180);
  jitterAmountEditor.value = defJitterAmount;
  const jitterStepEditor = grpGeo.addUnitValueEditor("Jitter step (0 = continuous)", UnitType.Degree, UnitType.Degree, defJitterStep, 0, 180);
  jitterStepEditor.value = defJitterStep;

  const grpColour = colLeft.addGroup("Colour");
  const facLEditor = grpColour.addUnitValueEditor("Lightness factor (%)", UnitType.Percentage, UnitType.Percentage, defFacL, 0, 100);
  facLEditor.value = defFacL;
  const reverseLCheck = grpColour.addCheckBox("Reverse colour (lightness: light → dark)", defReverseL);
  const facSEditor = grpColour.addUnitValueEditor("Saturation factor (%)", UnitType.Percentage, UnitType.Percentage, defFacS, 0, 100);
  facSEditor.value = defFacS;
  const reverseSCheck = grpColour.addCheckBox("Reverse saturation (saturated → desaturated)", defReverseS);
  const facAEditor = grpColour.addUnitValueEditor("Opacity thinning (%)", UnitType.Percentage, UnitType.Percentage, defFacA, 0, 100);
  facAEditor.value = defFacA;
  const stopCombo = grpColour.addComboBox("Number of stops", ["2 (no middle stop)", "3 (default)", "5 (soft)"], defStopMode);

  const grpRandom = colRight.addGroup("Random variation");
  const randomCheck = grpRandom.addCheckBox("Enable", defRandomEnabled);
  const randomStrengthEditor = grpRandom.addUnitValueEditor("Strength (±%)", UnitType.Percentage, UnitType.Percentage, defRandomStrength, 0, 100);
  randomStrengthEditor.value = defRandomStrength;
  const seedEditor = grpRandom.addUnitValueEditor("Seed (variation + angle jitter)", UnitType.Number, UnitType.Number, defSeed, 0, 999999);
  seedEditor.value = defSeed;

  const grpStroke = colRight.addGroup("Stroke");
  const strokeCheck = grpStroke.addCheckBox("Include solid stroke (width > 0 only)", defIncludeStroke);

  const grpText = colRight.addGroup("Text processing");
  const textModeCombo = grpText.addComboBox("Processing", ["Whole text", "Individual characters"], defTextMode);

  const grpAction = colRight.addGroup("");
  const previewBtn = grpAction.addButton("▶ Update preview");

  const grpPresets = colRight.addGroup("Presets");
  const presetSaveBtn = grpPresets.addButton("💾 Save…");
  const presetLoadBtn = grpPresets.addButton("📂 Load…");
  const presetDeleteBtn = grpPresets.addButton("🗑 Delete…");

  const ctrls = {
    gradTypeCombo, refCombo, extentCombo, angleEditor, jitterAmountEditor, jitterStepEditor,
    reverseLCheck, reverseSCheck,
    facLEditor, facSEditor, facAEditor, stopCombo,
    randomCheck, randomStrengthEditor, seedEditor, strokeCheck, textModeCombo,
  };

  let isUpdatingUi = false;
  const updateEnabled = () => {
    if (isUpdatingUi) return;
    isUpdatingUi = true;
    try {
      const manual = extentCombo.selectedIndex === 2;
      const jitterOn = manual && jitterAmountEditor.value > 0;
      angleEditor.isEnabled = manual;
      jitterAmountEditor.isEnabled = manual;
      jitterStepEditor.isEnabled = jitterOn;
      randomStrengthEditor.isEnabled = randomCheck.value;
      seedEditor.isEnabled = randomCheck.value || jitterOn;
      strokeCheck.isEnabled = penTargets.length > 0;
      textModeCombo.isEnabled = textTargetCount > 0;
      reverseLCheck.isEnabled = facLEditor.value > 0;
      reverseSCheck.isEnabled = facSEditor.value > 0;
      infoText.setText(infoLine(strokeCheck.value));
    } finally {
      isUpdatingUi = false;
    }
  };
  updateEnabled();
  extentCombo.setOnValueChangedHandler(updateEnabled);
  jitterAmountEditor.setOnValueChangedHandler(updateEnabled);
  randomCheck.setOnValueChangedHandler(updateEnabled);
  strokeCheck.setOnValueChangedHandler(updateEnabled);
  facLEditor.setOnValueChangedHandler(updateEnabled);
  facSEditor.setOnValueChangedHandler(updateEnabled);

  previewBtn.setOnClickHandler(() => {
    try {
      const n = updatePreview(ctrls);
      console.log("Preview updated (" + n + " object(s)" + (lastSkipped.length ? ", " + lastSkipped.length + " skipped" : "") + ").");
    } catch (e) {
      console.log("WARNING: preview update failed - " + e);
    }
  });

  presetSaveBtn.setOnClickHandler(() => {
    const name = app.prompt("Preset name:", "Save preset", "");
    if (!name || !name.trim()) { console.log("Save cancelled - no name entered."); return; }
    const data = readCfg(ctrls);
    data.facL = facLEditor.value;
    data.facS = facSEditor.value;
    data.facA = facAEditor.value;
    data.randomStrength = randomStrengthEditor.value;
    if (savePresetToDisk(name, data)) console.log('Preset "' + name.trim() + '" saved in ' + PRESETS_DIR + '.');
  });

  presetLoadBtn.setOnClickHandler(() => {
    const path = app.chooseFile();
    if (!path) { console.log("Load cancelled."); return; }
    const data = loadPresetFromPath(path);
    if (!data) return;
    if (typeof data.gradType === "number") gradTypeCombo.selectedIndex = data.gradType;
    if (typeof data.refMode === "number") refCombo.selectedIndex = data.refMode;
    if (typeof data.extentMode === "number") extentCombo.selectedIndex = data.extentMode;
    if (typeof data.angleDeg === "number") angleEditor.value = data.angleDeg;
    if (typeof data.jitterAmount === "number") jitterAmountEditor.value = data.jitterAmount;
    if (typeof data.jitterStep === "number") jitterStepEditor.value = data.jitterStep;
    if (typeof data.reversed === "boolean") { reverseLCheck.value = data.reversed; reverseSCheck.value = data.reversed; }
    if (typeof data.reverseL === "boolean") reverseLCheck.value = data.reverseL;
    if (typeof data.reverseS === "boolean") reverseSCheck.value = data.reverseS;
    if (typeof data.facL === "number") facLEditor.value = data.facL;
    if (typeof data.facS === "number") facSEditor.value = data.facS;
    if (typeof data.facA === "number") facAEditor.value = data.facA;
    if (typeof data.stopMode === "number") stopCombo.selectedIndex = data.stopMode;
    if (typeof data.randomEnabled === "boolean") randomCheck.value = data.randomEnabled;
    if (typeof data.randomStrength === "number") randomStrengthEditor.value = data.randomStrength;
    if (typeof data.seed === "number") seedEditor.value = data.seed;
    if (typeof data.includeStroke === "boolean") strokeCheck.value = data.includeStroke;
    if (typeof data.textMode === "number") textModeCombo.selectedIndex = data.textMode;
    updateEnabled();
    try {
      const n = updatePreview(ctrls);
      console.log('Preset loaded from "' + path + '" (' + n + ' object(s) updated).');
    } catch (e) {
      console.log("WARNING: preview after loading preset failed - " + e);
    }
  });

  presetDeleteBtn.setOnClickHandler(() => {
    const path = app.chooseFile();
    if (!path) { console.log("Delete cancelled."); return; }
    if (deletePresetAtPath(path)) console.log('Preset file "' + path + '" deleted.');
  });

  const result = dlg.runModal();

  defGradType = gradTypeCombo.selectedIndex;
  defRefMode = refCombo.selectedIndex;
  defExtentMode = extentCombo.selectedIndex;
  defAngle = angleEditor.value;
  defJitterAmount = jitterAmountEditor.value;
  defJitterStep = jitterStepEditor.value;
  defReverseL = reverseLCheck.value;
  defReverseS = reverseSCheck.value;
  defFacL = facLEditor.value;
  defFacS = facSEditor.value;
  defFacA = facAEditor.value;
  defStopMode = stopCombo.selectedIndex;
  defRandomEnabled = randomCheck.value;
  defRandomStrength = randomStrengthEditor.value;
  defSeed = Math.round(seedEditor.value);
  defIncludeStroke = strokeCheck.value;
  defTextMode = textModeCombo.selectedIndex;

  if (!result || result.value !== DialogResult.Ok.value) {
    if (hasPreview) rollbackToPosition(posBeforePreview);
    doc.executeCommand(DocumentCommand.createSetSelection(initialSelection));
    console.log("Cancelled.");
    return;
  }

  finalCfg = readCfg(ctrls);
  applyResult = true;
  break;
}

// ─── Commit: discard preview, re-apply with final configuration ────────
if (!applyResult) return;

if (hasPreview) rollbackToPosition(posBeforePreview);
let finalCount = 0;
try {
  finalCount = applyGradients(finalCfg);
} catch (e) {
  console.log("ERROR while applying - " + e);
}
doc.executeCommand(DocumentCommand.createSetSelection(initialSelection));

if (finalCount === 0) {
  console.log("No gradient was created (no suitable objects).");
} else {
  console.log("✓ " + finalCount + " fill(s)/stroke(s) converted to a gradient" +
    (lastSkipped.length ? " (" + lastSkipped.length + " skipped)" : "") + ".");
}
