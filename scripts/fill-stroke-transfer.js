// Transfer Fills and Strokes v24
// Transfers fills and/or strokes from a "base" group (fewer objects) to a "target" group
// (more objects), including HSL colour jitter and optional geometry jitter.
// v2-v8: anchor undo, bitmap jitter in JS, subgroups, opacity jitter, seed, presets,
//        rotation increment, blend mode.
// v10-v13: "match colour/lightness/saturation", one runModal(), presets subfolder.
// v14-v16: line style via command, undoToBase() via single undo steps (safe at position 0 too).
// v17: text objects (text->text always, shape->text optional, text->shape never).
// v18: OK recalculates when settings changed.
// v19: a pass is ONE history step (CompoundCommand).
// v20: GUI split into tabs (pages), as in "Transform Objects" v8.
// v21: Affinity 3.3.3 - toColour() for gradient stops.
//
// v24: robust undo (as Replace Objects v13 / Power Duplicate): preview, cancel and recalculation
//      on OK undo exactly the commands executed by the script itself (one pass = one history
//      step) instead of rewinding to a remembered history position. With a full history
//      doc.history.position stops counting - v23 then undid nothing: the preview stayed, the
//      next pass worked on already changed objects, and Cancel did nothing.
//
// v23: stroke width as in Power Duplicate v63 / Form on Path v55 (tab 3, group "Stroke"):
//      Scale stroke / Keep constant / Use object setting (default = previous behaviour).
//      Works with the size jitter of the geometry jitter: the command sets the VISIBLE width,
//      starting from the effective width before the jitter; factor = size jitter factor.
//      Also works for artistic/frame text (stroke lives in the glyph attributes). Only the
//      width is set - a transferred line style (dash, caps etc.) is kept.
//
// v22: FIX gradient/bitmap position for text and anchored fills:
//      - text->text and shape->text copied the source fill transform unchanged
//        -> the gradient sat at the source position (outside the target).
//      - shape->shape with a source fill ANCHORED to the spread was wrongly mapped like a
//        local fill.
//      New: second mapping path via spread space (source spread box -> target spread box).
//      Shape targets get the result converted back into their local system (not anchored,
//      as before); text gets the fill anchored (as in "Convert to Gradient").
//      Normal shape->shape transfer is unchanged.
(function () {
    const { Document } = require('/document');
    const { Selection, TextSelection } = require('/selections');
    const { DocumentCommand, CompoundCommandBuilder } = require('/commands');
    const { Colour, Gradient } = require('/colours');
    const { FillDescriptor, SolidFill, GradientFill, HatchFill, BitmapFill, FillType } = require('/fills');
    const { Transform } = require('/geometry');
    const { RasterFormat } = require('/rasterobject');
    const { Dialog, DialogResult, UnitType } = require('/dialog');
    const { app } = require('/application');
    const { StoryDelta } = require('/storydelta');
    const { LineStyleMask } = require('/linestyle');
    const storyMod = require('/story');

    const TITLE = 'Transfer Fills and Strokes';
    const doc = Document.current;
    if (!doc) { app.alert('No document open.', TITLE); return; }

    // v24: run() returns the number of executed history steps (0 or 1)
    function makeBatch() {
        const builder = CompoundCommandBuilder.create();
        let count = 0;
        return {
            add(cmd) { builder.addCommand(cmd); count++; },
            run() { if (count > 0) { doc.executeCommand(builder.createCommand()); return 1; } return 0; }
        };
    }

    function toColour(c) { return (c instanceof Colour) ? c : new Colour(c); }

    // ---------- Helpers ----------
    let rngFunc = Math.random;
    function mulberry32(seed) {
        let t = seed >>> 0;
        return function () {
            t += 0x6D2B79F5;
            let r = t;
            r = Math.imul(r ^ (r >>> 15), r | 1);
            r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
    }
    function setSeed(seed) {
        rngFunc = (seed === 0 || seed == null) ? Math.random : mulberry32(seed);
    }
    function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
    function wrap01(v) { v = v % 1; if (v < 0) v += 1; return v; }
    function rand(min, max) { return min + rngFunc() * (max - min); }

    function jitterRotation(rotMin, rotMax, increment) {
        if (increment && increment > 0) {
            const nSteps = Math.floor((rotMax - rotMin) / increment) + 1;
            const stepIdx = Math.floor(rand(0, nSteps));
            return rotMin + stepIdx * increment;
        }
        return rand(rotMin, rotMax);
    }
    function localBB(node) { return node.curvesInterface.polyCurve.getExactBoundingBox(); }

    function isTextNode(node) {
        const tag = node[Symbol.toStringTag] || '';
        return tag === 'ArtTextNode' || tag === 'FrameTextNode';
    }
    function getFDFromNode(node, usePen) {
        if (isTextNode(node)) {
            const story = node.storyInterface && node.storyInterface.story;
            if (!story || story.length === 0) return null;
            const a = story.getGlyphAtts(0);
            return (usePen ? a.penFill : a.brushFill) || null;
        }
        if (usePen) return node.hasPenFill ? node.penFillDescriptor : null;
        return node.hasBrushFill ? node.brushFillDescriptor : null;
    }
    function addFDCommand(batch, node, fd, usePen) {
        if (isTextNode(node)) {
            const delta = usePen ? StoryDelta.createPenFill(fd) : StoryDelta.createBrushFill(fd);
            batch.add(DocumentCommand.createFormatText(node.selfSelection, delta));
        } else if (usePen) {
            batch.add(DocumentCommand.createSetPenFill(node.selfSelection, fd));
        } else {
            batch.add(DocumentCommand.createSetBrushFill(node.selfSelection, fd));
        }
    }

    function isTransferAllowed(srcIsText, dstIsText, allowShapeToText) {
        if (!srcIsText && !dstIsText) return true;
        if (srcIsText && dstIsText) return true;
        if (!srcIsText && dstIsText) return allowShapeToText;
        return false;
    }

    function jitterHSL(col, dh, ds, dl, da) {
        const h = toColour(col).hslaf;
        return Colour.createHSLAf({
            h: wrap01(h.h + dh / 360),
            s: clamp01(h.s + ds / 100),
            l: clamp01(h.l + dl / 100),
            alpha: clamp01(h.alpha + (da || 0) / 100)
        });
    }

    function getFirstHue(fill) {
        if (!fill) return null;
        const ft = fill.fillType.value;
        if (ft === FillType.Solid.value) return toColour(fill.colour).hslaf.h;
        if (ft === FillType.Gradient.value) {
            if (fill.gradient.stopCount === 0) return null;
            return toColour(fill.gradient.getStop(0).colour).hslaf.h;
        }
        return null;
    }

    function getAvgSatLum(fill) {
        if (!fill) return null;
        const ft = fill.fillType.value;
        if (ft === FillType.Solid.value) {
            const h = toColour(fill.colour).hslaf;
            return { avgS: h.s, avgL: h.l };
        }
        if (ft === FillType.Gradient.value) {
            const g = fill.gradient;
            if (g.stopCount === 0) return null;
            let sumS = 0, sumL = 0;
            for (let i = 0; i < g.stopCount; i++) {
                const hh = toColour(g.getStop(i).colour).hslaf;
                sumS += hh.s; sumL += hh.l;
            }
            return { avgS: sumS / g.stopCount, avgL: sumL / g.stopCount };
        }
        return null;
    }

    function circularHueDeltaDeg(fromH, toH) {
        let d = toH - fromH;
        d -= Math.round(d);
        return d * 360;
    }

    function computeAlignedDeltas(srcFill, dstFill, p, dh, ds, dl) {
        let dhOut = dh, dsOut = ds, dlOut = dl;
        if (p.alignColor) {
            const srcHue = getFirstHue(srcFill);
            const dstHue = getFirstHue(dstFill);
            if (srcHue !== null && dstHue !== null) dhOut = circularHueDeltaDeg(srcHue, dstHue);
        }
        if (p.alignLum || p.alignSat) {
            const srcAvg = getAvgSatLum(srcFill);
            const dstAvg = getAvgSatLum(dstFill);
            if (srcAvg && dstAvg) {
                if (p.alignLum) dlOut = (dstAvg.avgL - srcAvg.avgL) * 100;
                if (p.alignSat) dsOut = (dstAvg.avgS - srcAvg.avgS) * 100;
            }
        }
        return { dh: dhOut, ds: dsOut, dl: dlOut };
    }

    // ---------- Mapping in LOCAL space (shape -> shape, not anchored) ----------
    function remapTransform(srcTr, srcBB, dstBB, preserveAspect) {
        const ox = (srcTr.origin.x - srcBB.x) / (srcBB.width || 1);
        const oy = (srcTr.origin.y - srcBB.y) / (srcBB.height || 1);
        const v1x = srcTr.xAxis.x / (srcBB.width || 1), v1y = srcTr.xAxis.y / (srcBB.height || 1);
        const v2x = srcTr.yAxis.x / (srcBB.width || 1), v2y = srcTr.yAxis.y / (srcBB.height || 1);
        let dw = dstBB.width, dh = dstBB.height, dx0 = dstBB.x, dy0 = dstBB.y;
        if (preserveAspect) {
            const scale = Math.min(dstBB.width / (srcBB.width || 1), dstBB.height / (srcBB.height || 1));
            dw = srcBB.width * scale; dh = srcBB.height * scale;
            dx0 = dstBB.x + (dstBB.width - dw) / 2;
            dy0 = dstBB.y + (dstBB.height - dh) / 2;
        }
        const nt = Transform.createIdentity();
        const d = nt.data;
        d[2] = dx0 + ox * dw;
        d[5] = dy0 + oy * dh;
        d[0] = v1x * dw; d[3] = v1y * dh;
        d[1] = v2x * dw; d[4] = v2y * dh;
        return nt;
    }

    function remapTransformTile(srcTr, srcBB, dstBB) {
        const srcCx = srcBB.x + srcBB.width / 2, srcCy = srcBB.y + srcBB.height / 2;
        const dstCx = dstBB.x + dstBB.width / 2, dstCy = dstBB.y + dstBB.height / 2;
        const offX = srcTr.origin.x - srcCx, offY = srcTr.origin.y - srcCy;
        const nt = Transform.createIdentity();
        const d = nt.data;
        d[2] = dstCx + offX; d[5] = dstCy + offY;
        d[0] = srcTr.xAxis.x; d[3] = srcTr.xAxis.y;
        d[1] = srcTr.yAxis.x; d[4] = srcTr.yAxis.y;
        return nt;
    }

    // ---------- v22: mapping in SPREAD space (text / anchored source) ----------
    function tfData(node) { const d = node.transform.data; return [d[0], d[1], d[2], d[3], d[4], d[5]]; }
    function composeM(A, B) { // first A, then B
        return [B[0]*A[0]+B[1]*A[3], B[0]*A[1]+B[1]*A[4], B[0]*A[2]+B[1]*A[5]+B[2],
                B[3]*A[0]+B[4]*A[3], B[3]*A[1]+B[4]*A[4], B[3]*A[2]+B[4]*A[5]+B[5]];
    }
    function nodeToSpreadM(node) {
        let m = tfData(node), p = node.parent;
        while (p) { try { m = composeM(m, tfData(p)); } catch (e) { break; } p = p.parent; }
        return m;
    }
    function invertM(m) {
        const det = m[0] * m[4] - m[1] * m[3];
        if (Math.abs(det) < 1e-12) return null;
        return [ m[4]/det, -m[1]/det, (m[1]*m[5]-m[4]*m[2])/det,
                -m[3]/det,  m[0]/det, (m[3]*m[2]-m[0]*m[5])/det ];
    }
    function applyM(m, x, y) { return { x: m[0]*x + m[1]*y + m[2], y: m[3]*x + m[4]*y + m[5] }; }
    function geomFromTr(tr) {
        return { ox: tr.origin.x, oy: tr.origin.y, v1x: tr.xAxis.x, v1y: tr.xAxis.y, v2x: tr.yAxis.x, v2y: tr.yAxis.y };
    }
    function mapGeom(m, g) {
        const o = applyM(m, g.ox, g.oy), p1 = applyM(m, g.ox + g.v1x, g.oy + g.v1y), p2 = applyM(m, g.ox + g.v2x, g.oy + g.v2y);
        return { ox: o.x, oy: o.y, v1x: p1.x - o.x, v1y: p1.y - o.y, v2x: p2.x - o.x, v2y: p2.y - o.y };
    }
    function geomToTransform(g) {
        const t = Transform.createIdentity(); const d = t.data;
        d[0] = g.v1x; d[3] = g.v1y; d[1] = g.v2x; d[4] = g.v2y; d[2] = g.ox; d[5] = g.oy;
        return t;
    }
    function spreadGeomOfFD(fd, node) {
        const g = geomFromTr(fd.transform);
        return fd.isAnchoredToSpread ? g : mapGeom(nodeToSpreadM(node), g);
    }
    function remapGeomBB(g, srcBB, dstBB, preserveAspect, tile) {
        if (tile) {
            const sCx = srcBB.x + srcBB.width / 2, sCy = srcBB.y + srcBB.height / 2;
            const dCx = dstBB.x + dstBB.width / 2, dCy = dstBB.y + dstBB.height / 2;
            return { ox: dCx + (g.ox - sCx), oy: dCy + (g.oy - sCy), v1x: g.v1x, v1y: g.v1y, v2x: g.v2x, v2y: g.v2y };
        }
        const sw = srcBB.width || 1, sh = srcBB.height || 1;
        let dw = dstBB.width, dh = dstBB.height, dx0 = dstBB.x, dy0 = dstBB.y;
        if (preserveAspect) {
            const scale = Math.min(dstBB.width / sw, dstBB.height / sh);
            dw = sw * scale; dh = sh * scale;
            dx0 = dstBB.x + (dstBB.width - dw) / 2;
            dy0 = dstBB.y + (dstBB.height - dh) / 2;
        }
        return {
            ox: dx0 + (g.ox - srcBB.x) / sw * dw, oy: dy0 + (g.oy - srcBB.y) / sh * dh,
            v1x: g.v1x / sw * dw, v1y: g.v1y / sh * dh,
            v2x: g.v2x / sw * dw, v2y: g.v2y / sh * dh
        };
    }
    function buildFDSpread(srcFD, srcNode, dstNode, jitteredFill, bitmapMode, preserveAspect, transferBlend, dstOwnBlend, dstIsText) {
        const blendMode = transferBlend ? srcFD.blendMode : dstOwnBlend;
        if (jitteredFill.fillType.value === FillType.Solid.value) {
            return FillDescriptor.createSolid(jitteredFill.colour, blendMode);
        }
        const tile = jitteredFill.fillType.value === FillType.Bitmap.value && bitmapMode === 1;
        const srcBB = srcNode.getSpreadBaseBox(false), dstBB = dstNode.getSpreadBaseBox(false);
        const g = remapGeomBB(spreadGeomOfFD(srcFD, srcNode), srcBB, dstBB, preserveAspect, tile);
        if (dstIsText) {
            // text: anchored to the spread (as in "Convert to Gradient")
            return FillDescriptor.create(jitteredFill, false, geomToTransform(g), blendMode, true);
        }
        // shape: convert back into the target's local system -> not anchored (as before)
        const inv = invertM(nodeToSpreadM(dstNode));
        if (!inv) return FillDescriptor.create(jitteredFill, false, geomToTransform(g), blendMode, true);
        return FillDescriptor.create(jitteredFill, true, geomToTransform(mapGeom(inv, g)), blendMode, false);
    }

    function rgbToHslJS(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let hh = 0, ss = 0;
        const ll = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            ss = ll > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) hh = ((g - b) / d + (g < b ? 6 : 0)) / 6;
            else if (max === g) hh = ((b - r) / d + 2) / 6;
            else hh = ((r - g) / d + 4) / 6;
        }
        return { h: hh, s: ss, l: ll };
    }
    function hslToRgbJS(h, s, l, maxVal) {
        let r, g, b;
        if (s === 0) {
            r = g = b = l;
        } else {
            const hue2rgb = (p, q, t) => {
                if (t < 0) t += 1;
                if (t > 1) t -= 1;
                if (t < 1 / 6) return p + (q - p) * 6 * t;
                if (t < 1 / 2) return q;
                if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
                return p;
            };
            const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
            const p = 2 * l - q;
            r = hue2rgb(p, q, h + 1 / 3); g = hue2rgb(p, q, h); b = hue2rgb(p, q, h - 1 / 3);
        }
        return { r: Math.round(r * maxVal), g: Math.round(g * maxVal), b: Math.round(b * maxVal) };
    }

    function jitterFillPreserveType(fill, dh, ds, dl, da) {
        const ft = fill.fillType.value;
        if (ft === FillType.Solid.value) {
            return SolidFill.create(jitterHSL(fill.colour, dh, ds, dl, da));
        }
        if (ft === FillType.Gradient.value) {
            const g = fill.gradient;
            const stops = [];
            for (let i = 0; i < g.stopCount; i++) {
                const st = g.getStop(i);
                const col = toColour(st.colour);
                stops.push({ colour: jitterHSL(col, dh, ds, dl, da), position: st.position, midpoint: st.midpoint });
            }
            return GradientFill.create(Gradient.create(stops), fill.gradientFillType);
        }
        if (ft === FillType.Hatch.value) {
            const nh = fill.clone();
            if (fill.penColour) nh.penColour = jitterHSL(fill.penColour, dh, ds, dl, da);
            if (fill.brushColour) nh.brushColour = jitterHSL(fill.brushColour, dh, ds, dl, da);
            return nh;
        }
        if (ft === FillType.Bitmap.value) {
            const needsJitter = !(dh === 0 && ds === 0 && dl === 0 && da === 0);
            if (!needsJitter) return fill;
            const src = fill.bitmap;
            const w = src.width, h = src.height;
            const fmt = src.format;
            const buf = src.createCompatibleBuffer(true);
            let arr, maxVal;
            if (fmt === RasterFormat.RGBA8.value) { arr = new Uint8Array(buf.buffer); maxVal = 255; }
            else if (fmt === RasterFormat.RGBA16.value) { arr = new Uint16Array(buf.buffer); maxVal = 65535; }
            else if (fmt === RasterFormat.RGBAUF.value) { arr = new Float32Array(buf.buffer); maxVal = 1; }
            else return fill;
            const dhFrac = dh / 360, dsFrac = ds / 100, dlFrac = dl / 100, daFrac = da / 100;
            for (let p = 0; p < w * h; p++) {
                const o = p * 4;
                if (arr[o + 3] === 0 && daFrac <= 0) continue;
                const hsl = rgbToHslJS(arr[o], arr[o + 1], arr[o + 2]);
                let nhh = hsl.h + dhFrac; nhh -= Math.floor(nhh);
                const nss = clamp01(hsl.s + dsFrac);
                const nll = clamp01(hsl.l + dlFrac);
                const rgb = hslToRgbJS(nhh, nss, nll, maxVal);
                arr[o] = rgb.r; arr[o + 1] = rgb.g; arr[o + 2] = rgb.b;
                if (daFrac !== 0) arr[o + 3] = Math.round(clamp01(arr[o + 3] / maxVal + daFrac) * maxVal);
            }
            const newBm = src.createCompatibleBitmap(false);
            buf.copyTo(newBm, { x: 0, y: 0, width: w, height: h }, 0, 0);
            return BitmapFill.create(newBm, fill.extendType, fill.upsamplerType, fill.isIgnoreAlpha);
        }
        return fill;
    }

    function buildFD(srcFD, srcBB, dstBB, jitteredFill, bitmapMode, preserveAspect, transferBlend, dstOwnBlend) {
        const blendMode = transferBlend ? srcFD.blendMode : dstOwnBlend;
        if (jitteredFill.fillType.value === FillType.Solid.value) {
            return FillDescriptor.createSolid(jitteredFill.colour, blendMode);
        }
        const useTile = jitteredFill.fillType.value === FillType.Bitmap.value && bitmapMode === 1;
        const nt = useTile
            ? remapTransformTile(srcFD.transform, srcBB, dstBB)
            : remapTransform(srcFD.transform, srcBB, dstBB, preserveAspect);
        return FillDescriptor.create(jitteredFill, true, nt, blendMode, false);
    }

    function jitterOwnFD(fd, dh, ds, dl, da) {
        const jf = jitterFillPreserveType(fd.fill, dh, ds, dl, da);
        if (jf.fillType.value === FillType.Solid.value) {
            return FillDescriptor.createSolid(jf.colour, fd.blendMode);
        }
        return FillDescriptor.create(jf, fd.isScaleWithObject, fd.transform, fd.blendMode, fd.isAnchoredToSpread);
    }

    // v22: choice of mapping path
    function buildTransferFD(srcFD, src, dst, jf, p, dstOwnBlend, srcIsText, dstIsText) {
        if (!srcIsText && !dstIsText && !srcFD.isAnchoredToSpread) {
            return buildFD(srcFD, localBB(src), localBB(dst), jf, p.bitmapMode, p.preserveAspect, p.transferBlend, dstOwnBlend);
        }
        return buildFDSpread(srcFD, src, dst, jf, p.bitmapMode, p.preserveAspect, p.transferBlend, dstOwnBlend, dstIsText);
    }

    function addGeoJitter(batch, node, dxPx, dyPx, dRotDeg, scaleFactor) {
        if (dxPx === 0 && dyPx === 0 && dRotDeg === 0 && Math.abs(scaleFactor - 1) < 1e-9) return 0;
        const m = node.transform.data;
        const sx = Math.sqrt(m[0] * m[0] + m[3] * m[3]);
        const sy = Math.sqrt(m[1] * m[1] + m[4] * m[4]);
        const theta = Math.atan2(m[3], m[0]);
        const rad = dRotDeg * Math.PI / 180;
        const cosN = Math.cos(theta + rad), sinN = Math.sin(theta + rad);
        const m11z = sx * scaleFactor * cosN, m12z = -sy * scaleFactor * sinN;
        const m21z = sx * scaleFactor * sinN, m22z = sy * scaleFactor * cosN;
        const det = m[0] * m[4] - m[1] * m[3];
        if (Math.abs(det) < 1e-12) return 0;
        const inv11 = m[4] / det, inv12 = -m[1] / det, inv21 = -m[3] / det, inv22 = m[0] / det;
        const d11 = m11z * inv11 + m12z * inv21, d12 = m11z * inv12 + m12z * inv22;
        const d21 = m21z * inv11 + m22z * inv21, d22 = m21z * inv12 + m22z * inv22;
        const bb = node.getSpreadBaseBox(false);
        const rcx = bb.x + bb.width / 2, rcy = bb.y + bb.height / 2;
        let tx = rcx - (d11 * rcx + d12 * rcy);
        let ty = rcy - (d21 * rcx + d22 * rcy);
        tx += dxPx; ty += dyPx;
        const tf = Transform.createIdentity();
        const d = tf.data;
        d[0] = d11; d[1] = d12; d[2] = tx; d[3] = d21; d[4] = d22; d[5] = ty;
        batch.add(DocumentCommand.createTransform(node.selfSelection, tf));
        return 1;
    }

    function addLineStyleExceptWeight(batch, srcNode, dstNode) {
        const srcLsi = srcNode.lineStyleInterface;
        const dstLsi = dstNode.lineStyleInterface;
        if (!srcLsi || !dstLsi) return;
        const srcLsd = srcLsi.lineStyleDescriptor;
        const dstWeight = dstLsi.lineStyleDescriptor.lineStyle.weight;
        const newLineStyle = srcLsd.lineStyle.clone();
        newLineStyle.weight = dstWeight;
        const newLsd = srcLsd.cloneWithNewLineStyle(newLineStyle);
        batch.add(DocumentCommand.createSetLineStyleDescriptor(dstNode.selfSelection, newLsd));
    }

    // ---------- v23: stroke width (as Power Duplicate v63 / Form on Path v55) ----------
    // 0 = Scale stroke, 1 = Keep constant, 2 = Use object setting (default = previous behaviour)
    const STROKE_DEF = 2;
    const StoryRangeCls = storyMod.StoryRange || (storyMod.Story && storyMod.Story.Range);
    function nodeScale(node) { try { const m = nodeToSpreadM(node); return Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])); } catch (e) { return 1; } }
    // The command sets the VISIBLE (effective) width (width only, mask Weight);
    // starting point is the effective width before the jitter. Queued AFTER the transform.
    function addStrokeWeight(batch, node, mode, s) {
        if (mode !== 0 && mode !== 1) return 0;
        if (!(s > 0) || Math.abs(s - 1) < 1e-4) return 0;
        if (isTextNode(node)) return addTextStrokeWeight(batch, node, mode, s);
        let li = null; try { li = node.lineStyleInterface; } catch (e) { /* no stroke */ }
        if (!li) return 0;
        try { if (!li.isLineStyleVisible) return 0; } catch (e) { /* ignore */ }
        let lsd = null; try { lsd = li.lineStyleDescriptor; } catch (e) { /* ignore */ }
        if (!lsd) return 0;
        let w0 = 0; try { w0 = lsd.lineStyle.weight; } catch (e) { /* ignore */ }
        if (!(w0 > 0)) return 0;
        let e0 = w0; try { const ew = lsd.effectiveWeight(li.domainTransform, li.scalarDomainTransform); if (ew > 0) e0 = ew; } catch (e) { /* ignore */ }
        const f = ((mode === 0) ? e0 * s : e0) / w0;
        try { batch.add(DocumentCommand.createSetLineStyleDescriptor(Selection.create(doc, [node]), lsd.cloneScaled(f), { lineStyleMask: LineStyleMask.Weight })); return 1; } catch (e) { return 0; }
    }
    // Text: the stroke lives in the glyph attributes (per character range); the formatting command
    // sets the VISIBLE width w0 x f. With "Scale with object" the visible starting width is
    // w0 x the object's scale, otherwise w0.
    function addTextStrokeWeight(batch, node, mode, s) {
        const runs = []; try { for (const r of node.story.glyphAttRuns) runs.push(r); } catch (e) { return 0; }
        const lsO = nodeScale(node);
        let n = 0;
        for (const r of runs) {
            let ga = null, lsd = null; try { ga = r.glyphAtts; lsd = ga.lineStyleDescriptor; } catch (e) { /* ignore */ }
            if (!lsd) continue;
            let w0 = 0; try { w0 = lsd.lineStyle.weight; } catch (e) { /* ignore */ }
            if (!(w0 > 0)) continue;
            try { const pf = ga.penFill.fill; if ((pf[Symbol.toStringTag] || pf.constructor.name) === 'NoFill') continue; } catch (e) { /* ignore */ }
            let sc = false; try { sc = !!lsd.isScale; } catch (e) { /* ignore */ }
            const e0 = sc ? w0 * lsO : w0;
            const f = ((mode === 0) ? e0 * s : e0) / w0;
            if (!(f > 0) || Math.abs(f - 1) < 1e-4) continue;
            try {
                let sel;
                if (runs.length === 1) sel = Selection.create(doc, [node]);
                else { sel = Selection.create(doc, node); sel.addSubSelectionForNode(node, TextSelection.create([new StoryRangeCls(r.begin, r.end)])); }
                batch.add(DocumentCommand.createFormatText(sel, StoryDelta.createGlyphLineStyleDescriptor(lsd.cloneScaled(f)))); n++;
            } catch (e) { console.log('Text stroke: ' + e); }
        }
        return n;
    }

    function buildMapping(nSrc, nDst, mode) {
        const map = [];
        if (mode === 0) {
            let prev = -1;
            for (let i = 0; i < nDst; i++) {
                let idx = Math.floor(rand(0, nSrc));
                if (nSrc > 1) { while (idx === prev) idx = Math.floor(rand(0, nSrc)); }
                map.push(idx); prev = idx;
            }
        } else if (mode === 1) {
            for (let i = 0; i < nDst; i++) map.push(i % nSrc);
        } else if (mode === 2) {
            for (let i = 0; i < nDst; i++) map.push((nSrc - 1) - (i % nSrc));
        } else {
            const period = nSrc === 1 ? 1 : 2 * (nSrc - 1);
            for (let i = 0; i < nDst; i++) { const mm = i % period; map.push(mm < nSrc ? mm : period - mm); }
        }
        return map;
    }

    function collectChildren(node) {
        const out = [];
        function walk(n) {
            if (n.children && n.children.length > 0) {
                for (const ch of n.children) walk(ch);
            } else {
                out.push(n);
            }
        }
        for (const ch of node.children) walk(ch);
        return out;
    }

    function findGroups() {
        if (doc.selection.length !== 2) return null;
        const a = doc.selection.at(0).node, b = doc.selection.at(1).node;
        if (!(a.children && a.children.length > 0) || !(b.children && b.children.length > 0)) return null;
        const ca = collectChildren(a).length;
        const cb = collectChildren(b).length;
        if (ca === 0 || cb === 0 || ca === cb) return null;
        return ca < cb ? { src: a, dst: b } : { src: b, dst: a };
    }

    const groups = findGroups();
    if (!groups) {
        app.alert('Please select exactly two groups with different object counts.\n\nBase = group with fewer objects\nTarget = group with more objects', TITLE);
        return;
    }

    const srcCount = collectChildren(groups.src).length;
    const dstCount = collectChildren(groups.dst).length;

    function resetToGroupSelection() {
        doc.executeCommand(DocumentCommand.createSetSelection(Selection.create(doc, [groups.src, groups.dst])));
    }

    // ---------- Dialog (tabbed GUI) ----------
    const PAGE_TITLES = ['1  Transfer & assignment', '2  Colour jitter', '3  Geometry jitter', '4  Options'];
    const dlg = Dialog.create(TITLE);
    dlg.initialWidth = 1000;
    dlg.setIsResizable(true);
    const cNav = dlg.addColumn(); cNav.widthProportion = 0.8;
    const cA = dlg.addColumn(); cA.widthProportion = 1;
    const cB = dlg.addColumn(); cB.widthProportion = 1;

    const PAGES = PAGE_TITLES.map(() => []);
    function pageGroup(pageIdx, col, title) { const g = col.addGroup(title); PAGES[pageIdx].push(g); return g; }
    let pagedOK = true;
    function showPage(i) {
        if (!pagedOK) return;
        try {
            for (let k = 0; k < PAGES.length; k++) for (const g of PAGES[k]) g.isVisible = (k === i);
        } catch (e) {
            pagedOK = false;
            try { for (const pg of PAGES) for (const g of pg) g.isVisible = true; } catch (e2) { /* ignore */ }
        }
    }

    const gNav = cNav.addGroup('Tabs');
    const rNav = gNav.addRadioGroup('', PAGE_TITLES, 0);
    const gInfo = cNav.addGroup('Info');
    gInfo.addStaticText('', 'Base: ' + srcCount + ' objects\nTarget: ' + dstCount + ' objects');
    const gAction = cNav.addGroup('Action');
    const btnPreview = gAction.addButton('Preview');
    const btnLoad = gAction.addButton('Load preset');
    const btnSave = gAction.addButton('Save preset');

    const gMode = pageGroup(0, cA, 'Transfer');
    const rgMode = gMode.addRadioGroup('', ['Fill', 'Stroke', 'Both', 'Colour jitter only'], 2);
    const gBmp = pageGroup(0, cA, 'Bitmap pattern');
    const rgBmp = gBmp.addRadioGroup('', ['Fit size', 'Original size'], 0);
    const gSeq = pageGroup(0, cB, 'Assignment');
    const rgSeq = gSeq.addRadioGroup('', ['Random', 'Sequential', 'Reverse', 'Ping-pong'], 0);
    const edSeed = gSeq.addUnitValueEditor('Random seed (0=random)', UnitType.Number, UnitType.Number, null, 0, 999999); edSeed.value = 0;
    const cbSameJitter = gSeq.addCheckBox('Same jitter per source object', false);

    const gHue = pageGroup(1, cA, 'Jitter: Hue (°)');
    const edHueMin = gHue.addUnitValueEditor('Min', UnitType.Degree, UnitType.Degree, null, -180, 180); edHueMin.value = 0;
    const edHueMax = gHue.addUnitValueEditor('Max', UnitType.Degree, UnitType.Degree, null, -180, 180); edHueMax.value = 0;
    const gSat = pageGroup(1, cA, 'Jitter: Saturation (%)');
    const edSatMin = gSat.addUnitValueEditor('Min', UnitType.Percentage, UnitType.Percentage, null, -100, 100); edSatMin.value = 0;
    const edSatMax = gSat.addUnitValueEditor('Max', UnitType.Percentage, UnitType.Percentage, null, -100, 100); edSatMax.value = 0;
    const gLum = pageGroup(1, cB, 'Jitter: Lightness (%)');
    const edLumMin = gLum.addUnitValueEditor('Min', UnitType.Percentage, UnitType.Percentage, null, -100, 100); edLumMin.value = 0;
    const edLumMax = gLum.addUnitValueEditor('Max', UnitType.Percentage, UnitType.Percentage, null, -100, 100); edLumMax.value = 0;
    const gOp = pageGroup(1, cB, 'Jitter: Opacity (%)');
    const edOpMin = gOp.addUnitValueEditor('Min', UnitType.Percentage, UnitType.Percentage, null, -100, 100); edOpMin.value = 0;
    const edOpMax = gOp.addUnitValueEditor('Max', UnitType.Percentage, UnitType.Percentage, null, -100, 100); edOpMax.value = 0;

    const gGeoOn = pageGroup(2, cA, 'Geometry jitter');
    const cbGeo = gGeoOn.addCheckBox('Apply geometry jitter', false);
    const gPos = pageGroup(2, cA, 'Position (px)');
    const edPosXMin = gPos.addUnitValueEditor('X Min', UnitType.Pixel, UnitType.Pixel, null); edPosXMin.value = 0;
    const edPosXMax = gPos.addUnitValueEditor('X Max', UnitType.Pixel, UnitType.Pixel, null); edPosXMax.value = 0;
    const edPosYMin = gPos.addUnitValueEditor('Y Min', UnitType.Pixel, UnitType.Pixel, null); edPosYMin.value = 0;
    const edPosYMax = gPos.addUnitValueEditor('Y Max', UnitType.Pixel, UnitType.Pixel, null); edPosYMax.value = 0;
    // v23: stroke width
    const gKontur = pageGroup(2, cA, 'Stroke');
    const cbStroke = gKontur.addComboBox('Stroke width', ['Scale stroke', 'Keep constant', 'Use object setting'], STROKE_DEF);
    try { cbStroke.selectedIndex = STROKE_DEF; } catch (e) { /* ignore */ }
    const gRot = pageGroup(2, cB, 'Rotation (°)');
    const edRotMin = gRot.addUnitValueEditor('Min', UnitType.Degree, UnitType.Degree, null, -360, 360); edRotMin.value = 0;
    const edRotMax = gRot.addUnitValueEditor('Max', UnitType.Degree, UnitType.Degree, null, -360, 360); edRotMax.value = 0;
    const edRotInc = gRot.addUnitValueEditor('Increment (0=continuous)', UnitType.Degree, UnitType.Degree, null, 0, 360); edRotInc.value = 0;
    const gSizePx = pageGroup(2, cB, 'Size jitter (px)');
    const edSizePxMin = gSizePx.addUnitValueEditor('Min', UnitType.Pixel, UnitType.Pixel, null); edSizePxMin.value = 0;
    const edSizePxMax = gSizePx.addUnitValueEditor('Max', UnitType.Pixel, UnitType.Pixel, null); edSizePxMax.value = 0;
    const gSizePct = pageGroup(2, cB, 'Size jitter (%)');
    const edSizePctMin = gSizePct.addUnitValueEditor('Min', UnitType.Percentage, UnitType.Percentage, null, -100, 500); edSizePctMin.value = 0;
    const edSizePctMax = gSizePct.addUnitValueEditor('Max', UnitType.Percentage, UnitType.Percentage, null, -100, 500); edSizePctMax.value = 0;

    const gExtra = pageGroup(3, cA, 'More options');
    const cbBlend = gExtra.addCheckBox('Transfer blend mode', true);
    const cbAspect = gExtra.addCheckBox('Keep aspect ratio', false);
    const gText = pageGroup(3, cA, 'Text');
    const cbShapeToText = gText.addCheckBox('Transfer shape fills to text', false);
    const gAlign = pageGroup(3, cB, 'Matching');
    const cbAlignColor = gAlign.addCheckBox('Match colour (hue to target)', false);
    const cbAlignLum = gAlign.addCheckBox('Match lightness (avg. to target)', false);
    const cbAlignSat = gAlign.addCheckBox('Match saturation (avg. to target)', false);

    rNav.selectedIndex = 0;
    showPage(0);
    try { rNav.setOnValueChangedHandler(() => { showPage(rNav.selectedIndex); }); } catch (e) { /* ignore */ }

    function readStroke() { let i = STROKE_DEF; try { i = cbStroke.selectedIndex; } catch (e) { /* ignore */ } return (i === 0 || i === 1 || i === 2) ? i : STROKE_DEF; }

    function readParams() {
        return {
            mode: rgMode.selectedIndex,
            mapMode: rgSeq.selectedIndex,
            bitmapMode: rgBmp.selectedIndex,
            seed: edSeed.value,
            sameJitterPerSource: cbSameJitter.value,
            hueMin: edHueMin.value, hueMax: edHueMax.value,
            satMin: edSatMin.value, satMax: edSatMax.value,
            lumMin: edLumMin.value, lumMax: edLumMax.value,
            opacityMin: edOpMin.value, opacityMax: edOpMax.value,
            geoJitter: cbGeo.value,
            posXMin: edPosXMin.value, posXMax: edPosXMax.value,
            posYMin: edPosYMin.value, posYMax: edPosYMax.value,
            rotMin: edRotMin.value, rotMax: edRotMax.value, rotIncrement: edRotInc.value,
            sizePxMin: edSizePxMin.value, sizePxMax: edSizePxMax.value,
            sizePctMin: edSizePctMin.value, sizePctMax: edSizePctMax.value,
            transferBlend: cbBlend.value,
            preserveAspect: cbAspect.value,
            alignColor: cbAlignColor.value,
            alignLum: cbAlignLum.value,
            alignSat: cbAlignSat.value,
            allowShapeToText: cbShapeToText.value,
            strokeMode: readStroke()
        };
    }

    function fx(a, b) { return a <= b ? [a, b] : [b, a]; }
    function fixMinMax(p) {
        [p.hueMin, p.hueMax] = fx(p.hueMin, p.hueMax);
        [p.satMin, p.satMax] = fx(p.satMin, p.satMax);
        [p.lumMin, p.lumMax] = fx(p.lumMin, p.lumMax);
        [p.opacityMin, p.opacityMax] = fx(p.opacityMin, p.opacityMax);
        [p.posXMin, p.posXMax] = fx(p.posXMin, p.posXMax);
        [p.posYMin, p.posYMax] = fx(p.posYMin, p.posYMax);
        [p.rotMin, p.rotMax] = fx(p.rotMin, p.rotMax);
        [p.sizePxMin, p.sizePxMax] = fx(p.sizePxMin, p.sizePxMax);
        [p.sizePctMin, p.sizePctMax] = fx(p.sizePctMin, p.sizePctMax);
        return p;
    }

    function writeParamsToDialog(p) {
        if (p.mode != null) rgMode.selectedIndex = p.mode;
        if (p.mapMode != null) rgSeq.selectedIndex = p.mapMode;
        if (p.bitmapMode != null) rgBmp.selectedIndex = p.bitmapMode;
        if (p.seed != null) edSeed.value = p.seed;
        if (p.sameJitterPerSource != null) cbSameJitter.value = p.sameJitterPerSource;
        if (p.hueMin != null) edHueMin.value = p.hueMin;
        if (p.hueMax != null) edHueMax.value = p.hueMax;
        if (p.satMin != null) edSatMin.value = p.satMin;
        if (p.satMax != null) edSatMax.value = p.satMax;
        if (p.lumMin != null) edLumMin.value = p.lumMin;
        if (p.lumMax != null) edLumMax.value = p.lumMax;
        if (p.opacityMin != null) edOpMin.value = p.opacityMin;
        if (p.opacityMax != null) edOpMax.value = p.opacityMax;
        if (p.geoJitter != null) cbGeo.value = p.geoJitter;
        if (p.posXMin != null) edPosXMin.value = p.posXMin;
        if (p.posXMax != null) edPosXMax.value = p.posXMax;
        if (p.posYMin != null) edPosYMin.value = p.posYMin;
        if (p.posYMax != null) edPosYMax.value = p.posYMax;
        if (p.rotMin != null) edRotMin.value = p.rotMin;
        if (p.rotMax != null) edRotMax.value = p.rotMax;
        if (p.rotIncrement != null) edRotInc.value = p.rotIncrement;
        if (p.sizePxMin != null) edSizePxMin.value = p.sizePxMin;
        if (p.sizePxMax != null) edSizePxMax.value = p.sizePxMax;
        if (p.sizePctMin != null) edSizePctMin.value = p.sizePctMin;
        if (p.sizePctMax != null) edSizePctMax.value = p.sizePctMax;
        if (p.transferBlend != null) cbBlend.value = p.transferBlend;
        if (p.preserveAspect != null) cbAspect.value = p.preserveAspect;
        if (p.alignColor != null) cbAlignColor.value = p.alignColor;
        if (p.alignLum != null) cbAlignLum.value = p.alignLum;
        if (p.alignSat != null) cbAlignSat.value = p.alignSat;
        if (p.allowShapeToText != null) cbShapeToText.value = p.allowShapeToText;
        try { cbStroke.selectedIndex = (p.strokeMode != null) ? p.strokeMode : STROKE_DEF; } catch (e) { /* ignore */ }
    }

    function getPresetDir() {
        const { FileSystemApi } = require('/fs');
        const dir = app.userDesktopPath + '/AffinityScriptPresets';
        FileSystemApi.createDirectories(dir);
        return dir;
    }

    function savePreset() {
        const name = app.prompt('Preset name:', TITLE, 'Preset1');
        if (!name || !name.trim()) return;
        try {
            const { File } = require('/fs');
            const path = getPresetDir() + '/' + name.trim() + '.fkt-preset.json';
            const f = File.create(path, 'wb');
            f.writeStringAsUtf8(JSON.stringify(fixMinMax(readParams())));
            f.close();
            app.alert('Preset saved:\n' + path, TITLE);
        } catch (e) {
            app.alert('Preset could not be saved: ' + e.message, TITLE);
        }
    }

    function loadPreset() {
        try {
            const path = app.chooseFile();
            if (!path) return;
            const { File } = require('/fs');
            const txt = File.readAll(path).toString();
            writeParamsToDialog(JSON.parse(txt));
        } catch (e) {
            app.alert('Preset could not be loaded: ' + e.message, TITLE);
        }
    }

    // ---------- Apply (everything in ONE CompoundCommand) ----------
    // v24: returns { skipped, steps } - steps = number of history steps created
    function doApply(p) {
        setSeed(p.seed);
        const batch = makeBatch();
        const srcArr = collectChildren(groups.src);
        const dstArr = collectChildren(groups.dst);
        const map = buildMapping(srcArr.length, dstArr.length, p.mapMode);
        const jitterCache = {};
        let skipped = 0;
        for (let i = 0; i < dstArr.length; i++) {
            try {
                const dst = dstArr[i];
                let dh, ds, dl, da;
                if (p.sameJitterPerSource && p.mode !== 3) {
                    const key = map[i];
                    if (!(key in jitterCache)) {
                        jitterCache[key] = {
                            dh: rand(p.hueMin, p.hueMax), ds: rand(p.satMin, p.satMax),
                            dl: rand(p.lumMin, p.lumMax), da: rand(p.opacityMin, p.opacityMax)
                        };
                    }
                    ({ dh, ds, dl, da } = jitterCache[key]);
                } else {
                    dh = rand(p.hueMin, p.hueMax); ds = rand(p.satMin, p.satMax);
                    dl = rand(p.lumMin, p.lumMax); da = rand(p.opacityMin, p.opacityMax);
                }

                if (p.mode === 3) {
                    const fd = getFDFromNode(dst, false);
                    if (fd) addFDCommand(batch, dst, jitterOwnFD(fd, dh, ds, dl, da), false);
                    const pfd = getFDFromNode(dst, true);
                    if (pfd) addFDCommand(batch, dst, jitterOwnFD(pfd, dh, ds, dl, da), true);
                } else {
                    const src = srcArr[map[i]];
                    const srcIsText = isTextNode(src);
                    const dstIsText = isTextNode(dst);
                    const bothShapes = !srcIsText && !dstIsText;
                    const transferAllowed = isTransferAllowed(srcIsText, dstIsText, p.allowShapeToText);

                    if (transferAllowed) {
                        if (p.mode === 0 || p.mode === 2) {
                            const srcFD = getFDFromNode(src, false);
                            if (srcFD) {
                                const dstFD = getFDFromNode(dst, false);
                                const deltas = computeAlignedDeltas(srcFD.fill, dstFD ? dstFD.fill : null, p, dh, ds, dl);
                                const jf = jitterFillPreserveType(srcFD.fill, deltas.dh, deltas.ds, deltas.dl, da);
                                const dstOwnBlend = dstFD ? dstFD.blendMode : srcFD.blendMode;
                                const nfd = buildTransferFD(srcFD, src, dst, jf, p, dstOwnBlend, srcIsText, dstIsText);   // v22
                                addFDCommand(batch, dst, nfd, false);
                            }
                        }
                        if (p.mode === 1 || p.mode === 2) {
                            const srcPFD = getFDFromNode(src, true);
                            if (srcPFD) {
                                const dstPFD = getFDFromNode(dst, true);
                                const deltas = computeAlignedDeltas(srcPFD.fill, dstPFD ? dstPFD.fill : null, p, dh, ds, dl);
                                const jf = jitterFillPreserveType(srcPFD.fill, deltas.dh, deltas.ds, deltas.dl, da);
                                const dstOwnBlend = dstPFD ? dstPFD.blendMode : srcPFD.blendMode;
                                const npfd = buildTransferFD(srcPFD, src, dst, jf, p, dstOwnBlend, srcIsText, dstIsText);   // v22
                                addFDCommand(batch, dst, npfd, true);
                                if (bothShapes) {
                                    try { addLineStyleExceptWeight(batch, src, dst); } catch (e2) { /* optional */ }
                                }
                            }
                        }

                        if (p.transferBlend && bothShapes) {
                            try { batch.add(DocumentCommand.createSetBlendMode(dst.selfSelection, src.blendMode)); } catch (e3) { /* optional */ }
                        }
                    }
                }

                if (p.geoJitter) {
                    const bb = dst.getSpreadBaseBox(false);
                    const refDim = (bb.width + bb.height) / 2;
                    const dxPx = rand(p.posXMin, p.posXMax);
                    const dyPx = rand(p.posYMin, p.posYMax);
                    const dRot = jitterRotation(p.rotMin, p.rotMax, p.rotIncrement);
                    const dSizePx = rand(p.sizePxMin, p.sizePxMax);
                    const dSizePct = rand(p.sizePctMin, p.sizePctMax);
                    const scaleFactor = (1 + dSizePct / 100) * (1 + (refDim > 0 ? dSizePx / refDim : 0));
                    const moved = addGeoJitter(batch, dst, dxPx, dyPx, dRot, scaleFactor);
                    // v23: stroke width after the transform (same compound)
                    if (moved && (p.strokeMode === 0 || p.strokeMode === 1)) {
                        try { addStrokeWeight(batch, dst, p.strokeMode, Math.abs(scaleFactor)); } catch (e4) { /* stroke stays */ }
                    }
                }
            } catch (e) {
                skipped++;
            }
        }
        // v24: one compound = one history step; if execution fails, a step that was created
        // anyway is undone right away
        const pos0 = doc.history.position;
        let steps = 0;
        try { steps = batch.run(); }
        catch (e) {
            if (doc.history.position > pos0) { try { doc.history.undo(); } catch (e2) { /* ignore */ } }
            throw e;
        }
        return { skipped, steps };
    }

    // ---------- v24: undo via counted own steps ----------
    // Undoes exactly the steps of the last pass - independent of doc.history.position,
    // which stops counting with a full history.
    let previewSteps = 0;
    let hasPreviewed = false;
    let previewKey = null;

    function undoPreview() {
        for (let i = 0; i < previewSteps; i++) { try { doc.history.undo(); } catch (e) { break; } }
        previewSteps = 0; hasPreviewed = false; previewKey = null;
    }

    function updatePreview() {
        undoPreview();
        try {
            const p = fixMinMax(readParams());
            const r = doApply(p);
            previewSteps = r.steps;
            hasPreviewed = true;
            previewKey = JSON.stringify(p);
        } catch (e) {
            app.alert('Error: ' + e.message, TITLE);
        }
    }

    btnLoad.setOnClickHandler(() => { loadPreset(); });
    btnSave.setOnClickHandler(() => { savePreset(); });
    btnPreview.setOnClickHandler(() => { updatePreview(); });

    const result = dlg.runModal();

    if (!result || result.value === DialogResult.Cancel.value) {
        undoPreview();
    } else {
        const p = fixMinMax(readParams());
        if (!(hasPreviewed && previewKey === JSON.stringify(p))) {
            undoPreview();
            try {
                const r = doApply(p);
                if (r.skipped > 0) app.alert(r.skipped + ' object(s) could not be processed and were skipped.', TITLE);
            } catch (e) {
                app.alert('Error: ' + e.message, TITLE);
            }
        }
        try { resetToGroupSelection(); } catch (e) { /* selection optional */ }
    }
})();
