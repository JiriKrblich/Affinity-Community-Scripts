/*
Sticker Outline for Affinity: draws one solid, round-cornered shape behind the selection that
combines all of the artwork, grown outward from it by a set distance.

Version 1.3.0
Copyright (C) 2026 datatimp
https://github.com/datatimp/affinity-scripts
SPDX-License-Identifier: AGPL-3.0-or-later

Select the artwork (any number of objects or groups) and run the script. A dialog sets the
offset, the color and whether holes are filled, with a live preview; OK groups the artwork with one curve object named "Sticker outline" at
the bottom of the group, in one undo step. The artwork itself is not changed. Only the selection is
outlined; nothing else in the document is looked at or changed.

What counts as artwork: every filled shape, curve and text, and every visible stroke at its full
width (center, inside and outside alignment are all honoured). A stroke with a pressure profile,
tapered or drawn with a pen, counts at the width the pressure gives it at each point. Open lines
with only a stroke count as the stroke. Images and adjustments are skipped.

How it works, in two steps, the way a designer would do it by hand. First the artwork is joined
with Add into one solid shape, once per run: the inside edges, where shapes overlap or sit on one
another, drop out, so only the outside edge is left to offset. (Add leaves strokes out, so each
stroke goes in at its full width.) At offset 0 that solid shape is the result. Then the outline
is everything within the offset distance of the solid shape (the Minkowski sum of the shape and
a circle), with round corners. Affinity doesn't let scripts use its Contour tool, so the script
builds the offset itself. Each Bezier segment is
cut into short pieces; each piece contributes a band out to its offset curve (outside only for a
filled shape, both sides for a stroke; where a tight inside bend would fold the band over itself,
a rectangle along the piece's chord stands in), and circles round the corners, the open ends and
every half radius or so along the way. The solid shape plus all of these, joined with Add
(boolean union), is the outline. If Add can't join the artwork into a solid shape, the offset is
built from all of the artwork instead, as before. With "Fill holes" on, any hole left inside (the counter of an
O, a gap between letters) is dropped, so each piece of the sticker is solid. Pieces of art too
far apart to touch stay separate pieces; raise the offset to join them.

Add only works on objects in the document, so on OK the pieces are added and joined, the
result is read, the history is undone back to where it stood, and the finished outline is added
as one object.

A small offset on large art would make tens of thousands of pieces, which Add can take minutes to
join. So past MAX_PIECES the pieces are made longer and the circles along smooth runs further
apart until the count fits. The offset edges stay exact; corners and ends still get a circle each.

Add freezes Affinity while it runs, so the live preview only joins up to MAX_PREVIEW_JOIN pieces
and shows larger sets unjoined, and on OK no new try at a nearby offset starts after
JOIN_BUDGET_MS.

Written against Affinity's scripting API (beta, Affinity 3.3).
*/

'use strict';

// The script version, shown in its dialog title. Keep it the same as the Version line at the top
// and the script name in Affinity.
const VERSION = "1.3.0";

// STICKER-MATH-BEGIN (plain JavaScript, no Affinity APIs)

// Points are {x, y}; a cubic Bezier segment is an array of four points [start, c1, c2, end].

const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v) => Math.hypot(v.x, v.y);
const EPS = 1e-7;

function splitSegment(s, t) {
    const a = lerp(s[0], s[1], t), b = lerp(s[1], s[2], t), c = lerp(s[2], s[3], t);
    const d = lerp(a, b, t), e = lerp(b, c, t), f = lerp(d, e, t);
    return [[s[0], a, d, f], [f, e, c, s[3]]];
}

// The first non-zero direction among the candidates, or null for a segment that is one point.
function firstDirection(...vs) {
    for (const v of vs)
        if (len(v) > EPS)
            return v;
    return null;
}

// Start and end tangent directions, falling back past handles that sit on their node.
function endTangents(s) {
    const d0 = firstDirection(sub(s[1], s[0]), sub(s[2], s[0]), sub(s[3], s[0]));
    const d2 = firstDirection(sub(s[3], s[2]), sub(s[3], s[1]), sub(s[3], s[0]));
    return [d0, d2];
}

// How far the segment's direction turns, in radians, measured along its control polygon.
function turning(s) {
    const ds = [sub(s[1], s[0]), sub(s[2], s[1]), sub(s[3], s[2])].filter(v => len(v) > EPS);
    let total = 0;
    for (let i = 1; i < ds.length; ++i) {
        const a = ds[i - 1], b = ds[i];
        total += Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
    }
    return total;
}

// The segment cut in halves until each piece turns by at most `maxTurn` radians and is no longer
// than `maxLength` (both keep the offset curve of each piece accurate).
function shortPieces(s, maxTurn, maxLength, depth = 0) {
    const chord = len(sub(s[3], s[0])) + len(sub(s[1], s[0])) + len(sub(s[2], s[3]));
    if (depth >= 8 || (turning(s) <= maxTurn && chord <= maxLength))
        return [s];
    const [l, r] = splitSegment(s, 0.5);
    return shortPieces(l, maxTurn, maxLength, depth + 1).concat(shortPieces(r, maxTurn, maxLength, depth + 1));
}

const normalOf = (d) => { const l = len(d); return { x: d.y / l, y: -d.x / l }; };
const along = (p, n, r) => ({ x: p.x + n.x * r, y: p.y + n.y * r });

// Where the lines p + t·d and q + u·e meet, or null when they are (nearly) parallel.
function meet(p, d, q, e) {
    const den = d.x * e.y - d.y * e.x;
    if (Math.abs(den) < 1e-9 * len(d) * len(e))
        return null;
    const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / den;
    return { x: p.x + d.x * t, y: p.y + d.y * t };
}

// The piece offset by r (signed: which side follows the normal of its direction), by moving each
// leg of its control polygon out by r and meeting the moved legs (Tiller and Hanson). Accurate
// for the short, gently turning pieces shortPieces makes. Null for a piece that is one point.
function offsetPiece(s, r) {
    const [d0, d2] = endTangents(s);
    if (!d0)
        return null;
    const d1 = firstDirection(sub(s[2], s[1]), sub(s[3], s[0]));
    const n0 = normalOf(d0), n1 = normalOf(d1), n2 = normalOf(d2);
    const p0 = along(s[0], n0, r), p3 = along(s[3], n2, r);
    const m1 = along(s[1], n1, r), m2 = along(s[2], n1, r);
    // A handle on its node stays on the moved node.
    const c1 = len(sub(s[1], s[0])) < EPS ? p0 : (meet(p0, d0, m1, d1) ?? along(s[1], n0, r));
    const c2 = len(sub(s[3], s[2])) < EPS ? p3 : (meet(p3, d2, m2, d1) ?? along(s[2], n2, r));
    return [p0, c1, c2, p3];
}

// Even-odd point-in-polygon test; `poly` is an array of points.
function inside(pt, poly) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > pt.y) != (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x)
            hit = !hit;
    }
    return hit;
}

function pointAt(s, t) {
    const u = 1 - t;
    return {
        x: u * u * u * s[0].x + 3 * u * u * t * s[1].x + 3 * u * t * t * s[2].x + t * t * t * s[3].x,
        y: u * u * u * s[0].y + 3 * u * u * t * s[1].y + 3 * u * t * t * s[2].y + t * t * t * s[3].y,
    };
}

// Points along a closed path's segments, `per` per segment.
function flatten(segments, per = 8) {
    const pts = [];
    for (const s of segments)
        for (let i = 0; i < per; ++i)
            pts.push(pointAt(s, i / per));
    return pts;
}

// True when the offset of a piece runs the same way as the piece. On the inside of a bend
// tighter than the offset, the offset curve folds back on itself, and a band built from it would
// cross itself (which makes Add fail for the whole selection). On a bend only a little looser
// than the offset, the middle leg of the offset's control polygon can turn back while both end
// legs still run the right way; that band has a tiny loop and breaks Add too (the inside bend
// of a u did, at most offsets near 31 px), so all three legs are checked.
function offsetHolds(s, e) {
    const dot = (a, b) => a.x * b.x + a.y * b.y;
    if (dot(sub(e[3], e[0]), sub(s[3], s[0])) <= 0)
        return false;
    if (len(sub(s[1], s[0])) > EPS && dot(sub(e[1], e[0]), sub(s[1], s[0])) < 0)
        return false;
    if (len(sub(s[2], s[1])) > EPS && dot(sub(e[2], e[1]), sub(s[2], s[1])) < 0)
        return false;
    if (len(sub(s[3], s[2])) > EPS && dot(sub(e[3], e[2]), sub(s[3], s[2])) < 0)
        return false;
    return true;
}

// For each path of a filled shape (each given as its segments), +1 or -1: the sign of the offset
// that moves its edge away from the fill. A path enclosed by an odd number of the others is a
// hole, whose outside is its own inside.
function outwardSigns(paths) {
    const polys = paths.map(p => flatten(p, 32));
    return paths.map((segments, i) => {
        if (polys[i].length < 3)
            return 0;
        const hole = polys.filter((other, j) => j != i && other.length > 2 && inside(polys[i][0], other)).length % 2 == 1;
        // A point just beside the middle of the first segment that has a direction.
        for (const s of segments) {
            const [d0] = endTangents(s);
            if (!d0)
                continue;
            const mid = pointAt(s, 0.5);
            const [a, b] = splitSegment(s, 0.5);
            const d = firstDirection(sub(b[1], a[3]), sub(b[3], a[0]));
            const step = Math.max(1e-3, 1e-3 * len(sub(s[3], s[0])) + 1e-3);
            const probe = along(mid, normalOf(d), step);
            const towardOwnInside = inside(probe, polys[i]);
            return towardOwnInside == hole ? 1 : -1;
        }
        return 0;
    });
}

// The indexes of the paths that no other path encloses (each path given as its segments): the
// outside edges of a shape, without its holes or the islands inside them.
function outermost(paths) {
    const polys = paths.map(p => flatten(p, 16));
    return paths.map((_, i) => i).filter(i =>
        polys[i].length > 0 && !polys.some((other, j) => j != i && other.length > 2 && inside(polys[i][0], other)));
}

// For each path of a filled shape (each given as its segments), whether it is a hole: a path
// enclosed by an odd number of the others.
function holeFlags(paths) {
    const polys = paths.map(p => flatten(p, 16));
    return polys.map((poly, i) => poly.length > 2 &&
        polys.filter((other, j) => j != i && other.length > 2 && inside(poly[0], other)).length % 2 == 1);
}

// How far `pt` is from the nearest edge of the polygon `poly`.
function edgeDistance(pt, poly) {
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[j], ab = sub(poly[i], a), ap = sub(pt, a);
        const l2 = ab.x * ab.x + ab.y * ab.y;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (ap.x * ab.x + ap.y * ab.y) / l2)) : 0;
        best = Math.min(best, len(sub(ap, { x: ab.x * t, y: ab.y * t })));
    }
    return best;
}

// True when every point inside the closed polygon `poly` lies within `r` of its edge, so growing
// the edge inward by r fills it completely. Checked on a grid, with a margin of one grid step so
// a point between the grid points can't be missed.
function closesUp(poly, r) {
    if (poly.length < 3)
        return true;
    const xs = poly.map(p => p.x), ys = poly.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const step = Math.max(r / 4, Math.hypot(x1 - x0, y1 - y0) / 200);
    for (let x = x0; x <= x1; x += step)
        for (let y = y0; y <= y1; y += step) {
            const pt = { x, y };
            if (inside(pt, poly) && edgeDistance(pt, poly) > r - step)
                return false;
        }
    return true;
}

// A stroke's pressure profile as a function from how far along the path it is (0 to 1) to the
// share of the line weight drawn there, read from the profile's Bezier segments (x along the
// path, y the share). Null when the profile is flat at full weight, as on a plain stroke.
function pressureFunction(segments) {
    if (!segments.length || segments.every(s => s.every(p => Math.abs(p.y - 1) < 1e-6)))
        return null;
    return (x) => {
        const seg = segments.find(s => x <= s[3].x) ?? segments[segments.length - 1];
        // The profile runs left to right, so x rises with t: find x's t by halving.
        let lo = 0, hi = 1;
        for (let i = 0; i < 30; ++i) {
            const mid = (lo + hi) / 2;
            if (pointAt(seg, mid).x < x)
                lo = mid;
            else
                hi = mid;
        }
        return Math.max(0, pointAt(seg, (lo + hi) / 2).y);
    };
}

// STICKER-MATH-END

const NAME = "Sticker outline";

// Every filled outline and stroked path of the node in spread coordinates, as
// {poly, filled, strokeReach}: strokeReach is how far the stroke reaches past the path (0 for
// none). Containers (groups) contribute their children.
function collectArt(node, out) {
    if (node.isVisible === false)
        return out;
    const ci = node.curvesInterface;
    if (ci) {
        const ppc = ci.polyPolyCurves;
        const toSpread = node.baseToSpreadTransform;
        // A fill or stroke can be set but have no color (fill type None), and then it doesn't
        // show. Text keeps its fill on its glyphs, so the text node itself reports none.
        const shows = (descriptor) => String(descriptor?.fill?.fillType ?? "None") != "None";
        const filled = node.isTextNode === true || (node.hasBrushFill === true && shows(node.brushFillDescriptor));
        let strokeReach = 0;
        if (node.hasPenFill && shows(node.penFillDescriptor) && node.lineWeight > 0) {
            // StrokeAlignment: center reaches half the weight out, outside the whole weight,
            // inside none.
            const align = String(node.strokeAlignment);
            strokeReach = /outside/i.test(align) ? node.lineWeight : /inside/i.test(align) ? 0 : node.lineWeight / 2;
        }
        // A pressure profile (a tapered stroke, or a brush stroke drawn with a pen) makes the
        // stroke narrower than its line weight along some of its length.
        let pressure = null;
        if (strokeReach > 0) {
            const profile = node.lineStyleDescriptor?.pressure;
            if (profile && !profile.isEmpty)
                pressure = pressureFunction(segmentsOf(profile));
        }
        for (let i = 0; i < ppc.polyCurveCount; ++i) {
            const poly = ppc.getTransformedPolyCurve(i);
            poly.transform(toSpread);
            if (poly.curveCount > 0 && (filled || strokeReach > 0))
                out.push({ poly, filled, strokeReach, pressure });
        }
        return out;
    }
    if (node.children)
        for (const child of node.children)
            collectArt(child, out);
    return out;
}

function segmentsOf(curve) {
    return curve.beziers.toArray().map(b => [b.start, b.c1, b.c2, b.end]);
}

// The pieces whose union is the sticker: the filled art itself and, for every short piece of
// every path, a band out to the offset curve plus circles at corners and ends, all reaching
// `offset` (plus the stroke's reach) from the path. A filled shape's edges get a band on their
// outside only (the inside is filled already); a stroke gets one each side. Where a band would
// fold over itself, a rectangle along the piece's chord stands in for it.
// A hole the offset fills completely anyway is left out of its shape, which goes in solid: that
// replaces many bands and circles crowding into the hole, which can make Add fail (the counter of
// an O did). With `fillHoles` (used only for the preview of pieces Add couldn't join), every
// hole is left out that way.
// `grain` is the least length of a piece (and twice the least gap between circles along a
// smooth run), raised above the offset by cappedPieces when the offset alone makes too many.
function stickerPieces(art, offset, fillHoles, grain = 0) {
    const { Curve, CurveBuilder, PolyCurve, Rectangle } = require('/geometry.js');
    const out = [];
    const single = (curve) => { const p = PolyCurve.create(); p.addCurve(curve); return p; };
    // Two identical (or all but identical) circles make Add fail for the whole selection, so a
    // circle is skipped when one of the same size is already within a hundredth of its radius.
    const placed = new Map();
    const circle = (c, r) => {
        const cell = r / 100;
        const key = (x, y) => `${r}:${x}:${y}`;
        const cx = Math.round(c.x / cell), cy = Math.round(c.y / cell);
        for (let dx = -1; dx <= 1; ++dx)
            for (let dy = -1; dy <= 1; ++dy)
                if (placed.has(key(cx + dx, cy + dy)))
                    return null;
        placed.set(key(cx, cy), true);
        return single(Curve.createEllipse(new Rectangle(c.x - r, c.y - r, 2 * r, 2 * r)));
    };
    const push = (p) => { if (p) out.push(p); };
    const band = (s, e) => single(CurveBuilder.create().beginXY(s[0].x, s[0].y)
        .addBezierXY(s[1].x, s[1].y, s[2].x, s[2].y, s[3].x, s[3].y)
        .lineToXY(e[3].x, e[3].y)
        .addBezierXY(e[2].x, e[2].y, e[1].x, e[1].y, e[0].x, e[0].y)
        .close().createCurve());
    // Everything within `side` of the piece's chord, on one side of it: the stand-in for a band
    // that would fold over itself. A piece is short and turns little, so its chord is close to it.
    const slab = (s, side) => {
        const chord = sub(s[3], s[0]);
        if (len(chord) < EPS)
            return null;
        const n = normalOf(chord);
        const a = along(s[3], n, side), b = along(s[0], n, side);
        return single(CurveBuilder.create().beginXY(s[0].x, s[0].y).lineToXY(s[3].x, s[3].y)
            .lineToXY(a.x, a.y).lineToXY(b.x, b.y).close().createCurve());
    };
    const angleBetween = (a, b) => Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
    // A stroke with a pressure profile: everything within the offset plus the stroke's reach at
    // that point along the path. Each short piece gets a four-sided band on each side of its
    // chord, as wide at each end as the pressure there makes it and square to the path at each
    // end, and a circle at each joint.
    const tapered = (segments, closed, strokeReach, pressure) => {
        const maxR = offset + strokeReach;
        const pieces = [];
        for (const seg of segments)
            for (const s of shortPieces(seg, Math.PI / 24, Math.max(maxR / 2, grain / 2, 1)))
                if (len(sub(s[3], s[0])) > EPS)
                    pieces.push(s);
        const total = pieces.reduce((t, s) => t + len(sub(s[3], s[0])), 0);
        if (total < EPS)
            return;
        const reachAt = (d) => offset + strokeReach * pressure(Math.min(1, d / total));
        let done = 0, lastCircle = null, lastR = 0;
        for (const s of pieces) {
            const l = len(sub(s[3], s[0]));
            const r0 = reachAt(done), r1 = reachAt(done + l);
            if (r0 > 0 && (!lastCircle || len(sub(s[0], lastCircle)) >= Math.max(Math.min(r0, lastR), grain) / 2)) {
                push(circle(s[0], r0));
                lastCircle = s[0];
                lastR = r0;
            }
            // Each end of the band is square to the path there, not to the chord, so neighbouring
            // bands share the very same edge. Edges at a sliver of an angle make Add fail.
            const [d0, d2] = endTangents(s);
            const n0 = normalOf(d0), n2 = normalOf(d2);
            for (const k of [1, -1]) {
                const a = along(s[3], n2, k * r1), b = along(s[0], n0, k * r0);
                push(single(CurveBuilder.create().beginXY(s[0].x, s[0].y).lineToXY(s[3].x, s[3].y)
                    .lineToXY(a.x, a.y).lineToXY(b.x, b.y).close().createCurve()));
            }
            done += l;
        }
        const endR = reachAt(total);
        if (!closed && endR > 0)
            push(circle(pieces[pieces.length - 1][3], endR));
    };
    for (const { poly, filled, strokeReach, pressure } of art) {
        const curves = poly.curves.toArray ? poly.curves.toArray() : [...poly.curves];
        const paths = curves.map(segmentsOf);
        const fillSigns = filled ? outwardSigns(paths) : null;
        // Each path reaches the offset past its edge, plus however far its stroke reaches.
        const r = offset + strokeReach;
        // The holes to fill solid, and anything inside them: those paths are left out of the
        // shape altogether, so the shape goes in already solid (a solid O). Adding a filled
        // copy of the hole on top instead lays one curve exactly on another, which breaks Add.
        let dropped = curves.map(() => false);
        if (filled && !pressure) {
            const holes = holeFlags(paths);
            const polys = paths.map(p => flatten(p, 16));
            const solid = curves.map((curve, ci) =>
                curve.isClosed && holes[ci] && (fillHoles || closesUp(polys[ci], r)));
            dropped = curves.map((_, ci) => solid[ci] ||
                solid.some((s, hi) => s && hi != ci && polys[ci].length > 0 && inside(polys[ci][0], polys[hi])));
        }
        if (filled) {
            if (dropped.some(d => d)) {
                const kept = PolyCurve.create();
                curves.forEach((curve, ci) => { if (!dropped[ci]) kept.addCurve(curve); });
                out.push(kept);
            }
            else
                out.push(poly);
        }
        curves.forEach((curve, ci) => {
            if (pressure) {
                tapered(paths[ci], curve.isClosed, strokeReach, pressure);
                return;
            }
            if (dropped[ci])
                return;
            const closedFill = filled && curve.isClosed && fillSigns[ci] != 0;
            if (r <= 0)
                return;
            const sides = closedFill ? [fillSigns[ci] * r] : [r, -r];
            // A circle rounds each corner. Along smooth runs the bands meet edge to edge and need
            // none, but one every half radius or so is kept as cover. Circles much closer than
            // that overlap at such shallow angles that Add can fail on them (the tight center of
            // a spiral did).
            let last = null, lastDir = null, lastCircle = null;
            const step = Math.max(r, grain, 1);
            for (const seg of paths[ci]) {
                for (const s of shortPieces(seg, Math.PI / 12, step)) {
                    if (len(sub(s[3], s[0])) < EPS && len(sub(s[1], s[0])) < EPS && len(sub(s[2], s[0])) < EPS)
                        continue;
                    const [d0, d2] = endTangents(s);
                    const corner = !lastDir || angleBetween(lastDir, d0) > Math.PI / 180;
                    if (corner || !lastCircle || len(sub(s[0], lastCircle)) >= Math.max(r, grain) / 2) {
                        push(circle(s[0], r));
                        lastCircle = s[0];
                    }
                    last = s[3];
                    lastDir = d2;
                    for (const side of sides) {
                        const e = offsetPiece(s, side);
                        push(e && offsetHolds(s, e) ? band(s, e) : slab(s, side));
                    }
                }
            }
            // A closed path's last node is its first; an open one needs its end capped too.
            if (last && !curve.isClosed)
                push(circle(last, r));
        });
    }
    return out;
}

// The most pieces Add is given in one go. Add's time grows faster than the count: about 7,000
// pieces joined in 5 s and 15,000 in 18 s.
const MAX_PIECES = 5000;

// The most pieces the live preview joins with Add. Add freezes Affinity while it runs, and the
// preview runs on every change in the dialog, so past this the preview shows the pieces unjoined
// instead: in one color they look the same, apart from faint seams and gaps Fill holes would
// close. OK still joins them all. About 1,200 pieces join in 1.5 s.
const MAX_PREVIEW_JOIN = 1500;

// On OK, a failed join is tried again at nearby offsets, but no new try starts once this long
// has passed, so a join that keeps failing can't freeze Affinity for minutes.
const JOIN_BUDGET_MS = 15000;

// stickerPieces, with the pieces made longer (and the circles further apart) when the offset
// alone makes more than MAX_PIECES. Bends still split the pieces however long they may be, so a
// pass can fall short of the target and the next one lengthens them again.
function cappedPieces(art, offset, fillHoles) {
    let grain = 0;
    let pieces = stickerPieces(art, offset, fillHoles, grain);
    for (let pass = 0; pass < 4 && pieces.length > MAX_PIECES; ++pass) {
        grain = Math.max(grain, offset, 1) * pieces.length / MAX_PIECES;
        pieces = stickerPieces(art, offset, fillHoles, grain);
    }
    return pieces;
}

// The artwork joined into one solid shape, holes and all, as one PolyCurve in spread
// coordinates, or null if Add could not join it: the filled shapes as they are, and every
// stroke at its full width (Add itself would leave strokes out). Made once per run: it doesn't
// depend on the offset, so the preview offsets this one shape instead of all of the artwork,
// whose inside edges (where shapes overlap, or one sits on another) would only add pieces.
function solidShape(doc, art, target, color) {
    return joinPieces(doc, cappedPieces(art, 0, false), target, color);
}

// What gets offset: the solid shape when there is one, else all of the artwork.
function outlineSource(art, solid) {
    return solid ? [{ poly: solid, filled: true, strokeReach: 0, pressure: null }] : art;
}

// The sticker's outline as one PolyCurve in spread coordinates, or null if Add could not join
// the pieces. At offset 0 it is the solid shape itself. Add can fail on one exact offset and
// work a hair either side of it, so on OK a failed join is tried again at offsets a few
// hundredths of a pixel away, far too little to see, until JOIN_BUDGET_MS has passed. With
// `preview`, there is one try, and none past MAX_PREVIEW_JOIN pieces, so the dialog never stalls.
function stickerOutline(doc, art, solid, target, offset, color, fillHoles, preview = false) {
    if (solid && offset <= 0)
        return finished(solid, fillHoles);
    const source = outlineSource(art, solid);
    const start = Date.now();
    for (const nudge of preview ? [0] : [0, 0.01, -0.01, 0.03, -0.03, 0.07]) {
        if (nudge != 0 && Date.now() - start > JOIN_BUDGET_MS)
            break;
        // The same pieces with Fill holes on or off: the holes are filled afterwards, by keeping
        // only the outer edges of the joined result.
        const pieces = cappedPieces(source, Math.max(0.01, offset + nudge), false);
        if (preview && pieces.length > MAX_PREVIEW_JOIN)
            return null;
        const joined = joinPieces(doc, pieces, target, color);
        if (joined)
            return finished(joined, fillHoles);
    }
    return null;
}

// `poly` without specks, and with `fillHoles`, without its holes either.
function finished(poly, fillHoles) {
    const { PolyCurve } = require('/geometry.js');
    const curves = poly.curves.toArray ? poly.curves.toArray() : [...poly.curves];
    const keep = fillHoles ? outermost(curves.map(segmentsOf)) : curves.map((_, i) => i);
    const out = PolyCurve.create();
    for (const i of keep.filter(i => !isSpeck(curves[i])))
        out.addCurve(curves[i]);
    return out.curveCount > 0 ? out : null;
}

// `pieces` joined with Add, as one PolyCurve in spread coordinates, or null if Add could not
// join them. Add only works on objects in the document, so the pieces are added and joined for
// real, the result is read, and both steps are undone: the document ends as it started.
// The pieces are never selected, so the Node tool never draws their nodes. They go in behind
// `target` unselected, then Add joins them by an explicit list of those nodes, and the same
// command selects the artwork again so the joined curve isn't selected either. Then the history
// is undone back to where it stood, however many steps that took: the document ends as it
// started, and no piece is left behind.
function joinPieces(doc, pieces, target, color) {
    const { PolyCurve } = require('/geometry.js');
    const { CompoundCommandBuilder, DocumentCommand } = require('/commands.js');
    const { Selection } = require('/selections.js');
    if (pieces.length == 0)
        return null;
    const selected = doc.selection.nodes.toArray();
    const parent = parentOf(doc.spreads.current ?? doc.spreads.first, target);
    if (!parent)
        return null;
    const count = [...parent.children].length;
    // Behind the target means just before it in its container's child list.
    const behind = () => {
        const kids = [...parent.children];
        const at = kids.findIndex(n => n.isSameNode(target));
        return { kids, at };
    };
    const history = doc.history;
    const start = history.position;
    let outline = null;
    try {
        doc.executeCommand(addPiecesCommand(pieces, target, color), false);
        const added = behind();
        if (added.kids.length == count + pieces.length && added.at >= pieces.length) {
            const nodes = added.kids.slice(added.at - pieces.length, added.at);
            const compound = CompoundCommandBuilder.create();
            compound.addCommand(DocumentCommand.createBoolOpUnion(Selection.create(doc, nodes)));
            compound.addCommand(DocumentCommand.createSetSelection(Selection.create(doc, selected)));
            doc.executeCommand(compound.createCommand(), false);
            // Joined, the pieces are one node, just behind the target.
            const joined = behind();
            const node = joined.kids.length == count + 1 && joined.at >= 1 ? joined.kids[joined.at - 1] : null;
            if (node && node.polyCurve) {
                outline = PolyCurve.create();
                for (const curve of node.polyCurve.curves)
                    outline.addCurve(curve);
                outline.transform(node.baseToSpreadTransform);
            }
        }
    }
    finally {
        // Back to where the history stood, never past it. Stops if an undo doesn't move it.
        while (history.position > start) {
            const at = history.position;
            history.undo();
            if (history.position >= at)
                break;
        }
    }
    return outline;
}

// True for a curve less than a pixel across both ways: a speck left where pieces met not quite
// edge to edge. Nobody would see it, but it would still be a stray curve in the outline.
function isSpeck(curve) {
    const pts = segmentsOf(curve).flat();
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    return Math.max(...xs) - Math.min(...xs) < 1 && Math.max(...ys) - Math.min(...ys) < 1;
}

// The command that adds `polys` behind `target` as curve objects in one color, without
// selecting them.
function addPiecesCommand(polys, target, color) {
    const { BlendMode } = require('affinity:common');
    const { AddChildNodesCommandBuilder } = require('/commands.js');
    const { InsertionMode } = require('/document.js');
    const { FillDescriptor } = require('/fills.js');
    const { LineStyleDescriptor } = require('/linestyle.js');
    const { PolyCurveNodeDefinition } = require('/nodes.js');

    const fill = FillDescriptor.createSolid(color, BlendMode.Normal);
    const none = FillDescriptor.createNone();
    const noLine = LineStyleDescriptor.createDefault(0);
    const builder = AddChildNodesCommandBuilder.create();
    builder.setInsertionTarget(target);
    builder.setInsertionMode(InsertionMode.Behind);
    for (const poly of polys)
        builder.addNode(PolyCurveNodeDefinition.create(poly, fill, none, noLine, none));
    return builder.createCommand(false);
}

// The container that holds `node`, searching down from `root`.
function parentOf(root, node) {
    for (const child of root.children ?? []) {
        if (child.isSameNode(node))
            return root;
        const found = parentOf(child, node);
        if (found)
            return found;
    }
    return null;
}

// The selected node lowest in the stacking order, so the sticker goes behind all of the art.
function backmost(spread, selected) {
    let found = null;
    const walk = (node) => {
        for (const child of node.children ?? []) {
            if (found)
                return;
            if (selected.some(s => s.isSameNode(child))) {
                found = child;
                return;
            }
            walk(child);
        }
    };
    walk(spread);
    return found ?? selected[0];
}

function main() {
    const { Dialog, DialogResult } = require('/dialog.js');
    const { Document } = require('/document.js');
    const { RGBA8 } = require('/colours.js');
    const { UnitType } = require('/units.js');

    const doc = Document.current;
    if (!doc) {
        alert("Sticker Outline needs an open document.");
        return;
    }
    const nodes = doc.selection.nodes.toArray();
    if (nodes.length == 0) {
        alert("Select the artwork to put on a sticker.");
        return;
    }
    const art = [];
    for (const node of nodes)
        collectArt(node, art);
    if (art.length == 0) {
        alert("The selection has no shapes, text or strokes to outline (images and adjustments don't count).");
        return;
    }
    const target = backmost(doc.spreads.current ?? doc.spreads.first, nodes);

    let size = 0;
    for (const node of nodes) {
        const box = node.getSpreadBaseBox(false);
        size = Math.max(size, box.width, box.height);
    }

    const dlg = Dialog.create(`Sticker Outline v${VERSION}`);
    const col = dlg.addColumn();
    const shape = col.addGroup("Outline");
    // A default offset of a 25th of the selection's size, rounded to a whole pixel.
    const offset = shape.addUnitValueEditor("Offset", UnitType.Pixel, doc.units, Math.max(1, Math.round(size / 25)), 0)
        .setNoMaxValue();
    const holes = shape.addSwitch("Fill holes", false);
    const look = col.addGroup("Color");
    const color = look.addColourPicker("Color", RGBA8(255, 255, 255, 255));
    dlg.initialWidth = 340;

    const fill = () => color.value ?? RGBA8(255, 255, 255, 255);
    // The artwork joined into one solid shape, once: every outline is offset from it. If Add
    // can't join the artwork, each outline is offset from all of the artwork instead.
    const solid = solidShape(doc, art, target, fill());
    // The preview is the finished outline itself, joined the same way as on OK (without
    // selecting anything), then shown as one unselected curve without touching the document.
    // If the preview can't join the pieces (see stickerOutline), they show unjoined.
    const preview = () => {
        doc.clearPreviews();
        const outline = stickerOutline(doc, art, solid, target, offset.value, fill(), holes.value, true);
        const polys = outline ? [outline] : cappedPieces(outlineSource(art, solid), offset.value, holes.value);
        if (polys.length == 0)
            return;
        doc.executeCommand(addPiecesCommand(polys, target, fill()), true);
    };
    dlg.onControlValueChangedHandler = preview;
    preview();
    const result = dlg.runModal();
    doc.clearPreviews();
    if ((result?.value ?? result) != DialogResult.Ok.value)
        return;
    // The finished outline: one curve object, grouped with the artwork at the bottom of the
    // group, in one undo step.
    const outline = stickerOutline(doc, art, solid, target, offset.value, fill(), holes.value);
    if (outline)
        doc.executeCommand(groupedCommand(doc, outline, nodes, fill()), false);
    else
        alert("Affinity could not join the outline's pieces. Try a slightly different offset.");
}

// The command that groups `nodes` and adds `poly` (named NAME, in `color`) as the bottom of
// the new group, in one undo step. The group stays selected.
function groupedCommand(doc, poly, nodes, color) {
    const { BlendMode } = require('affinity:common');
    const { AddChildNodesCommandBuilder, CompoundCommandBuilder, DocumentCommand } = require('/commands.js');
    const { InsertionMode } = require('/document.js');
    const { FillDescriptor } = require('/fills.js');
    const { LineStyleDescriptor } = require('/linestyle.js');
    const { PolyCurveNodeDefinition } = require('/nodes.js');
    const { Selection } = require('/selections.js');

    const none = FillDescriptor.createNone();
    const def = PolyCurveNodeDefinition.create(poly, FillDescriptor.createSolid(color, BlendMode.Normal), none,
        LineStyleDescriptor.createDefault(0), none);
    def.userDescription = NAME;
    // With no target, nodes go into the selected container, which is the new group. Its
    // Inside_AtFront is the front of its child list, which is the bottom of the stack.
    const builder = AddChildNodesCommandBuilder.create();
    builder.setInsertionMode(InsertionMode.Inside_AtFront);
    builder.addNode(def);
    const compound = CompoundCommandBuilder.create();
    compound.addCommand(DocumentCommand.createGroupNodes(Selection.create(doc, nodes)));
    compound.addCommand(builder.createCommand(false));
    return compound.createCommand();
}

main();

/* Full licence for standalone distribution:
                    GNU AFFERO GENERAL PUBLIC LICENSE
                       Version 3, 19 November 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.

                            Preamble

  The GNU Affero General Public License is a free, copyleft license for
software and other kinds of works, specifically designed to ensure
cooperation with the community in the case of network server software.

  The licenses for most software and other practical works are designed
to take away your freedom to share and change the works.  By contrast,
our General Public Licenses are intended to guarantee your freedom to
share and change all versions of a program--to make sure it remains free
software for all its users.

  When we speak of free software, we are referring to freedom, not
price.  Our General Public Licenses are designed to make sure that you
have the freedom to distribute copies of free software (and charge for
them if you wish), that you receive source code or can get it if you
want it, that you can change the software or use pieces of it in new
free programs, and that you know you can do these things.

  Developers that use our General Public Licenses protect your rights
with two steps: (1) assert copyright on the software, and (2) offer
you this License which gives you legal permission to copy, distribute
and/or modify the software.

  A secondary benefit of defending all users' freedom is that
improvements made in alternate versions of the program, if they
receive widespread use, become available for other developers to
incorporate.  Many developers of free software are heartened and
encouraged by the resulting cooperation.  However, in the case of
software used on network servers, this result may fail to come about.
The GNU General Public License permits making a modified version and
letting the public access it on a server without ever releasing its
source code to the public.

  The GNU Affero General Public License is designed specifically to
ensure that, in such cases, the modified source code becomes available
to the community.  It requires the operator of a network server to
provide the source code of the modified version running there to the
users of that server.  Therefore, public use of a modified version, on
a publicly accessible server, gives the public access to the source
code of the modified version.

  An older license, called the Affero General Public License and
published by Affero, was designed to accomplish similar goals.  This is
a different license, not a version of the Affero GPL, but Affero has
released a new version of the Affero GPL which permits relicensing under
this license.

  The precise terms and conditions for copying, distribution and
modification follow.

                       TERMS AND CONDITIONS

  0. Definitions.

  "This License" refers to version 3 of the GNU Affero General Public License.

  "Copyright" also means copyright-like laws that apply to other kinds of
works, such as semiconductor masks.

  "The Program" refers to any copyrightable work licensed under this
License.  Each licensee is addressed as "you".  "Licensees" and
"recipients" may be individuals or organizations.

  To "modify" a work means to copy from or adapt all or part of the work
in a fashion requiring copyright permission, other than the making of an
exact copy.  The resulting work is called a "modified version" of the
earlier work or a work "based on" the earlier work.

  A "covered work" means either the unmodified Program or a work based
on the Program.

  To "propagate" a work means to do anything with it that, without
permission, would make you directly or secondarily liable for
infringement under applicable copyright law, except executing it on a
computer or modifying a private copy.  Propagation includes copying,
distribution (with or without modification), making available to the
public, and in some countries other activities as well.

  To "convey" a work means any kind of propagation that enables other
parties to make or receive copies.  Mere interaction with a user through
a computer network, with no transfer of a copy, is not conveying.

  An interactive user interface displays "Appropriate Legal Notices"
to the extent that it includes a convenient and prominently visible
feature that (1) displays an appropriate copyright notice, and (2)
tells the user that there is no warranty for the work (except to the
extent that warranties are provided), that licensees may convey the
work under this License, and how to view a copy of this License.  If
the interface presents a list of user commands or options, such as a
menu, a prominent item in the list meets this criterion.

  1. Source Code.

  The "source code" for a work means the preferred form of the work
for making modifications to it.  "Object code" means any non-source
form of a work.

  A "Standard Interface" means an interface that either is an official
standard defined by a recognized standards body, or, in the case of
interfaces specified for a particular programming language, one that
is widely used among developers working in that language.

  The "System Libraries" of an executable work include anything, other
than the work as a whole, that (a) is included in the normal form of
packaging a Major Component, but which is not part of that Major
Component, and (b) serves only to enable use of the work with that
Major Component, or to implement a Standard Interface for which an
implementation is available to the public in source code form.  A
"Major Component", in this context, means a major essential component
(kernel, window system, and so on) of the specific operating system
(if any) on which the executable work runs, or a compiler used to
produce the work, or an object code interpreter used to run it.

  The "Corresponding Source" for a work in object code form means all
the source code needed to generate, install, and (for an executable
work) run the object code and to modify the work, including scripts to
control those activities.  However, it does not include the work's
System Libraries, or general-purpose tools or generally available free
programs which are used unmodified in performing those activities but
which are not part of the work.  For example, Corresponding Source
includes interface definition files associated with source files for
the work, and the source code for shared libraries and dynamically
linked subprograms that the work is specifically designed to require,
such as by intimate data communication or control flow between those
subprograms and other parts of the work.

  The Corresponding Source need not include anything that users
can regenerate automatically from other parts of the Corresponding
Source.

  The Corresponding Source for a work in source code form is that
same work.

  2. Basic Permissions.

  All rights granted under this License are granted for the term of
copyright on the Program, and are irrevocable provided the stated
conditions are met.  This License explicitly affirms your unlimited
permission to run the unmodified Program.  The output from running a
covered work is covered by this License only if the output, given its
content, constitutes a covered work.  This License acknowledges your
rights of fair use or other equivalent, as provided by copyright law.

  You may make, run and propagate covered works that you do not
convey, without conditions so long as your license otherwise remains
in force.  You may convey covered works to others for the sole purpose
of having them make modifications exclusively for you, or provide you
with facilities for running those works, provided that you comply with
the terms of this License in conveying all material for which you do
not control copyright.  Those thus making or running the covered works
for you must do so exclusively on your behalf, under your direction
and control, on terms that prohibit them from making any copies of
your copyrighted material outside their relationship with you.

  Conveying under any other circumstances is permitted solely under
the conditions stated below.  Sublicensing is not allowed; section 10
makes it unnecessary.

  3. Protecting Users' Legal Rights From Anti-Circumvention Law.

  No covered work shall be deemed part of an effective technological
measure under any applicable law fulfilling obligations under article
11 of the WIPO copyright treaty adopted on 20 December 1996, or
similar laws prohibiting or restricting circumvention of such
measures.

  When you convey a covered work, you waive any legal power to forbid
circumvention of technological measures to the extent such circumvention
is effected by exercising rights under this License with respect to
the covered work, and you disclaim any intention to limit operation or
modification of the work as a means of enforcing, against the work's
users, your or third parties' legal rights to forbid circumvention of
technological measures.

  4. Conveying Verbatim Copies.

  You may convey verbatim copies of the Program's source code as you
receive it, in any medium, provided that you conspicuously and
appropriately publish on each copy an appropriate copyright notice;
keep intact all notices stating that this License and any
non-permissive terms added in accord with section 7 apply to the code;
keep intact all notices of the absence of any warranty; and give all
recipients a copy of this License along with the Program.

  You may charge any price or no price for each copy that you convey,
and you may offer support or warranty protection for a fee.

  5. Conveying Modified Source Versions.

  You may convey a work based on the Program, or the modifications to
produce it from the Program, in the form of source code under the
terms of section 4, provided that you also meet all of these conditions:

    a) The work must carry prominent notices stating that you modified
    it, and giving a relevant date.

    b) The work must carry prominent notices stating that it is
    released under this License and any conditions added under section
    7.  This requirement modifies the requirement in section 4 to
    "keep intact all notices".

    c) You must license the entire work, as a whole, under this
    License to anyone who comes into possession of a copy.  This
    License will therefore apply, along with any applicable section 7
    additional terms, to the whole of the work, and all its parts,
    regardless of how they are packaged.  This License gives no
    permission to license the work in any other way, but it does not
    invalidate such permission if you have separately received it.

    d) If the work has interactive user interfaces, each must display
    Appropriate Legal Notices; however, if the Program has interactive
    interfaces that do not display Appropriate Legal Notices, your
    work need not make them do so.

  A compilation of a covered work with other separate and independent
works, which are not by their nature extensions of the covered work,
and which are not combined with it such as to form a larger program,
in or on a volume of a storage or distribution medium, is called an
"aggregate" if the compilation and its resulting copyright are not
used to limit the access or legal rights of the compilation's users
beyond what the individual works permit.  Inclusion of a covered work
in an aggregate does not cause this License to apply to the other
parts of the aggregate.

  6. Conveying Non-Source Forms.

  You may convey a covered work in object code form under the terms
of sections 4 and 5, provided that you also convey the
machine-readable Corresponding Source under the terms of this License,
in one of these ways:

    a) Convey the object code in, or embodied in, a physical product
    (including a physical distribution medium), accompanied by the
    Corresponding Source fixed on a durable physical medium
    customarily used for software interchange.

    b) Convey the object code in, or embodied in, a physical product
    (including a physical distribution medium), accompanied by a
    written offer, valid for at least three years and valid for as
    long as you offer spare parts or customer support for that product
    model, to give anyone who possesses the object code either (1) a
    copy of the Corresponding Source for all the software in the
    product that is covered by this License, on a durable physical
    medium customarily used for software interchange, for a price no
    more than your reasonable cost of physically performing this
    conveying of source, or (2) access to copy the
    Corresponding Source from a network server at no charge.

    c) Convey individual copies of the object code with a copy of the
    written offer to provide the Corresponding Source.  This
    alternative is allowed only occasionally and noncommercially, and
    only if you received the object code with such an offer, in accord
    with subsection 6b.

    d) Convey the object code by offering access from a designated
    place (gratis or for a charge), and offer equivalent access to the
    Corresponding Source in the same way through the same place at no
    further charge.  You need not require recipients to copy the
    Corresponding Source along with the object code.  If the place to
    copy the object code is a network server, the Corresponding Source
    may be on a different server (operated by you or a third party)
    that supports equivalent copying facilities, provided you maintain
    clear directions next to the object code saying where to find the
    Corresponding Source.  Regardless of what server hosts the
    Corresponding Source, you remain obligated to ensure that it is
    available for as long as needed to satisfy these requirements.

    e) Convey the object code using peer-to-peer transmission, provided
    you inform other peers where the object code and Corresponding
    Source of the work are being offered to the general public at no
    charge under subsection 6d.

  A separable portion of the object code, whose source code is excluded
from the Corresponding Source as a System Library, need not be
included in conveying the object code work.

  A "User Product" is either (1) a "consumer product", which means any
tangible personal property which is normally used for personal, family,
or household purposes, or (2) anything designed or sold for incorporation
into a dwelling.  In determining whether a product is a consumer product,
doubtful cases shall be resolved in favor of coverage.  For a particular
product received by a particular user, "normally used" refers to a
typical or common use of that class of product, regardless of the status
of the particular user or of the way in which the particular user
actually uses, or expects or is expected to use, the product.  A product
is a consumer product regardless of whether the product has substantial
commercial, industrial or non-consumer uses, unless such uses represent
the only significant mode of use of the product.

  "Installation Information" for a User Product means any methods,
procedures, authorization keys, or other information required to install
and execute modified versions of a covered work in that User Product from
a modified version of its Corresponding Source.  The information must
suffice to ensure that the continued functioning of the modified object
code is in no case prevented or interfered with solely because
modification has been made.

  If you convey an object code work under this section in, or with, or
specifically for use in, a User Product, and the conveying occurs as
part of a transaction in which the right of possession and use of the
User Product is transferred to the recipient in perpetuity or for a
fixed term (regardless of how the transaction is characterized), the
Corresponding Source conveyed under this section must be accompanied
by the Installation Information.  But this requirement does not apply
if neither you nor any third party retains the ability to install
modified object code on the User Product (for example, the work has
been installed in ROM).

  The requirement to provide Installation Information does not include a
requirement to continue to provide support service, warranty, or updates
for a work that has been modified or installed by the recipient, or for
the User Product in which it has been modified or installed.  Access to a
network may be denied when the modification itself materially and
adversely affects the operation of the network or violates the rules and
protocols for communication across the network.

  Corresponding Source conveyed, and Installation Information provided,
in accord with this section must be in a format that is publicly
documented (and with an implementation available to the public in
source code form), and must require no special password or key for
unpacking, reading or copying.

  7. Additional Terms.

  "Additional permissions" are terms that supplement the terms of this
License by making exceptions from one or more of its conditions.
Additional permissions that are applicable to the entire Program shall
be treated as though they were included in this License, to the extent
that they are valid under applicable law.  If additional permissions
apply only to part of the Program, that part may be used separately
under those permissions, but the entire Program remains governed by
this License without regard to the additional permissions.

  When you convey a copy of a covered work, you may at your option
remove any additional permissions from that copy, or from any part of
it.  (Additional permissions may be written to require their own
removal in certain cases when you modify the work.)  You may place
additional permissions on material, added by you to a covered work,
for which you have or can give appropriate copyright permission.

  Notwithstanding any other provision of this License, for material you
add to a covered work, you may (if authorized by the copyright holders of
that material) supplement the terms of this License with terms:

    a) Disclaiming warranty or limiting liability differently from the
    terms of sections 15 and 16 of this License; or

    b) Requiring preservation of specified reasonable legal notices or
    author attributions in that material or in the Appropriate Legal
    Notices displayed by works containing it; or

    c) Prohibiting misrepresentation of the origin of that material, or
    requiring that modified versions of such material be marked in
    reasonable ways as different from the original version; or

    d) Limiting the use for publicity purposes of names of licensors or
    authors of the material; or

    e) Declining to grant rights under trademark law for use of some
    trade names, trademarks, or service marks; or

    f) Requiring indemnification of licensors and authors of that
    material by anyone who conveys the material (or modified versions of
    it) with contractual assumptions of liability to the recipient, for
    any liability that these contractual assumptions directly impose on
    those licensors and authors.

  All other non-permissive additional terms are considered "further
restrictions" within the meaning of section 10.  If the Program as you
received it, or any part of it, contains a notice stating that it is
governed by this License along with a term that is a further
restriction, you may remove that term.  If a license document contains
a further restriction but permits relicensing or conveying under this
License, you may add to a covered work material governed by the terms
of that license document, provided that the further restriction does
not survive such relicensing or conveying.

  If you add terms to a covered work in accord with this section, you
must place, in the relevant source files, a statement of the
additional terms that apply to those files, or a notice indicating
where to find the applicable terms.

  Additional terms, permissive or non-permissive, may be stated in the
form of a separately written license, or stated as exceptions;
the above requirements apply either way.

  8. Termination.

  You may not propagate or modify a covered work except as expressly
provided under this License.  Any attempt otherwise to propagate or
modify it is void, and will automatically terminate your rights under
this License (including any patent licenses granted under the third
paragraph of section 11).

  However, if you cease all violation of this License, then your
license from a particular copyright holder is reinstated (a)
provisionally, unless and until the copyright holder explicitly and
finally terminates your license, and (b) permanently, if the copyright
holder fails to notify you of the violation by some reasonable means
prior to 60 days after the cessation.

  Moreover, your license from a particular copyright holder is
reinstated permanently if the copyright holder notifies you of the
violation by some reasonable means, this is the first time you have
received notice of violation of this License (for any work) from that
copyright holder, and you cure the violation prior to 30 days after
your receipt of the notice.

  Termination of your rights under this section does not terminate the
licenses of parties who have received copies or rights from you under
this License.  If your rights have been terminated and not permanently
reinstated, you do not qualify to receive new licenses for the same
material under section 10.

  9. Acceptance Not Required for Having Copies.

  You are not required to accept this License in order to receive or
run a copy of the Program.  Ancillary propagation of a covered work
occurring solely as a consequence of using peer-to-peer transmission
to receive a copy likewise does not require acceptance.  However,
nothing other than this License grants you permission to propagate or
modify any covered work.  These actions infringe copyright if you do
not accept this License.  Therefore, by modifying or propagating a
covered work, you indicate your acceptance of this License to do so.

  10. Automatic Licensing of Downstream Recipients.

  Each time you convey a covered work, the recipient automatically
receives a license from the original licensors, to run, modify and
propagate that work, subject to this License.  You are not responsible
for enforcing compliance by third parties with this License.

  An "entity transaction" is a transaction transferring control of an
organization, or substantially all assets of one, or subdividing an
organization, or merging organizations.  If propagation of a covered
work results from an entity transaction, each party to that
transaction who receives a copy of the work also receives whatever
licenses to the work the party's predecessor in interest had or could
give under the previous paragraph, plus a right to possession of the
Corresponding Source of the work from the predecessor in interest, if
the predecessor has it or can get it with reasonable efforts.

  You may not impose any further restrictions on the exercise of the
rights granted or affirmed under this License.  For example, you may
not impose a license fee, royalty, or other charge for exercise of
rights granted under this License, and you may not initiate litigation
(including a cross-claim or counterclaim in a lawsuit) alleging that
any patent claim is infringed by making, using, selling, offering for
sale, or importing the Program or any portion of it.

  11. Patents.

  A "contributor" is a copyright holder who authorizes use under this
License of the Program or a work on which the Program is based.  The
work thus licensed is called the contributor's "contributor version".

  A contributor's "essential patent claims" are all patent claims
owned or controlled by the contributor, whether already acquired or
hereafter acquired, that would be infringed by some manner, permitted
by this License, of making, using, or selling its contributor version,
but do not include claims that would be infringed only as a
consequence of further modification of the contributor version.  For
purposes of this definition, "control" includes the right to grant
patent sublicenses in a manner consistent with the requirements of
this License.

  Each contributor grants you a non-exclusive, worldwide, royalty-free
patent license under the contributor's essential patent claims, to
make, use, sell, offer for sale, import and otherwise run, modify and
propagate the contents of its contributor version.

  In the following three paragraphs, a "patent license" is any express
agreement or commitment, however denominated, not to enforce a patent
(such as an express permission to practice a patent or covenant not to
sue for patent infringement).  To "grant" such a patent license to a
party means to make such an agreement or commitment not to enforce a
patent against the party.

  If you convey a covered work, knowingly relying on a patent license,
and the Corresponding Source of the work is not available for anyone
to copy, free of charge and under the terms of this License, through a
publicly available network server or other readily accessible means,
then you must either (1) cause the Corresponding Source to be so
available, or (2) arrange to deprive yourself of the benefit of the
patent license for this particular work, or (3) arrange, in a manner
consistent with the requirements of this License, to extend the patent
license to downstream recipients.  "Knowingly relying" means you have
actual knowledge that, but for the patent license, your conveying the
covered work in a country, or your recipient's use of the covered work
in a country, would infringe one or more identifiable patents in that
country that you have reason to believe are valid.

  If, pursuant to or in connection with a single transaction or
arrangement, you convey, or propagate by procuring conveyance of, a
covered work, and grant a patent license to some of the parties
receiving the covered work authorizing them to use, propagate, modify
or convey a specific copy of the covered work, then the patent license
you grant is automatically extended to all recipients of the covered
work and works based on it.

  A patent license is "discriminatory" if it does not include within
the scope of its coverage, prohibits the exercise of, or is
conditioned on the non-exercise of one or more of the rights that are
specifically granted under this License.  You may not convey a covered
work if you are a party to an arrangement with a third party that is
in the business of distributing software, under which you make payment
to the third party based on the extent of your activity of conveying
the work, and under which the third party grants, to any of the
parties who would receive the covered work from you, a discriminatory
patent license (a) in connection with copies of the covered work
conveyed by you (or copies made from those copies), or (b) primarily
for and in connection with specific products or compilations that
contain the covered work, unless you entered into that arrangement,
or that patent license was granted, prior to 28 March 2007.

  Nothing in this License shall be construed as excluding or limiting
any implied license or other defenses to infringement that may
otherwise be available to you under applicable patent law.

  12. No Surrender of Others' Freedom.

  If conditions are imposed on you (whether by court order, agreement or
otherwise) that contradict the conditions of this License, they do not
excuse you from the conditions of this License.  If you cannot convey a
covered work so as to satisfy simultaneously your obligations under this
License and any other pertinent obligations, then as a consequence you may
not convey it at all.  For example, if you agree to terms that obligate you
to collect a royalty for further conveying from those to whom you convey
the Program, the only way you could satisfy both those terms and this
License would be to refrain entirely from conveying the Program.

  13. Remote Network Interaction; Use with the GNU General Public License.

  Notwithstanding any other provision of this License, if you modify the
Program, your modified version must prominently offer all users
interacting with it remotely through a computer network (if your version
supports such interaction) an opportunity to receive the Corresponding
Source of your version by providing access to the Corresponding Source
from a network server at no charge, through some standard or customary
means of facilitating copying of software.  This Corresponding Source
shall include the Corresponding Source for any work covered by version 3
of the GNU General Public License that is incorporated pursuant to the
following paragraph.

  Notwithstanding any other provision of this License, you have
permission to link or combine any covered work with a work licensed
under version 3 of the GNU General Public License into a single
combined work, and to convey the resulting work.  The terms of this
License will continue to apply to the part which is the covered work,
but the work with which it is combined will remain governed by version
3 of the GNU General Public License.

  14. Revised Versions of this License.

  The Free Software Foundation may publish revised and/or new versions of
the GNU Affero General Public License from time to time.  Such new versions
will be similar in spirit to the present version, but may differ in detail to
address new problems or concerns.

  Each version is given a distinguishing version number.  If the
Program specifies that a certain numbered version of the GNU Affero General
Public License "or any later version" applies to it, you have the
option of following the terms and conditions either of that numbered
version or of any later version published by the Free Software
Foundation.  If the Program does not specify a version number of the
GNU Affero General Public License, you may choose any version ever published
by the Free Software Foundation.

  If the Program specifies that a proxy can decide which future
versions of the GNU Affero General Public License can be used, that proxy's
public statement of acceptance of a version permanently authorizes you
to choose that version for the Program.

  Later license versions may give you additional or different
permissions.  However, no additional obligations are imposed on any
author or copyright holder as a result of your choosing to follow a
later version.

  15. Disclaimer of Warranty.

  THERE IS NO WARRANTY FOR THE PROGRAM, TO THE EXTENT PERMITTED BY
APPLICABLE LAW.  EXCEPT WHEN OTHERWISE STATED IN WRITING THE COPYRIGHT
HOLDERS AND/OR OTHER PARTIES PROVIDE THE PROGRAM "AS IS" WITHOUT WARRANTY
OF ANY KIND, EITHER EXPRESSED OR IMPLIED, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE.  THE ENTIRE RISK AS TO THE QUALITY AND PERFORMANCE OF THE PROGRAM
IS WITH YOU.  SHOULD THE PROGRAM PROVE DEFECTIVE, YOU ASSUME THE COST OF
ALL NECESSARY SERVICING, REPAIR OR CORRECTION.

  16. Limitation of Liability.

  IN NO EVENT UNLESS REQUIRED BY APPLICABLE LAW OR AGREED TO IN WRITING
WILL ANY COPYRIGHT HOLDER, OR ANY OTHER PARTY WHO MODIFIES AND/OR CONVEYS
THE PROGRAM AS PERMITTED ABOVE, BE LIABLE TO YOU FOR DAMAGES, INCLUDING ANY
GENERAL, SPECIAL, INCIDENTAL OR CONSEQUENTIAL DAMAGES ARISING OUT OF THE
USE OR INABILITY TO USE THE PROGRAM (INCLUDING BUT NOT LIMITED TO LOSS OF
DATA OR DATA BEING RENDERED INACCURATE OR LOSSES SUSTAINED BY YOU OR THIRD
PARTIES OR A FAILURE OF THE PROGRAM TO OPERATE WITH ANY OTHER PROGRAMS),
EVEN IF SUCH HOLDER OR OTHER PARTY HAS BEEN ADVISED OF THE POSSIBILITY OF
SUCH DAMAGES.

  17. Interpretation of Sections 15 and 16.

  If the disclaimer of warranty and limitation of liability provided
above cannot be given local legal effect according to their terms,
reviewing courts shall apply local law that most closely approximates
an absolute waiver of all civil liability in connection with the
Program, unless a warranty or assumption of liability accompanies a
copy of the Program in return for a fee.

                     END OF TERMS AND CONDITIONS

            How to Apply These Terms to Your New Programs

  If you develop a new program, and you want it to be of the greatest
possible use to the public, the best way to achieve this is to make it
free software which everyone can redistribute and change under these terms.

  To do so, attach the following notices to the program.  It is safest
to attach them to the start of each source file to most effectively
state the exclusion of warranty; and each file should have at least
the "copyright" line and a pointer to where the full notice is found.

    <one line to give the program's name and a brief idea of what it does.>
    Copyright (C) <year>  <name of author>

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.

Also add information on how to contact you by electronic and paper mail.

  If your software can interact with users remotely through a computer
network, you should also make sure that it provides a way for users to
get its source.  For example, if your program is a web application, its
interface could display a "Source" link that leads users to an archive
of the code.  There are many ways you could offer source, and different
solutions will be better for different programs; see section 13 for the
specific requirements.

  You should also get your employer (if you work as a programmer) or school,
if any, to sign a "copyright disclaimer" for the program, if necessary.
For more information on this, and how to apply and follow the GNU AGPL, see
<https://www.gnu.org/licenses/>.

*/
