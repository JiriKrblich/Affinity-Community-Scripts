// Randomize Anchor Points v15c (EN)
// v15c: Handles, centre and selection method as drop-down lists; "Reset values" button
//        on the right with the presets (always visible); Selection tab spread over 3 columns.
// v15b: Lower dialog - Min/Max of each value in one group, presets in the right column,
//        seed and "relative" in one group.
// v15: - Handles: Move along / Keep in place (distort) / Rotate along. "Rotate along" rotates
//        both handles of a point by the mean rotation of the connections to the neighbouring
//        points (smooth points stay smooth) and adapts the handle length to the new
//        segment length.
//      - "Displace" tab split into "Linear" (jitter, direction, seed) and "Radial"
//        (radial, normal, centre), each with its own "relative (%)" option.
// v14: - One dialog: "Preview" keeps the dialog open, then live preview on every change;
//        OK = apply (same values and seeds, identical to the preview), Cancel/ESC = discard.
//      - px / % switchable without rebuilding the dialog.
//      - Displacement seed: 0 = re-roll ("Re-roll" button), != 0 = constant.
//      - New "Normal" displacement: perpendicular to the curve per point, positive =
//        outwards (closed curves) or left of the path direction (open curves).
//      - Groups are included (curves, shapes and text in selected groups).
// v13: Second tab "Selection" (All / Random / Every n-th / Sequence).
// v12: Native preview instead of history entries.
// v10: composedSpreadTF() instead of bestTransform() (transformed groups).

(function () {
    const { app } = require('/application');
    const { Document } = require('/document');
    const { PolyCurve, CurveBuilder } = require('/geometry');
    const { DocumentCommand, CompoundCommandBuilder } = require('/commands');
    const { Dialog, DialogResult, UnitType } = require('/dialog');
    const { SubSelectionType, Selection, CurveNodeSubSelection } = require('/selections');
    const { File, FileSystemApi } = require('/fs');

    const TITLE = 'Randomize Anchor Points v15c';

    const doc = Document.current;
    if (!doc) return;

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function newSelSeed() { return 1 + Math.floor(Math.random() * 999999); }
    function newJitterSeed() { return 1 + Math.floor(Math.random() * 999999998); }

    function composedSpreadTF(node) {
        const chain = [];
        let cur = node;
        while (cur) {
            const tag = cur[Symbol.toStringTag] || '';
            if (tag === 'SpreadNode' || tag === 'DocumentNode') break;
            chain.push(cur.transform);
            cur = cur.parent;
        }
        let m = [1,0,0, 0,1,0];
        for (let i = 0; i < chain.length; i++) {
            const d = chain[i].data;
            const a=d[0],b=d[1],tx=d[2],c=d[3],e=d[4],ty=d[5];
            m = [
                m[0]*a + m[1]*c,  m[0]*b + m[1]*e,  m[0]*tx + m[1]*ty + m[2],
                m[3]*a + m[4]*c,  m[3]*b + m[4]*e,  m[3]*tx + m[4]*ty + m[5],
            ];
        }
        const det = m[0]*m[4] - m[1]*m[3];
        const inv = Math.abs(det) < 1e-12
            ? [1,0,0, 0,1,0]
            : [  m[4]/det, -m[1]/det, (m[1]*m[5]-m[4]*m[2])/det,
                -m[3]/det,  m[0]/det, (m[3]*m[2]-m[0]*m[5])/det ];
        return {
            applyToPoint(pt) {
                return { x: m[0]*pt.x + m[1]*pt.y + m[2],
                         y: m[3]*pt.x + m[4]*pt.y + m[5] };
            },
            applyToVector(v) {
                return { x: m[0]*v.x + m[1]*v.y,
                         y: m[3]*v.x + m[4]*v.y };
            },
            inverted: {
                applyToPoint(pt) {
                    return { x: inv[0]*pt.x + inv[1]*pt.y + inv[2],
                             y: inv[3]*pt.x + inv[4]*pt.y + inv[5] };
                }
            }
        };
    }

    function getObjectCenterSpread(node) {
        const bb = node.getSpreadBaseBox(false);
        return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 };
    }

    function getFocalPointSpread(node) {
        try {
            const fp = node.transformInterface.focalPoint;
            if (fp.isValid) {
                const tf = composedSpreadTF(node);
                return tf.applyToPoint(fp.point);
            }
        } catch (e) { }
        return getObjectCenterSpread(node);
    }

    function anchorCountOfCurve(curve) {
        let nSeg = 0;
        try {
            if (!curve || curve.isEmpty || curve.pointCount === 0) return 0;
            nSeg = curve.beziers.toArray().length;
        } catch (e) { return 0; }
        if (nSeg === 0) return 0;
        return curve.isClosed ? nSeg : nSeg + 1;
    }

    function getSelectedAnchorMap(node, item) {
        let cns;
        try {
            cns = item.getSubSelectionOfType(SubSelectionType.CurveNode);
        } catch (e) {
            return null;
        }
        if (!cns || cns.isEmpty) return null;

        const curveIndexMaps = new Map();
        function getCurveMap(curveID) {
            if (curveIndexMaps.has(curveID)) return curveIndexMaps.get(curveID);
            const curve = node.polyCurve.at(curveID);
            const m = new Map();
            const onCurveIds = [];
            for (let i = 0; i < curve.nodeCount; i++) {
                if (curve.getNode(i).type.value === 0) onCurveIds.push(i);
            }
            const isClosed = curve.isClosed;
            for (let idx = 0; idx < onCurveIds.length; idx++) {
                const aIdx = (isClosed && idx === onCurveIds.length - 1 && onCurveIds.length > anchorCountOfCurve(curve)) ? 0 : idx;
                m.set(onCurveIds[idx], aIdx);
            }
            curveIndexMaps.set(curveID, m);
            return m;
        }

        const map = new Map();
        for (let k = 0; k < cns.itemCount; k++) {
            const it = cns.getItem(k);
            const cMap = getCurveMap(it.curveID);
            if (!cMap.has(it.nodeID)) continue;
            const aIdx = cMap.get(it.nodeID);
            if (!map.has(it.curveID)) map.set(it.curveID, new Set());
            map.get(it.curveID).add(aIdx);
        }
        return map;
    }

    function buildCurveList() {
        const list = [];
        for (const l of doc.layers.all) {
            if (l.polyCurve !== undefined) list.push(l);
        }
        return list;
    }
    function nodeInDoc(n) {
        if (!n) return false;
        try { for (const l of doc.layers.all) if (l.isSameNode(n)) return true; } catch (e) { }
        return false;
    }

    if (doc.selection.length === 0) {
        app.alert('Please select at least one object first.', TITLE);
        return;
    }

    function collectFromContainer(container, root) {
        let ch = [];
        try { for (const c of container.children) ch.push(c); } catch (e) { }
        for (const c of ch) {
            if (c.polyCurve !== undefined) targetInfos.push({ node: c, anchors: null, root: root, fromGroup: true });
            else collectFromContainer(c, root);
        }
    }

    // remember the original selection (incl. point sub-selection) for Cancel
    const origSel = [];
    let targetInfos = [];
    const roots = [];
    for (let i = 0; i < doc.selection.length; i++) {
        const item = doc.selection.at(i);
        const node = item.node;
        roots.push(node);
        let subItems = null;
        try {
            const ss = item.getSubSelectionOfType(SubSelectionType.CurveNode);
            if (ss && !ss.isEmpty) subItems = ss.items.map(p => ({ curveID: p.curveID, nodeID: p.nodeID }));
        } catch (e) { }
        origSel.push({ node: node, items: subItems });
        if (node.polyCurve === undefined) {
            // v14: include groups (and other containers) recursively
            collectFromContainer(node, node);
            continue;
        }
        const anchorMap = getSelectedAnchorMap(node, item);
        if (anchorMap === null) {
            targetInfos.push({ node: node, anchors: null, root: node, fromGroup: false });
        } else if (anchorMap.size > 0) {
            targetInfos.push({ node: node, anchors: anchorMap, root: node, fromGroup: false });
        }
    }

    if (targetInfos.length === 0) {
        app.alert('No selectable anchor points found.\nPlease either select objects without a point selection (whole object) or mark individual anchor points with the Node Tool.', TITLE);
        return;
    }

    // v12: conversion counted + sentinel object (instead of history position)
    const CONV = { steps: 0, sentinel: null };
    function undoConversion() {
        if (CONV.steps > 0 && nodeInDoc(CONV.sentinel)) {
            for (let i = 0; i < CONV.steps; i++) { try { doc.history.undo(); } catch (e) { break; } }
        }
        CONV.steps = 0; CONV.sentinel = null;
    }

    const needConversion = targetInfos.filter(t => !(t.node.curvesInterface && t.node.curvesInterface.isMutable));
    if (needConversion.length > 0) {
        const curveListBefore = buildCurveList();
        const infos = needConversion.map(t => {
            let seqIdx = -1;
            for (let i = 0; i < curveListBefore.length; i++) {
                if (curveListBefore[i].isSameNode(t.node)) { seqIdx = i; break; }
            }
            return { target: t, seqIdx: seqIdx };
        });
        for (const info of infos) {
            if (info.seqIdx < 0) continue;
            try {
                doc.executeCommand(DocumentCommand.createConvertToCurves(info.target.node.selfSelection));
                CONV.steps++;
            } catch (e) { continue; }
            const curveListAfter = buildCurveList();
            const fresh = curveListAfter[info.seqIdx];
            if (fresh) {
                info.target.node = fresh;
                if (!CONV.sentinel) CONV.sentinel = fresh;
            }
        }
    }

    targetInfos = targetInfos.filter(t => t.node.curvesInterface && t.node.curvesInterface.isMutable);

    if (targetInfos.length === 0) {
        app.alert('The objects could not be converted to editable curves.', TITLE);
        undoConversion();
        return;
    }

    const objCenters = targetInfos.map(t => getObjectCenterSpread(t.node));
    const focalCenters = targetInfos.map(t => getFocalPointSpread(t.node));
    const diags = targetInfos.map(t => {
        const bb = t.node.getSpreadBaseBox(false);
        return Math.sqrt(bb.width * bb.width + bb.height * bb.height);
    });
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const t of targetInfos) {
        const bb = t.node.getSpreadBaseBox(false);
        minX = Math.min(minX, bb.x); minY = Math.min(minY, bb.y);
        maxX = Math.max(maxX, bb.x + bb.width); maxY = Math.max(maxY, bb.y + bb.height);
    }
    const selectionCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };

    // ---------- v13: pre-selection as one continuous point sequence ----------
    // flat[k] = { ti, ci, a }  (a = anchor index of the curve, as in buildJitteredCurve)
    const poolFlat = [];
    let manualAnchorCount = 0, wholeObjectAnchorCount = 0;
    targetInfos.forEach((t, ti) => {
        const cc = t.node.polyCurve.curveCount;
        for (let ci = 0; ci < cc; ci++) {
            if (t.anchors === null) {
                const n = anchorCountOfCurve(t.node.polyCurve.at(ci));
                for (let a = 0; a < n; a++) poolFlat.push({ ti, ci, a });
                wholeObjectAnchorCount += n;
            } else {
                const s = t.anchors.get(ci);
                if (!s) continue;
                const arr = [...s].sort((x, y) => x - y);
                arr.forEach(a => poolFlat.push({ ti, ci, a }));
                manualAnchorCount += arr.length;
            }
        }
    });
    const totalEligibleAnchors = poolFlat.length;

    // sp: { method:0 All|1 Random|2 n-th|3 Sequence, percent, seed, nth, a1,g1,a2,g2, offset, perCurve, invert }
    function computeSelMask(sp) {
        const N = poolFlat.length;
        const mask = new Array(N).fill(false);
        const groups = [];
        if (sp.perCurve) {
            let cur = null, key = '';
            poolFlat.forEach((f, i) => {
                const k = f.ti + ':' + f.ci;
                if (k !== key) { cur = []; groups.push(cur); key = k; }
                cur.push(i);
            });
        } else {
            groups.push(poolFlat.map((f, i) => i));
        }
        const rnd = mulberry32(sp.seed | 0);
        groups.forEach(g => {
            const L = g.length;
            if (sp.method === 0) {
                for (let k = 0; k < L; k++) mask[g[k]] = true;
            } else if (sp.method === 1) {
                const m = Math.max(0, Math.min(L, Math.round(L * sp.percent / 100)));
                const idx = g.slice();
                for (let i = L - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tt = idx[i]; idx[i] = idx[j]; idx[j] = tt; }
                for (let i = 0; i < m; i++) mask[idx[i]] = true;
            } else if (sp.method === 2) {
                const n = Math.max(1, Math.round(sp.nth));
                for (let k = 0; k < L; k++) {
                    const j = (((k - sp.offset) % n) + n) % n;
                    if (j === 0) mask[g[k]] = true;
                }
            } else {
                const a1 = Math.max(0, Math.round(sp.a1)), g1 = Math.max(0, Math.round(sp.g1));
                const a2 = Math.max(0, Math.round(sp.a2)), g2 = Math.max(0, Math.round(sp.g2));
                const P = a1 + g1 + a2 + g2;
                if (P > 0) {
                    for (let k = 0; k < L; k++) {
                        const j = (((k - sp.offset) % P) + P) % P;
                        if (j < a1 || (j >= a1 + g1 && j < a1 + g1 + a2)) mask[g[k]] = true;
                    }
                }
            }
        });
        if (sp.invert) for (let i = 0; i < N; i++) mask[i] = !mask[i];
        return mask;
    }

    // mask -> per target Map(curveIndex -> Set(anchorIndex))
    function eligibilityFromMask(mask) {
        const maps = targetInfos.map(() => new Map());
        let count = 0;
        poolFlat.forEach((f, i) => {
            if (!mask[i]) return;
            const m = maps[f.ti];
            if (!m.has(f.ci)) m.set(f.ci, new Set());
            m.get(f.ci).add(f.a);
            count++;
        });
        const objs = maps.filter(m => m.size > 0).length;
        return { maps, count, objs };
    }

    function buildJitteredCurve(node, params, center, eligibleMap, rng, handleMode) {
        const tf = composedSpreadTF(node);
        const inv = tf.inverted;
        const newPC = PolyCurve.create();
        const curveCount = node.polyCurve.curveCount;
        for (let ci = 0; ci < curveCount; ci++) {
            const curve = node.polyCurve.at(ci);
            if (anchorCountOfCurve(curve) === 0) continue;
            const bez = curve.beziers.toArray();
            const nSeg = bez.length;
            const isClosed = curve.isClosed;
            const nAnchors = isClosed ? nSeg : nSeg + 1;
            const anchors = [];
            for (let i = 0; i < nSeg; i++) anchors.push(bez[i].start);
            if (!isClosed) anchors.push(bez[nSeg - 1].end);

            const eligibleSet = eligibleMap.get(ci) || new Set();

            // v14: curve orientation (spread coordinates) for the normal direction
            const useNormal = (params.normalMin !== 0 || params.normalMax !== 0);
            let orient = 1;
            if (useNormal && isClosed) {
                let A = 0;
                const sps = anchors.map(p => tf.applyToPoint(p));
                for (let i = 0; i < sps.length; i++) {
                    const p = sps[i], q = sps[(i + 1) % sps.length];
                    A += p.x * q.y - q.x * p.y;
                }
                orient = A >= 0 ? 1 : -1;
            }
            function unitTangentAt(aIdx) {
                const a = anchors[aIdx];
                const norm = (v) => { const l = Math.sqrt(v.x * v.x + v.y * v.y); return l > 1e-9 ? { x: v.x / l, y: v.y / l } : null; };
                let tin = null, tout = null;
                const inSeg = isClosed ? bez[(aIdx - 1 + nSeg) % nSeg] : (aIdx > 0 ? bez[aIdx - 1] : null);
                const outSeg = aIdx < nSeg ? bez[aIdx] : null;
                if (inSeg) {
                    tin = norm(tf.applyToVector({ x: a.x - inSeg.c2.x, y: a.y - inSeg.c2.y }))
                       || norm(tf.applyToVector({ x: a.x - inSeg.start.x, y: a.y - inSeg.start.y }));
                }
                if (outSeg) {
                    tout = norm(tf.applyToVector({ x: outSeg.c1.x - a.x, y: outSeg.c1.y - a.y }))
                        || norm(tf.applyToVector({ x: outSeg.end.x - a.x, y: outSeg.end.y - a.y }));
                }
                if (tin && tout) {
                    const s2 = norm({ x: tin.x + tout.x, y: tin.y + tout.y });
                    return s2 || tout;
                }
                return tout || tin || { x: 1, y: 0 };
            }

            const deltas = anchors.map((a, aIdx) => {
                if (!eligibleSet.has(aIdx)) return { x: 0, y: 0 };

                const sp = tf.applyToPoint(a);
                let dx = 0, dy = 0;

                if (params.jitterXMin !== 0 || params.jitterXMax !== 0 || params.jitterYMin !== 0 || params.jitterYMax !== 0) {
                    dx += params.jitterXMin + rng() * (params.jitterXMax - params.jitterXMin);
                    dy += params.jitterYMin + rng() * (params.jitterYMax - params.jitterYMin);
                }
                if (params.directionMin !== 0 || params.directionMax !== 0) {
                    const angRad = params.angleDeg * Math.PI / 180;
                    const dist = params.directionMin + rng() * (params.directionMax - params.directionMin);
                    dx += Math.cos(angRad) * dist;
                    dy += Math.sin(angRad) * dist;
                }
                if (params.radialMin !== 0 || params.radialMax !== 0) {
                    let vx = sp.x - center.x, vy = sp.y - center.y;
                    let dist2 = Math.sqrt(vx * vx + vy * vy);
                    if (dist2 < 1e-9) {
                        const ang = rng() * Math.PI * 2;
                        vx = Math.cos(ang); vy = Math.sin(ang); dist2 = 1;
                    }
                    const ux = vx / dist2, uy = vy / dist2;
                    const r = params.radialMin + rng() * (params.radialMax - params.radialMin);
                    dx += ux * r;
                    dy += uy * r;
                }

                if (useNormal) {
                    const t = unitTangentAt(aIdx);
                    const n = orient > 0 ? { x: t.y, y: -t.x } : { x: -t.y, y: t.x };
                    const dn = params.normalMin + rng() * (params.normalMax - params.normalMin);
                    dx += n.x * dn;
                    dy += n.y * dn;
                }

                const newSp = { x: sp.x + dx, y: sp.y + dy };
                const nl = inv.applyToPoint(newSp);
                return { x: nl.x - a.x, y: nl.y - a.y };
            });

            const addPt = (p, d) => ({ x: p.x + d.x, y: p.y + d.y });

            // v15: rotate handles - per point a common rotation angle from the connections
            // to the neighbouring points, length in proportion to the segment lengths
            let rotOut = null, rotIn = null;
            if (handleMode === 2) {
                const newA = anchors.map((p, i) => addPt(p, deltas[i]));
                rotOut = new Array(nAnchors).fill(null);
                rotIn = new Array(nAnchors).fill(null);
                const sideInfo = (iFrom, iTo) => {
                    const ox = anchors[iTo].x - anchors[iFrom].x, oy = anchors[iTo].y - anchors[iFrom].y;
                    const nx = newA[iTo].x - newA[iFrom].x, ny = newA[iTo].y - newA[iFrom].y;
                    const lo = Math.sqrt(ox * ox + oy * oy), ln = Math.sqrt(nx * nx + ny * ny);
                    if (lo < 1e-9 || ln < 1e-9) return null;
                    return { ang: Math.atan2(ny, nx) - Math.atan2(oy, ox), ratio: ln / lo };
                };
                const rot = (v, ang, f) => {
                    const c = Math.cos(ang), s2 = Math.sin(ang);
                    return { x: (v.x * c - v.y * s2) * f, y: (v.x * s2 + v.y * c) * f };
                };
                for (let k = 0; k < nAnchors; k++) {
                    const prev = isClosed ? (k - 1 + nAnchors) % nAnchors : (k > 0 ? k - 1 : -1);
                    const next = isClosed ? (k + 1) % nAnchors : (k < nAnchors - 1 ? k + 1 : -1);
                    const si = prev >= 0 ? sideInfo(prev, k) : null;
                    const so = next >= 0 ? sideInfo(k, next) : null;
                    let ang = 0;
                    if (si && so) ang = Math.atan2(Math.sin(si.ang) + Math.sin(so.ang), Math.cos(si.ang) + Math.cos(so.ang));
                    else if (si) ang = si.ang;
                    else if (so) ang = so.ang;
                    const A = anchors[k], N = newA[k];
                    // outgoing handle (c1 of segment k)
                    if (k < nSeg) {
                        const h = bez[k].c1;
                        const v = rot({ x: h.x - A.x, y: h.y - A.y }, ang, so ? so.ratio : 1);
                        rotOut[k] = { x: N.x + v.x, y: N.y + v.y };
                    }
                    // incoming handle (c2 of the segment ending at k)
                    const inSegIdx = isClosed ? (k - 1 + nSeg) % nSeg : k - 1;
                    if (inSegIdx >= 0 && (isClosed || k > 0)) {
                        const h = bez[inSegIdx].c2;
                        const v = rot({ x: h.x - A.x, y: h.y - A.y }, ang, si ? si.ratio : 1);
                        rotIn[k] = { x: N.x + v.x, y: N.y + v.y };
                    }
                }
            }

            const builder = CurveBuilder.create();
            const a0 = addPt(anchors[0], deltas[0]);
            builder.beginXY(a0.x, a0.y);
            for (let k = 0; k < nSeg; k++) {
                const nextIdx = (k + 1) % nAnchors;
                let c1, c2;
                if (handleMode === 1) { c1 = bez[k].c1; c2 = bez[k].c2; }
                else if (handleMode === 2) { c1 = rotOut[k]; c2 = rotIn[nextIdx]; }
                else { c1 = addPt(bez[k].c1, deltas[k]); c2 = addPt(bez[k].c2, deltas[nextIdx]); }
                const end = addPt(bez[k].end, deltas[nextIdx]);
                builder.addBezierXY(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
            }
            if (isClosed) builder.close();
            newPC.addCurve(builder.createCurve());
        }
        return newPC;
    }

    function hasDisplacement(params) {
        return params.jitterXMin !== 0 || params.jitterXMax !== 0 || params.jitterYMin !== 0 || params.jitterYMax !== 0
            || params.directionMin !== 0 || params.directionMax !== 0 || params.radialMin !== 0 || params.radialMax !== 0
            || params.normalMin !== 0 || params.normalMax !== 0;
    }

    // returns ONE compound command (preview or apply), executes nothing.
    function makeJitterCommand(centerModeIdx, params, relLin, relRad, handleMode, seed, eligMaps) {
        const rng = mulberry32(seed);
        const builder = CompoundCommandBuilder.create();
        for (let i = 0; i < targetInfos.length; i++) {
            const t = targetInfos[i];
            if (!eligMaps[i] || eligMaps[i].size === 0) continue;
            let center;
            if (centerModeIdx === 0) center = selectionCenter;
            else if (centerModeIdx === 1) center = objCenters[i];
            else center = focalCenters[i];

            const sL = relLin ? (diags[i] / 100) : 1;
            const sR = relRad ? (diags[i] / 100) : 1;
            const scaledParams = {
                jitterXMin: params.jitterXMin * sL,
                jitterXMax: params.jitterXMax * sL,
                jitterYMin: params.jitterYMin * sL,
                jitterYMax: params.jitterYMax * sL,
                directionMin: params.directionMin * sL,
                directionMax: params.directionMax * sL,
                radialMin: params.radialMin * sR,
                radialMax: params.radialMax * sR,
                normalMin: params.normalMin * sR,
                normalMax: params.normalMax * sR,
                angleDeg: params.angleDeg
            };
            const newPC = buildJitteredCurve(t.node, scaledParams, center, eligMaps[i], rng, handleMode);
            builder.addCommand(DocumentCommand.createSetCurves(t.node.curvesInterface, newPC));
        }
        return builder.createCommand();
    }

    function buildParams(jx, jy, r, d, angle, nrm) {
        nrm = nrm || [0, 0];
        return {
            jitterXMin: Math.min(jx[0], jx[1]),
            jitterXMax: Math.max(jx[0], jx[1]),
            jitterYMin: Math.min(jy[0], jy[1]),
            jitterYMax: Math.max(jy[0], jy[1]),
            radialMin: Math.min(r[0], r[1]),
            radialMax: Math.max(r[0], r[1]),
            directionMin: Math.min(d[0], d[1]),
            directionMax: Math.max(d[0], d[1]),
            normalMin: Math.min(nrm[0], nrm[1]),
            normalMax: Math.max(nrm[0], nrm[1]),
            angleDeg: angle
        };
    }

    // native preview (no history entry; replaces the previous preview)
    function showPreview(centerModeIdx, params, relLin, relRad, handleMode, seed, eligMaps) {
        doc.clearPreviews();
        if (!hasDisplacement(params)) return;
        try {
            doc.executeCommand(makeJitterCommand(centerModeIdx, params, relLin, relRad, handleMode, seed, eligMaps), true);
        } catch (e) {
            doc.clearPreviews();
        }
    }

    // point selection (Node Tool) from anchor indices – on the current curves after applying
    function pointSelectionFromElig(eligMaps) {
        const sel = Selection.createEmpty(doc);
        let any = false;
        targetInfos.forEach((t, ti) => {
            const m = eligMaps[ti];
            if (!m || m.size === 0) return;
            const items = [];
            for (const [ci, set] of m) {
                let curve = null;
                try { curve = t.node.polyCurve.at(ci); } catch (e) { continue; }
                const onIds = [];
                const cnt = curve.nodeCount;
                for (let i = 0; i < cnt; i++) if (curve.getNode(i).type.value === 0) onIds.push(i);
                for (const a of set) if (a < onIds.length) items.push({ curveID: ci, nodeID: onIds[a] });
            }
            if (!items.length) return;
            sel.addNode(t.node);
            sel.addSubSelectionForNode(t.node, CurveNodeSubSelection.create(items));
            any = true;
        });
        return any ? sel : null;
    }

    function originalSelection() {
        const sel = Selection.createEmpty(doc);
        for (const o of origSel) {
            try {
                sel.addNode(o.node);
                if (o.items && o.items.length) sel.addSubSelectionForNode(o.node, CurveNodeSubSelection.create(o.items));
            } catch (e) { }
        }
        return sel;
    }

    function readRadioIndex(rg) {
        const raw = (rg.selectedIndex !== undefined && rg.selectedIndex !== null) ? rg.selectedIndex : rg.value;
        const n = Number(raw);
        return isNaN(n) ? 0 : n;
    }
    function setRadioIndex(rg, idx) {
        try { rg.selectedIndex = idx; } catch (e) { }
        try { rg.value = idx; } catch (e) { }
    }

    const PRESETS_DIR = app.userDesktopPath + '/AffinityScriptPresets';
    const PRESET_PREFIX = 'RandomizeAnchorPoints_';

    function sanitizePresetName(name) {
        return String(name || '').trim().replace(/[^a-zA-Z0-9 _-]/g, '_').slice(0, 80);
    }
    function presetPath(name) {
        return PRESETS_DIR + '/' + PRESET_PREFIX + sanitizePresetName(name) + '.json';
    }
    function savePresetToDisk(name, dataObj) {
        try {
            FileSystemApi.createDirectories(PRESETS_DIR);
            const f = File.create(presetPath(name), 'w');
            f.writeStringAsUtf8(JSON.stringify(dataObj, null, 2));
            f.close();
            return true;
        } catch (e) {
            app.alert('Preset could not be saved:\n' + e.message, TITLE);
            return false;
        }
    }
    function loadPresetFromPath(path) {
        try {
            const buf = File.readAll(path);
            return JSON.parse(buf.toString());
        } catch (e) {
            app.alert('Preset could not be loaded:\n' + e.message, TITLE);
            return null;
        }
    }
    function deletePresetAtPath(path) {
        try {
            FileSystemApi.remove(path);
            return true;
        } catch (e) {
            app.alert('Preset could not be deleted:\n' + e.message, TITLE);
            return false;
        }
    }

    function formatStatusText(el) {
        let txt = 'Pre-selection: ' + totalEligibleAnchors + ' points';
        if (manualAnchorCount > 0) txt += ' (' + manualAnchorCount + ' marked)';
        txt += '\nAffected: ' + el.count + ' in ' + el.objs + ' object(s)';
        return txt;
    }

    // ---------- Dialog (one runModal) ----------
    let hasPreview = false;
    let isUpdating = false;
    let rolledSeed = newJitterSeed();
    let rolledSelSeed = newSelSeed();

    const dlg = Dialog.create(TITLE);
    dlg.initialWidth = 980;
    dlg.setIsResizable(true);

    // ----- Column 0: tab + shared elements -----
    const col0 = dlg.addColumn();
    const gTab = col0.addGroup('Tab');
    const rgTab = gTab.addRadioGroup('', ['Linear', 'Radial', 'Selection']);
    setRadioIndex(rgTab, 0);

    const gHandles = col0.addGroup('Handles');
    const rgHandles = gHandles.addComboBox('', ['Move along', 'Keep in place (distort)', 'Rotate along'], 0);
    setRadioIndex(rgHandles, 0);

    const gStatus = col0.addGroup('Status');
    const stStatus = gStatus.addStaticText('', '');

    const gPreviewGrp = col0.addGroup('Preview (then live)');
    const btnPreview = gPreviewGrp.addButton('Preview');

    const tabGroups = [[], [], []];   // 0 Linear, 1 Radial, 2 Selection
    const distPairs = [];

    // distance value with px and % editor (switchable without rebuilding the dialog), in a given group
    function addDistIn(g, label, tab) {
        const ePx = g.addUnitValueEditor(label + ' (px)', UnitType.Pixel, UnitType.Pixel, null, -100000, 100000);
        ePx.value = 0;
        const ePct = g.addUnitValueEditor(label + ' (%)', UnitType.Percentage, UnitType.Percentage, null, -100000, 100000);
        ePct.value = 0;
        const pair = { ePx, ePct, tab };
        distPairs.push(pair);
        return pair;
    }
    // group with min and max value
    function addMinMax(col, name, tab) {
        const g = col.addGroup(name);
        tabGroups[tab].push(g);
        return { g, min: addDistIn(g, 'Min', tab), max: addDistIn(g, 'Max', tab) };
    }

    const col1 = dlg.addColumn();
    const col2 = dlg.addColumn();
    const col3 = dlg.addColumn();

    // ----- Tab 1: Linear -----
    const mmJX = addMinMax(col1, 'Jitter X', 0);
    const mmJY = addMinMax(col1, 'Jitter Y', 0);
    const dJXMin = mmJX.min, dJXMax = mmJX.max, dJYMin = mmJY.min, dJYMax = mmJY.max;

    const gDir = col2.addGroup('Direction');
    const edAngle = gDir.addUnitValueEditor('Angle', UnitType.Degree, UnitType.Degree, null, -100000, 100000);
    edAngle.value = 0;
    const dDMin = addDistIn(gDir, 'Distance Min', 0);
    const dDMax = addDistIn(gDir, 'Distance Max', 0);
    tabGroups[0].push(gDir);

    const gSeed = col3.addGroup('Random / Values');
    const edSeed = gSeed.addUnitValueEditor('Seed (0 = re-roll)', UnitType.Number, UnitType.Number, null, 0, 999999999);
    edSeed.value = 0; edSeed.precision = 0;
    const btnRoll = gSeed.addButton('Re-roll');
    const cbRelLin = gSeed.addCheckBox('Relative to object size (%)', false);
    cbRelLin.value = false;
    tabGroups[0].push(gSeed);

    // ----- Tab 2: Radial -----
    const mmR = addMinMax(col1, 'Radial', 1);
    const mmN = addMinMax(col2, 'Normal (+ = outwards)', 1);
    const dRMin = mmR.min, dRMax = mmR.max, dNMin = mmN.min, dNMax = mmN.max;

    const gCenter = col3.addGroup('Centre (radial) / Values');
    const rgCenter = gCenter.addComboBox('', ['Selection centre', 'Object centre', 'Focal point'], 0);
    setRadioIndex(rgCenter, 0);
    const cbRelRad = gCenter.addCheckBox('Relative to object size (%)', false);
    cbRelRad.value = false;
    tabGroups[1].push(gCenter);

    // ----- Tab 3: Selection -----
    const gSelMethod = col1.addGroup('Method');
    const rgSelMethod = gSelMethod.addComboBox('', ['All points', 'Random (percent)', 'Every n-th point', 'Sequence'], 0);
    setRadioIndex(rgSelMethod, 0);

    const gSelSeq = col1.addGroup('Sequence');
    const edSelA1 = gSelSeq.addUnitValueEditor('Number selected 1', UnitType.Number, UnitType.Number, null, 0, 9999);
    edSelA1.value = 2; edSelA1.precision = 0;
    const edSelG1 = gSelSeq.addUnitValueEditor('Number gap 1', UnitType.Number, UnitType.Number, null, 0, 9999);
    edSelG1.value = 1; edSelG1.precision = 0;
    const edSelA2 = gSelSeq.addUnitValueEditor('Number selected 2', UnitType.Number, UnitType.Number, null, 0, 9999);
    edSelA2.value = 1; edSelA2.precision = 0;
    const edSelG2 = gSelSeq.addUnitValueEditor('Number gap 2', UnitType.Number, UnitType.Number, null, 0, 9999);
    edSelG2.value = 2; edSelG2.precision = 0;

    const gSelOpt = col3.addGroup('Options');
    const edSelOffset = gSelOpt.addUnitValueEditor('Offset (start point)', UnitType.Number, UnitType.Number, null, 0, 9999);
    edSelOffset.value = 0; edSelOffset.precision = 0;
    const cbSelPerCurve = gSelOpt.addCheckBox('Restart counting per curve', false);
    cbSelPerCurve.value = false;
    const cbSelInvert = gSelOpt.addCheckBox('Invert selection', false);
    cbSelInvert.value = false;

    const gSelRnd = col2.addGroup('Random');
    const edSelPercent = gSelRnd.addUnitValueEditor('Amount (%)', UnitType.Percentage, UnitType.Percentage, null, 0, 100);
    edSelPercent.value = 50;
    const edSelSeed = gSelRnd.addUnitValueEditor('Seed (0 = re-roll)', UnitType.Number, UnitType.Number, null, 0, 999999);
    edSelSeed.value = 0; edSelSeed.precision = 0;
    const btnSelRoll = gSelRnd.addButton('Re-roll');

    const gSelNth = col2.addGroup('Every n-th point');
    const edSelNth = gSelNth.addUnitValueEditor('n', UnitType.Number, UnitType.Number, null, 1, 9999);
    edSelNth.value = 2; edSelNth.precision = 0;

    tabGroups[2].push(gSelMethod, gSelOpt, gSelRnd, gSelNth, gSelSeq);

    // ----- Presets (always visible, right column bottom) -----
    const gPreset = col3.addGroup('Presets / Values');
    const presetSaveBtn = gPreset.addButton('Save...');
    const presetLoadBtn = gPreset.addButton('Load...');
    const presetDeleteBtn = gPreset.addButton('Delete...');
    const btnReset = gPreset.addButton('Reset values');

    // ----- Dialog helpers -----
    function relOf(p) { return p.tab === 0 ? !!cbRelLin.value : !!cbRelRad.value; }
    function distVal(p) { return relOf(p) ? p.ePct.value : p.ePx.value; }

    function applyVisibility() {
        const tab = readRadioIndex(rgTab);
        tabGroups.forEach((list, ti) => list.forEach(g => { try { g.isVisible = (tab === ti); } catch (e) { } }));
        distPairs.forEach(p => {
            const rel = relOf(p);
            try { p.ePx.isVisible = !rel; } catch (e) { }
            try { p.ePct.isVisible = rel; } catch (e) { }
        });
    }

    function updateSelEnabled() {
        const m = readRadioIndex(rgSelMethod);
        [edSelPercent, edSelSeed, btnSelRoll].forEach(c => { try { c.isEnabled = (m === 1); } catch (e) { } });
        try { edSelNth.isEnabled = (m === 2); } catch (e) { }
        [edSelA1, edSelG1, edSelA2, edSelG2].forEach(c => { try { c.isEnabled = (m === 3); } catch (e) { } });
        try { edSelOffset.isEnabled = (m === 2 || m === 3); } catch (e) { }
    }

    function readSelParams() {
        const s = Math.round(edSelSeed.value) | 0;
        return {
            method: readRadioIndex(rgSelMethod),
            percent: edSelPercent.value,
            seedField: s,
            seed: s !== 0 ? s : rolledSelSeed,
            nth: edSelNth.value,
            a1: edSelA1.value, g1: edSelG1.value, a2: edSelA2.value, g2: edSelG2.value,
            offset: Math.round(edSelOffset.value) | 0,
            perCurve: !!cbSelPerCurve.value,
            invert: !!cbSelInvert.value
        };
    }

    function currentElig() {
        return eligibilityFromMask(computeSelMask(readSelParams()));
    }

    function currentParams() {
        return buildParams([distVal(dJXMin), distVal(dJXMax)], [distVal(dJYMin), distVal(dJYMax)],
                           [distVal(dRMin), distVal(dRMax)], [distVal(dDMin), distVal(dDMax)], edAngle.value,
                           [distVal(dNMin), distVal(dNMax)]);
    }

    function effectiveSeed() {
        const s = Math.round(edSeed.value) | 0;
        return s !== 0 ? s : rolledSeed;
    }

    function updateStatus(el) {
        try { stStatus.setText(formatStatusText(el || currentElig())); } catch (e) { }
    }

    function refresh() {
        if (isUpdating) return;
        const el = currentElig();
        updateStatus(el);
        if (!hasPreview) return;
        showPreview(readRadioIndex(rgCenter), currentParams(), !!cbRelLin.value, !!cbRelRad.value,
                    readRadioIndex(rgHandles), effectiveSeed(), el.maps);
    }

    // ----- Handler -----
    rgTab.setOnValueChangedHandler(() => { applyVisibility(); });
    cbRelLin.setOnValueChangedHandler(() => { applyVisibility(); });
    cbRelRad.setOnValueChangedHandler(() => { applyVisibility(); });
    rgSelMethod.setOnValueChangedHandler(() => { updateSelEnabled(); });

    btnPreview.setOnClickHandler(() => {
        hasPreview = true;
        refresh();
    });

    btnRoll.setOnClickHandler(() => {
        rolledSeed = newJitterSeed();
        if ((Math.round(edSeed.value) | 0) !== 0) { isUpdating = true; edSeed.value = 0; isUpdating = false; }
        refresh();
    });

    btnSelRoll.setOnClickHandler(() => {
        rolledSelSeed = newSelSeed();
        if ((Math.round(edSelSeed.value) | 0) !== 0) { isUpdating = true; edSelSeed.value = 0; isUpdating = false; }
        refresh();
    });

    presetSaveBtn.setOnClickHandler(() => {
        const name = app.prompt('Enter preset name:', TITLE + ' - Save preset', '');
        if (!name || !name.trim()) return;
        const sp = readSelParams();
        const hm = readRadioIndex(rgHandles);
        const data = {
            jitterXMin: distVal(dJXMin), jitterXMax: distVal(dJXMax),
            jitterYMin: distVal(dJYMin), jitterYMax: distVal(dJYMax),
            angleDeg: edAngle.value, directionMin: distVal(dDMin), directionMax: distVal(dDMax),
            radialMin: distVal(dRMin), radialMax: distVal(dRMax),
            normalMin: distVal(dNMin), normalMax: distVal(dNMax),
            seed: Math.round(edSeed.value) | 0,
            centerMode: readRadioIndex(rgCenter),
            relative: !!cbRelLin.value, relativeRadial: !!cbRelRad.value,
            handleMode: hm, keepHandles: hm === 1,
            selMethod: sp.method, selPercent: sp.percent, selSeed: sp.seedField,
            selNth: sp.nth, selA1: sp.a1, selG1: sp.g1, selA2: sp.a2, selG2: sp.g2,
            selOffset: sp.offset, selPerCurve: sp.perCurve, selInvert: sp.invert
        };
        if (savePresetToDisk(name, data)) {
            app.alert('Preset "' + name.trim() + '" saved in:\n' + PRESETS_DIR, TITLE);
        }
    });

    presetLoadBtn.setOnClickHandler(() => {
        const path = app.chooseFile();
        if (!path) return;
        const data = loadPresetFromPath(path);
        if (!data) return;
        isUpdating = true;
        try {
            const num = (k, ed) => { if (typeof data[k] === 'number') ed.value = data[k]; };
            const bool = (k, cb) => { if (typeof data[k] === 'boolean') cb.value = data[k]; };
            // relative: up to v14 one option for everything
            bool('relative', cbRelLin);
            if (typeof data.relativeRadial === 'boolean') cbRelRad.value = data.relativeRadial;
            else bool('relative', cbRelRad);
            const dist = (k, p) => { if (typeof data[k] === 'number') (relOf(p) ? p.ePct : p.ePx).value = data[k]; };
            dist('jitterXMin', dJXMin); dist('jitterXMax', dJXMax);
            dist('jitterYMin', dJYMin); dist('jitterYMax', dJYMax);
            dist('directionMin', dDMin); dist('directionMax', dDMax);
            dist('radialMin', dRMin); dist('radialMax', dRMax);
            dist('normalMin', dNMin); dist('normalMax', dNMax);
            num('angleDeg', edAngle);
            num('seed', edSeed);
            if (typeof data.centerMode === 'number') setRadioIndex(rgCenter, data.centerMode);
            if (typeof data.handleMode === 'number') setRadioIndex(rgHandles, data.handleMode);
            else if (typeof data.keepHandles === 'boolean') setRadioIndex(rgHandles, data.keepHandles ? 1 : 0);
            if (typeof data.selMethod === 'number') {
                setRadioIndex(rgSelMethod, data.selMethod);
                num('selPercent', edSelPercent); num('selSeed', edSelSeed); num('selNth', edSelNth);
                num('selA1', edSelA1); num('selG1', edSelG1); num('selA2', edSelA2); num('selG2', edSelG2);
                num('selOffset', edSelOffset);
                bool('selPerCurve', cbSelPerCurve); bool('selInvert', cbSelInvert);
            } else if (typeof data.percent === 'number') {
                // presets up to v12: "Share of affected points (%)"
                if (data.percent < 100) {
                    setRadioIndex(rgSelMethod, 1);
                    edSelPercent.value = data.percent;
                    edSelSeed.value = 0;
                } else {
                    setRadioIndex(rgSelMethod, 0);
                }
            }
        } finally {
            isUpdating = false;
        }
        applyVisibility();
        updateSelEnabled();
        refresh();
    });

    // reset all values to defaults (tab stays)
    btnReset.setOnClickHandler(() => {
        isUpdating = true;
        try {
            distPairs.forEach(p => { p.ePx.value = 0; p.ePct.value = 0; });
            edAngle.value = 0;
            edSeed.value = 0;
            cbRelLin.value = false; cbRelRad.value = false;
            setRadioIndex(rgHandles, 0);
            setRadioIndex(rgCenter, 0);
            setRadioIndex(rgSelMethod, 0);
            edSelPercent.value = 50; edSelSeed.value = 0; edSelNth.value = 2;
            edSelA1.value = 2; edSelG1.value = 1; edSelA2.value = 1; edSelG2.value = 2;
            edSelOffset.value = 0;
            cbSelPerCurve.value = false; cbSelInvert.value = false;
        } finally {
            isUpdating = false;
        }
        rolledSeed = newJitterSeed();
        rolledSelSeed = newSelSeed();
        applyVisibility();
        updateSelEnabled();
        refresh();
    });

    presetDeleteBtn.setOnClickHandler(() => {
        const path = app.chooseFile();
        if (!path) return;
        if (deletePresetAtPath(path)) {
            app.alert('Preset file deleted:\n' + path, TITLE);
        }
    });

    dlg.setOnControlValueChangedHandler(() => { refresh(); });

    applyVisibility();
    updateSelEnabled();
    updateStatus();

    const result = dlg.runModal();
    const ok = !!result && result.value === DialogResult.Ok.value;

    // ----- Result -----
    let applyResult = false;
    let finalElig = null;
    let finalSelAll = true;

    if (ok) {
        const spNow = readSelParams();
        const el = eligibilityFromMask(computeSelMask(spNow));
        const params = currentParams();
        doc.clearPreviews();
        if (hasDisplacement(params) && el.count > 0) {
            // same values and seeds as the preview -> identical result, ONE history entry
            doc.executeCommand(makeJitterCommand(readRadioIndex(rgCenter), params, !!cbRelLin.value, !!cbRelRad.value,
                                                 readRadioIndex(rgHandles), effectiveSeed(), el.maps));
        }
        applyResult = true;
        finalElig = el;
        finalSelAll = (spNow.method === 0 && !spNow.invert && manualAnchorCount === 0);
    } else {
        // discard the preview, undo only our own conversion
        doc.clearPreviews();
        undoConversion();
    }

    try {
        let sel = null;
        if (applyResult) {
            if (!finalSelAll && finalElig && finalElig.count > 0) sel = pointSelectionFromElig(finalElig.maps);
            if (!sel) {
                // whole objects: directly selected curves or the selected group
                const nodes = [];
                for (const t of targetInfos) {
                    const n = t.fromGroup ? t.root : t.node;
                    if (!nodes.some(x => x.isSameNode(n))) nodes.push(n);
                }
                sel = Selection.create(doc, nodes);
            }
        } else {
            sel = originalSelection();
        }
        doc.executeCommand(DocumentCommand.createSetSelection(sel));
    } catch (e) { }
})();
