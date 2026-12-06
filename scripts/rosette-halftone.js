/*
Rosette Halftone for Affinity: turns the selected object into a black halftone of true vector dots.

Version 1.5.0
Copyright (C) 2026 datatimp
https://github.com/datatimp/affinity-scripts
SPDX-License-Identifier: AGPL-3.0-or-later

Select one object and run the script. A dialog sets the cell size, screen angle, gamma and minimum
dot size, with a live preview; OK adds the dots above the object as one compound shape (or as
separate dots), in one undo step. The object itself is left as it was.

The dot math is Rosette's (src/rosette/halftone.py in https://github.com/datatimp/rosette-halftone):
Gaussian pre-blur at half a cell, a rotated square grid centered on the art, bilinear sampling at
each dot center, gamma, and an area-proportional radius capped at 0.47 of a cell. Partly
transparent art prints lighter, as it would over white paper. Outside the art there are no dots,
and near its edge the blur takes in the art's own ink only, so a black shape stays black right to
its edge (Affinity's Live Halftone treats the outside as dark and rings the shape with dots).

"Dots can touch" is this script's own option, not Rosette's: the dots grow past touching, up to
solid black at full ink, so dark areas print dark instead of stopping at about 69% coverage.

"Hybrid screening" is this script's own option too: below a drop-out size the dots stop shrinking
and drop out instead, in a 4 × 4 Bayer order, so light tones fade out as fewer dots rather than
ever smaller ones.

"Euclidean" dots are this script's own option too: the checkerboard dot of manga screentone. Black
dots grow from round to a diamond, meet their neighbours as a checkerboard at 50%, and past that
the white gaps close into round white dots that shrink away, so the dark half mirrors the light.

"Line" and "Circular" are this script's own options too, after the modes of Affinity's Live
Halftone: lines at the screen angle, or rings around the art's center, one cell apart, each as wide
as the ink calls for, so full ink prints solid.

"Clip to object" (on by default) puts the dots inside an invisible copy of the object's outline,
so the dots along the edge are cut cleanly along it instead of poking out past it. Only ink inside
the outline counts then, so a drop shadow or outer stroke can't change the dots along the edge.

Written against Affinity's scripting API (beta, Affinity 3.3).
*/

'use strict';

// The script version, shown in its dialog title. Keep it the same as the Version line at the top
// and the script name in Affinity.
const VERSION = "1.5.0";

// Maximum dot radius as a fraction of the cell, as in Rosette: below 0.5 so neighbouring dots
// never touch, which keeps a compound shape of dots from merging into blobs.
const MAX_R_FACTOR = 0.47;

// With "Dots can touch", the largest dot reaches the cell's corners (half its diagonal), so full
// ink is solid black. Not in Rosette: an option of this script only.
const TOUCH_MAX_R_FACTOR = Math.SQRT1_2;

// The share of a cell a dot of radius `r` (in cells) covers, counting only the part inside its own
// cell: past r = 0.5 the dot overlaps its four neighbours, and the overlap is already theirs.
function cellCoverage(r) {
    const area = Math.PI * r * r;
    if (r <= 0.5)
        return area;
    const segment = r * r * Math.acos(0.5 / r) - 0.5 * Math.sqrt(r * r - 0.25);
    return Math.min(1, area - 4 * segment);
}

// The radius (in cells, up to TOUCH_MAX_R_FACTOR) whose dot covers `coverage` (0–1) of its cell.
function radiusForCoverage(coverage) {
    let lo = 0, hi = TOUCH_MAX_R_FACTOR;
    for (let i = 0; i < 40; ++i) {
        const mid = (lo + hi) / 2;
        if (cellCoverage(mid) < coverage)
            lo = mid;
        else
            hi = mid;
    }
    return (lo + hi) / 2;
}

// Euclidean dots are drawn in cell units: the cell runs from -1 to 1 along the screen grid, with
// the dot at its center. The spot function cos(πu) + cos(πv) = k traces the dot's edge, from
// k = 2 (no dot) to k = 0 (the 50% dot: a diamond whose points touch the four neighbouring dots).
// Each quarter of the edge is one cubic Bezier from (a, 0) to (0, a) with handles (a, h) and
// (h, a), with h set so the curve passes through the spot function's own point on the diagonal:
// a circle while the dot is small, a sharp diamond at 50%.
function euclideanQuarter(k) {
    const a = Math.acos(k - 1) / Math.PI;
    const b = Math.acos(k / 2) / Math.PI;
    return { a, h: Math.max(0, (8 * b - 4 * a) / 3) };
}

// The share of its cell a Euclidean dot covers: the area inside one quarter of its edge, since
// that quarter of the dot sits in a quarter of the cell (1 × 1 in cell units).
function euclideanCoverage({ a, h }) {
    const steps = 64;
    let area = 0, px = a, py = 0;
    for (let i = 1; i <= steps; ++i) {
        const t = i / steps, s = 1 - t;
        const x = s * s * s * a + 3 * s * s * t * a + 3 * s * t * t * h;
        const y = 3 * s * s * t * h + 3 * s * t * t * a + t * t * t * a;
        area += px * y - x * py;
        px = x;
        py = y;
    }
    return area / 2;
}

// Quarters and their coverage for k from 2 down to 0, built on first use.
const EUCLIDEAN_STEPS = 512;
let euclideanTable = null;

// The quarter ({a, h}) of the Euclidean dot that covers `coverage` (0–0.5) of its cell.
function euclideanForCoverage(coverage) {
    if (!euclideanTable) {
        euclideanTable = [];
        for (let i = 0; i <= EUCLIDEAN_STEPS; ++i) {
            const q = euclideanQuarter(2 - 2 * i / EUCLIDEAN_STEPS);
            euclideanTable.push({ a: q.a, h: q.h, coverage: euclideanCoverage(q) });
        }
    }
    const c = Math.min(0.5, Math.max(0, coverage));
    let lo = 0, hi = EUCLIDEAN_STEPS;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (euclideanTable[mid].coverage < c)
            lo = mid;
        else
            hi = mid;
    }
    const p = euclideanTable[lo], q = euclideanTable[hi];
    const t = q.coverage > p.coverage ? Math.min(1, Math.max(0, (c - p.coverage) / (q.coverage - p.coverage))) : 0;
    return { a: p.a + t * (q.a - p.a), h: p.h + t * (q.h - p.h) };
}

// The outline of one Euclidean cell covering `coverage` (0–1) of it, as {start, segments} in cell
// units, each segment {line: point} or {c1, c2, end}. Up to 50% it is the black dot. Past 50% it is
// the whole cell with a quarter of a white dot bitten from each corner: the white dots sit where
// four cells meet, and each is the black dot's shape for the ink left over, so neighbouring cells
// at 50% meet in the same diamond from both sides. All outlines run the same way round.
// `corners` is the ink at the corners (1, 1), (-1, 1), (-1, -1) and (1, -1), each sizing the
// white dot centered there. The four cells around a white dot all read the same corner, so its
// quarters match and it comes out whole, even where the tone changes from cell to cell.
function euclideanOutline(coverage, corners = [coverage, coverage, coverage, coverage]) {
    if (coverage <= 0.5) {
        const { a, h } = euclideanForCoverage(coverage);
        return {
            start: [a, 0],
            segments: [
                { c1: [a, h], c2: [h, a], end: [0, a] },
                { c1: [-h, a], c2: [-a, h], end: [-a, 0] },
                { c1: [-a, -h], c2: [-h, -a], end: [0, -a] },
                { c1: [h, -a], c2: [a, -h], end: [a, 0] },
            ],
        };
    }
    // A corner inked to 50% or less gets the largest white dot, the 50% diamond.
    const [q1, q2, q3, q4] = corners.map((c) => euclideanForCoverage(1 - Math.max(0.5, c)));
    const segments = [];
    // A bite that has shrunk to nothing leaves the corner square.
    const bite = (q, c1, c2, end) => {
        if (q.a > 1e-6)
            segments.push({ c1, c2, end });
    };
    segments.push({ line: [1, 1 - q1.a] });
    bite(q1, [1 - q1.h, 1 - q1.a], [1 - q1.a, 1 - q1.h], [1 - q1.a, 1]);
    segments.push({ line: [-1 + q2.a, 1] });
    bite(q2, [-1 + q2.a, 1 - q2.h], [-1 + q2.h, 1 - q2.a], [-1, 1 - q2.a]);
    segments.push({ line: [-1, -1 + q3.a] });
    bite(q3, [-1 + q3.h, -1 + q3.a], [-1 + q3.a, -1 + q3.h], [-1 + q3.a, -1]);
    segments.push({ line: [1 - q4.a, -1] });
    bite(q4, [1 - q4.a, -1 + q4.h], [1 - q4.h, -1 + q4.a], [1, -1 + q4.a]);
    return { start: [1, -1 + q4.a], segments };
}

// Hybrid screening's order for dropping dots: a 4 × 4 Bayer matrix, 16 steps from one dot in
// every cell down to none. Its rows and columns follow the screen grid, so it turns with the angle.
const BAYER_4 = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
];

// With clipping, a dot on the edge with less than this share of it on the art is dropped: the
// clip would leave only a thin sliver of it, which looks harsh.
const MIN_VISIBLE_SHARE = 0.25;

// Ink below one 8-bit step counts as bare paper and gets no dot, even with a minimum dot size.
const WHITE_CUTOFF = 1 / 255;

// Blur and sample at about this many pixels per cell: halftoning a large print image at full
// resolution would take minutes, and one sample per cell gains nothing from more pixels.
const PIXELS_PER_CELL = 8;

// Ink density (0 = paper, 1 = full ink) of every pixel, as Float32Array of w * h.
// `format` is "RGBA8", "RGBA16" or "CMYKA8"; `data` the matching typed array. Each pixel is
// composited over white paper, so transparent pixels are no ink.
function densityFromPixels(data, w, h, format) {
    const out = new Float32Array(w * h);
    const max = format == "RGBA16" ? 65535 : 255;
    const premultiplied = format != "CMYKA8" && isPremultiplied(data, w * h);
    for (let i = 0; i < w * h; ++i) {
        if (format == "CMYKA8") {
            // Five channels: C, M, Y, K, alpha.
            const q = i * 5;
            const c = data[q] / max, m = data[q + 1] / max, y = data[q + 2] / max, k = data[q + 3] / max;
            const luma = (1 - k) * (0.2126 * (1 - c) + 0.7152 * (1 - m) + 0.0722 * (1 - y));
            out[i] = (data[q + 4] / max) * (1 - luma);
            continue;
        }
        const p = i * 4;
        const a = data[p + 3] / max;
        const luma = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) / max;
        // Over white: straight color is a * color + (1 - a); premultiplied color already holds
        // the a * color part.
        out[i] = Math.max(0, premultiplied ? a - luma : a * (1 - luma));
    }
    return out;
}

// Where the art is, as Float32Array of w * h: 1 for every pixel with any opacity, 0 outside it.
// Faint pixels count fully, so a gradient that fades to transparent stays inside right to its end.
function maskFromPixels(data, w, h, format) {
    const out = new Float32Array(w * h);
    const step = format == "CMYKA8" ? 5 : 4;
    for (let i = 0; i < w * h; ++i)
        out[i] = data[i * step + step - 1] > 0 ? 1 : 0;
    return out;
}

// How much of each pixel the art covers, as Float32Array of w * h (0–1), for finding its edge to
// a fraction of a pixel: an edge pixel's opacity is the share of it inside the outline. Opacity is
// read against the most opaque pixel within two pixels, so art that is partly transparent all
// over still counts as covering its pixels fully, and only the edge's own fall-off counts.
function edgeFromPixels(data, w, h, format) {
    const step = format == "CMYKA8" ? 5 : 4;
    const max = format == "RGBA16" ? 65535 : 255;
    const alpha = new Float32Array(w * h);
    for (let i = 0; i < w * h; ++i)
        alpha[i] = data[i * step + step - 1] / max;
    // Largest opacity within two pixels, across then down.
    const R = 2;
    const across = new Float32Array(w * h), near = new Float32Array(w * h);
    for (let y = 0; y < h; ++y)
        for (let x = 0; x < w; ++x) {
            let m = 0;
            for (let k = Math.max(0, x - R); k <= Math.min(w - 1, x + R); ++k)
                m = Math.max(m, alpha[y * w + k]);
            across[y * w + x] = m;
        }
    for (let y = 0; y < h; ++y)
        for (let x = 0; x < w; ++x) {
            let m = 0;
            for (let k = Math.max(0, y - R); k <= Math.min(h - 1, y + R); ++k)
                m = Math.max(m, across[k * w + x]);
            near[y * w + x] = m;
        }
    const out = new Float32Array(w * h);
    for (let i = 0; i < w * h; ++i)
        out[i] = near[i] > 0 ? alpha[i] / near[i] : 0;
    return out;
}

// True when no pixel has a color channel above its alpha, which straight (unpremultiplied)
// color almost always has somewhere when any pixel is partly transparent. Fully opaque images
// read the same either way.
function isPremultiplied(data, count) {
    for (let p = 0; p < count * 4; p += 4) {
        const a = data[p + 3];
        if (data[p] > a || data[p + 1] > a || data[p + 2] > a)
            return false;
    }
    return true;
}

// Averages `factor` × `factor` blocks; the result is ceil(w / factor) × ceil(h / factor).
function downsample(src, w, h, factor) {
    if (factor <= 1)
        return { data: src, w, h };
    const dw = Math.ceil(w / factor), dh = Math.ceil(h / factor);
    const out = new Float32Array(dw * dh);
    for (let dy = 0; dy < dh; ++dy) {
        const y0 = dy * factor, y1 = Math.min(h, y0 + factor);
        for (let dx = 0; dx < dw; ++dx) {
            const x0 = dx * factor, x1 = Math.min(w, x0 + factor);
            let sum = 0;
            for (let y = y0; y < y1; ++y)
                for (let x = x0; x < x1; ++x)
                    sum += src[y * w + x];
            out[dy * dw + dx] = sum / ((x1 - x0) * (y1 - y0));
        }
    }
    return { data: out, w: dw, h: dh };
}

// Separable Gaussian blur with standard deviation `sigma`, edges extended.
function gaussianBlur(src, w, h, sigma) {
    if (sigma < 0.1)
        return src;
    const radius = Math.ceil(sigma * 3);
    const kernel = new Float32Array(2 * radius + 1);
    let total = 0;
    for (let i = -radius; i <= radius; ++i)
        total += kernel[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma));
    for (let i = 0; i < kernel.length; ++i)
        kernel[i] /= total;
    const clamp = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
    const tmp = new Float32Array(w * h);
    for (let y = 0; y < h; ++y)
        for (let x = 0; x < w; ++x) {
            let sum = 0;
            for (let k = -radius; k <= radius; ++k)
                sum += kernel[k + radius] * src[y * w + clamp(x + k, w - 1)];
            tmp[y * w + x] = sum;
        }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; ++y)
        for (let x = 0; x < w; ++x) {
            let sum = 0;
            for (let k = -radius; k <= radius; ++k)
                sum += kernel[k + radius] * tmp[clamp(y + k, h - 1) * w + x];
            out[y * w + x] = sum;
        }
    return out;
}

// Bilinear sample at (x, y), with pixel centers at whole numbers as in Rosette; edges extended.
function sampleBilinear(arr, w, h, x, y) {
    const cx = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = x - x0, ty = y - y0;
    const get = (xi, yi) => arr[cx(yi, h - 1) * w + cx(xi, w - 1)];
    return get(x0, y0) * (1 - tx) * (1 - ty) + get(x0 + 1, y0) * tx * (1 - ty)
        + get(x0, y0 + 1) * (1 - tx) * ty + get(x0 + 1, y0 + 1) * tx * ty;
}

// Dots {x, y, r} in pixels of the density image: Rosette's rotated grid (halftone.py, _iter_dots)
// over the image's diagonal, centered on the image, keeping dots whose center lies on the image.
// `minRadius` is a fraction (0–1) of the largest dot, as Rosette's --min-radius. With `canTouch`,
// dots grow past touching until full ink is solid black, each covering as much of its cell as the
// ink calls for. `dropOut` (0–1 of the largest dot, 0 for off) turns on hybrid screening: a dot
// that would be smaller than that stays at that size, and BAYER_4 picks which cells keep one.
// `mask` (from maskFromPixels, optional) marks where the art is: a dot centered outside it gets
// none, and a dot near its edge is blurred from the ink inside it only, so the edge keeps its tone.
// With `euclidean`, dots are {x, y, c, corners} instead, c the share of the cell to ink and corners
// (past 50% only) the ink at its four corners (see euclideanOutline), and `canTouch` is ignored:
// the minimum and drop-out sizes are then a share of the 50% dot's width.
// With `reachEdges` (for dots that will be clipped to the art), a cell centered just outside the
// art still gets a dot when any of it lies on the art, inked from the art beside it, so the clip
// leaves no bare notches along the edge, and a separate dot with less than MIN_VISIBLE_SHARE of it
// on the art is dropped, so the clip leaves no slivers. `edge` (from edgeFromPixels, optional)
// measures that share against the art's edge to a fraction of a pixel.
function computeDots(density, w, h, opts) {
    const { cellPx, angleDeg, gamma, minRadius, canTouch, dropOut = 0, mask, edge = null, euclidean = false, reachEdges = false } = opts;
    const factor = Math.max(1, Math.floor(cellPx / PIXELS_PER_CELL));
    const sigma = cellPx / 2 / factor;
    const small = downsample(density, w, h, factor);
    const blurred = gaussianBlur(small.data, small.w, small.h, sigma);
    // Blurring the mask the same way gives the share of each blur that falls inside the art, and
    // dividing by it leaves the ink inside only, not ink averaged with the bare paper around it.
    const smallMask = mask ? downsample(mask, w, h, factor).data : null;
    const blurredMask = mask ? gaussianBlur(smallMask, small.w, small.h, sigma) : null;

    const maxR = cellPx * (canTouch ? TOUCH_MAX_R_FACTOR : MAX_R_FACTOR);
    const rMin = Math.min(1, Math.max(0, minRadius)) * maxR;
    const minCoverage = cellCoverage(rMin / cellPx);
    const rDrop = Math.min(1, Math.max(0, dropOut)) * maxR;
    const dropCoverage = cellCoverage(rDrop / cellPx);
    // A Euclidean dot's coverage goes with the square of its width, and the 50% dot covers half.
    const eMinCoverage = 0.5 * Math.min(1, Math.max(0, minRadius)) ** 2;
    const eDropCoverage = 0.5 * Math.min(1, Math.max(0, dropOut)) ** 2;
    const rad = angleDeg * Math.PI / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad);
    const halfGrid = Math.hypot(w, h);
    const count = Math.ceil(2 * halfGrid / cellPx) + 2;
    // True when the point (u, v) of the cell centered at (px, py), in cell units along the grid
    // (the cell runs from -1 to 1), lies on the art.
    const half = cellPx / 2;
    const onArt = (px, py, u, v) => {
        const x = Math.round(px + (u * cosA - v * sinA) * half);
        const y = Math.round(py + (u * sinA + v * cosA) * half);
        return x >= 0 && x < w && y >= 0 && y < h && mask[y * w + x] > 0;
    };
    // True when the cell centered at (px, py) reaches the art at a corner or edge midpoint.
    const CELL_PROBES = [[1, 1], [-1, 1], [-1, -1], [1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const cellReachesArt = (px, py) => CELL_PROBES.some(([u, v]) => onArt(px, py, u, v));
    // As onArt, but placing the art's edge where its pixels are half covered, read between pixels,
    // so it lies within a fraction of a pixel of the outline the clip follows. onArt counts any
    // partly covered pixel, which puts the edge up to a pixel further out: generous for finding
    // cells to draw, but a large error on a dot only a few pixels wide. Falls back to onArt
    // without `edge`.
    const insideOutline = edge
        ? (px, py, u, v) => {
            const x = px + (u * cosA - v * sinA) * half;
            const y = py + (u * sinA + v * cosA) * half;
            // Pixel i covers i to i + 1, so its center is at i + 0.5.
            return x >= 0 && x <= w && y >= 0 && y <= h && sampleBilinear(edge, w, h, x - 0.5, y - 0.5) >= 0.5;
        }
        : onArt;
    // The share (0–1) of a dot that lands on the art. `extent` is how far the dot reaches from its
    // center and `inDot(u, v)` says whether a point is in it, both in cell units. A dot well inside
    // the art is all on it; one on the edge is checked at a grid of points over it.
    const visibleShare = (px, py, extent, inDot) => {
        if (insideOutline(px, py, 0, 0) && CELL_PROBES.every(([u, v]) => insideOutline(px, py, u * extent, v * extent)))
            return 1;
        const n = 8;
        let inside = 0, total = 0;
        for (let i = 0; i < n; ++i)
            for (let j = 0; j < n; ++j) {
                const u = extent * ((2 * i + 1) / n - 1), v = extent * ((2 * j + 1) / n - 1);
                if (!inDot(u, v))
                    continue;
                ++total;
                if (insideOutline(px, py, u, v))
                    ++inside;
            }
        return total > 0 ? inside / total : 1;
    };
    // A point of the art, or one just outside it when reaching edges, whose ink can be read.
    const readable = (sx, sy) => sampleBilinear(smallMask, small.w, small.h, sx, sy) >= 0.5
        || (reachEdges && sampleBilinear(blurredMask, small.w, small.h, sx, sy) > 1e-3);
    // The Euclidean ink (0–1) at grid corner (i, j), where four cells meet, or null outside the
    // art. Each corner is read once and shared by its four cells.
    const cornerCache = new Map();
    const cornerInk = (i, j) => {
        const key = i * (count + 1) + j;
        if (cornerCache.has(key))
            return cornerCache.get(key);
        const gx = -halfGrid + j * cellPx, gy = -halfGrid + i * cellPx;
        const px = w / 2 + gx * cosA - gy * sinA, py = h / 2 + gx * sinA + gy * cosA;
        const sx = (px - factor / 2) / factor, sy = (py - factor / 2) / factor;
        let ink = null;
        if (!mask || readable(sx, sy)) {
            let d = sampleBilinear(blurred, small.w, small.h, sx, sy);
            if (mask)
                d = Math.min(1, d / Math.max(1e-6, sampleBilinear(blurredMask, small.w, small.h, sx, sy)));
            const curved = gamma == 1 ? d : Math.pow(Math.max(0, d), gamma);
            ink = Math.min(1, curved * (1 - eMinCoverage) + eMinCoverage);
        }
        cornerCache.set(key, ink);
        return ink;
    };
    const dots = [];
    for (let row = 0; row < count; ++row) {
        const gy = -halfGrid + row * cellPx + cellPx * 0.5;
        for (let col = 0; col < count; ++col) {
            const gx = -halfGrid + col * cellPx + cellPx * 0.5;
            const px = w / 2 + gx * cosA - gy * sinA;
            const py = h / 2 + gx * sinA + gy * cosA;
            // The render's edge is the art's edge, so reaching edges takes in cells just past it.
            const margin = reachEdges ? half * Math.SQRT2 : 0;
            if (px < -margin || px > w + margin || py < -margin || py > h + margin)
                continue;
            // Pixel centers sit at whole numbers in the downsampled image's own pixels.
            const sx = (px - factor / 2) / factor, sy = (py - factor / 2) / factor;
            let d = sampleBilinear(blurred, small.w, small.h, sx, sy);
            if (mask) {
                if (sampleBilinear(smallMask, small.w, small.h, sx, sy) < 0.5
                    && !(reachEdges && readable(sx, sy) && cellReachesArt(px, py)))
                    continue;
                d = Math.min(1, d / Math.max(1e-6, sampleBilinear(blurredMask, small.w, small.h, sx, sy)));
            }
            if (d < WHITE_CUTOFF)
                continue;
            const curved = gamma == 1 ? d : Math.pow(d, gamma);
            if (euclidean) {
                let c = curved * (1 - eMinCoverage) + eMinCoverage;
                if (c < eDropCoverage) {
                    if (c / eDropCoverage <= (BAYER_4[(row % 4) * 4 + (col % 4)] + 0.5) / 16)
                        continue;
                    c = eDropCoverage;
                }
                // About as small as the smallest round dot kept below.
                if (c * cellPx * cellPx < 0.008)
                    continue;
                c = Math.min(1, c);
                // A sliver of a dot left by the clip is dropped. Past 50% the cells join into one
                // solid area, and dropping one would cut a notch into it, so those all stay.
                if (reachEdges && c <= 0.5) {
                    const { a } = euclideanForCoverage(c);
                    const k = Math.cos(Math.PI * a) + 1;
                    if (visibleShare(px, py, a, (u, v) => Math.cos(Math.PI * u) + Math.cos(Math.PI * v) >= k) < MIN_VISIBLE_SHARE)
                        continue;
                }
                // Past 50% the white dots at the cell's corners are sized from the ink there.
                const corners = c > 0.5
                    ? [[1, 1], [0, 1], [0, 0], [1, 0]].map(([dj, di]) => cornerInk(row + di, col + dj) ?? c)
                    : null;
                dots.push({ x: px, y: py, c, corners });
                continue;
            }
            let r = canTouch
                ? cellPx * radiusForCoverage(curved * (1 - minCoverage) + minCoverage)
                : Math.sqrt(Math.max(0, curved * (maxR * maxR - rMin * rMin) + rMin * rMin));
            // Hybrid screening: below the drop-out size, the ink this cell needs, as a share of a
            // drop-out dot, decides whether it gets one. Across each 4 × 4 block of cells the dots
            // kept cover the same ink the smaller dots would have.
            if (r < rDrop) {
                const share = cellCoverage(r / cellPx) / dropCoverage;
                if (share <= (BAYER_4[(row % 4) * 4 + (col % 4)] + 0.5) / 16)
                    continue;
                r = rDrop;
            }
            if (r < 0.05)
                continue;
            // A sliver of a dot left by the clip is dropped, unless the dot reaches its neighbours
            // and is part of a solid area, where dropping it would cut a notch.
            if (reachEdges && r <= half) {
                const e = r / half;
                if (visibleShare(px, py, e, (u, v) => u * u + v * v <= e * e) < MIN_VISIBLE_SHARE)
                    continue;
            }
            dots.push({ x: px, y: py, r });
        }
    }
    return dots;
}

// The dialog's patterns: two dot shapes, then two line screens.
const PATTERNS = ["Round", "Euclidean", "Line", "Circular"];

// Line and Circular screens draw lines of ink instead of dots, sampled this many times per cell
// along each line.
const LINE_SAMPLES_PER_CELL = 4;

// Line and Circular screens, as computeDots for dots: the lines of a line screen, or the rings of a
// circular one, in pixels of the density image. The lines run along the screen angle, one cell
// apart, on the same rows as the dots; the rings are centered on the image, one cell apart. Each
// line is as wide as the share of its band the ink calls for, so full ink is a whole cell wide, the
// lines meet, and dark areas print solid. A line breaks where the ink is white, tapering to a point,
// and ends square at the art's edge. `minRadius` is the minimum width as a share of a cell.
// Returns shapes, each a list of closed outlines, each a list of [x, y] points: one outline for a
// stretch of line, or two for a whole ring (its outer edge, and its inner edge the other way round,
// which cuts the hole). With `reachEdges` (for lines that will be clipped to the art), lines run on
// past the art's edge, inked from the art beside it, so the clip cuts them along the edge, and a
// stretch where less than MIN_VISIBLE_SHARE of the line's width is on the art is dropped, so the
// clip leaves no slivers.
function computeLines(density, w, h, opts) {
    const { cellPx, angleDeg, gamma, minRadius, circular = false, mask = null, edge = null, reachEdges = false } = opts;
    const factor = Math.max(1, Math.floor(cellPx / PIXELS_PER_CELL));
    const sigma = cellPx / 2 / factor;
    const small = downsample(density, w, h, factor);
    const blurred = gaussianBlur(small.data, small.w, small.h, sigma);
    const smallMask = mask ? downsample(mask, w, h, factor).data : null;
    const blurredMask = mask ? gaussianBlur(smallMask, small.w, small.h, sigma) : null;
    const minWidth = Math.min(1, Math.max(0, minRadius));
    const half = cellPx / 2;
    const margin = reachEdges ? cellPx : 0;

    // True when the point (x, y) lies on the art: against its edge to a fraction of a pixel when
    // `edge` is given (see computeDots' insideOutline), else any pixel of it.
    const onArt = edge
        ? (x, y) => x >= 0 && x <= w && y >= 0 && y <= h && sampleBilinear(edge, w, h, x - 0.5, y - 0.5) >= 0.5
        : (x, y) => {
            const xi = Math.floor(x), yi = Math.floor(y);
            return xi >= 0 && xi < w && yi >= 0 && yi < h && (!mask || mask[yi * w + xi] > 0);
        };
    // The share (0–1) of the line's width across (x, y) that lies on the art, along the normal
    // (nx, ny), the line being `hw` wide on either side.
    const visibleShare = (x, y, nx, ny, hw) => {
        if (onArt(x, y) && onArt(x + nx * hw, y + ny * hw) && onArt(x - nx * hw, y - ny * hw))
            return 1;
        const n = 8;
        let inside = 0;
        for (let i = 0; i < n; ++i) {
            const t = hw * ((2 * i + 1) / n - 1);
            if (onArt(x + nx * t, y + ny * t))
                ++inside;
        }
        return inside / n;
    };
    // The line's half width at (x, y), 0 where the ink is white, or OUT where there is no line:
    // off the art, or a sliver the clip would leave.
    const OUT = -1;
    const halfWidthAt = (x, y, nx, ny) => {
        if (x < -margin || x > w + margin || y < -margin || y > h + margin)
            return OUT;
        const sx = (x - factor / 2) / factor, sy = (y - factor / 2) / factor;
        let d = sampleBilinear(blurred, small.w, small.h, sx, sy);
        if (mask) {
            if (sampleBilinear(smallMask, small.w, small.h, sx, sy) < 0.5
                && !(reachEdges && sampleBilinear(blurredMask, small.w, small.h, sx, sy) > 1e-3))
                return OUT;
            d = Math.min(1, d / Math.max(1e-6, sampleBilinear(blurredMask, small.w, small.h, sx, sy)));
        }
        if (d < WHITE_CUTOFF)
            return 0;
        const curved = gamma == 1 ? d : Math.pow(d, gamma);
        const hw = half * (curved * (1 - minWidth) + minWidth);
        // Only a line partly on the art makes a sliver: one wholly off it is clipped away whole,
        // and keeping it lets a line run on past the edge instead of stopping short of it.
        if (reachEdges) {
            const share = visibleShare(x, y, nx, ny, hw);
            if (share > 0 && share < MIN_VISIBLE_SHARE)
                return OUT;
        }
        return hw;
    };

    // The outlines of one track: `pts` its points along the line, each {x, y, nx, ny, hw}, `closed`
    // for a ring. With `straight`, points whose width lies on a straight line between their
    // neighbours are left out, which keeps long even stretches to a few points.
    const shapes = [];
    const tolerance = 0.01 * cellPx;
    const side = (p, s) => [p.x + s * p.nx * p.hw, p.y + s * p.ny * p.hw];
    const addRun = (pts, idx, before, after, straight) => {
        let keep = idx;
        if (straight && idx.length > 2) {
            keep = [idx[0]];
            let a = 0;
            for (let c = 2; c < idx.length; ++c) {
                const ha = pts[idx[a]].hw, hc = pts[idx[c]].hw;
                let fits = c - a <= 64;
                for (let m = a + 1; m < c && fits; ++m)
                    fits = Math.abs(pts[idx[m]].hw - (ha + (hc - ha) * (m - a) / (c - a))) <= tolerance;
                if (!fits) {
                    keep.push(idx[c - 1]);
                    a = c - 1;
                }
            }
            keep.push(idx[idx.length - 1]);
        }
        const outline = [];
        // White beside the run: the line tapers to a point there.
        if (before && before.hw == 0)
            outline.push([before.x, before.y]);
        for (const i of keep)
            outline.push(side(pts[i], 1));
        if (after && after.hw == 0)
            outline.push([after.x, after.y]);
        for (let k = keep.length - 1; k >= 0; --k)
            outline.push(side(pts[keep[k]], -1));
        // A single point with square ends has no length.
        if (outline.length > 2)
            shapes.push([outline]);
    };
    const addTrack = (pts, closed) => {
        const n = pts.length;
        if (closed && pts.every((p) => p.hw > 0)) {
            const outer = pts.map((p) => side(p, 1));
            const inner = pts.map((p) => side(p, -1)).reverse();
            // The innermost ring at full ink is a solid disc, with no hole to cut.
            const hole = pts.some((p) => Math.hypot(p.x - w / 2, p.y - h / 2) - p.hw > 0.01);
            shapes.push(hole ? [outer, inner] : [outer]);
            return;
        }
        // A ring is read from just past a gap, so no stretch of it runs through its start.
        const start = closed ? pts.findIndex((p) => !(p.hw > 0)) : 0;
        let run = [];
        const flush = (next) => {
            if (run.length > 0) {
                const before = closed || run[0] > 0 ? pts[(run[0] - 1 + n) % n] : null;
                addRun(pts, run, before, next, !circular);
            }
            run = [];
        };
        for (let k = 0; k < n; ++k) {
            const i = (start + k) % n;
            if (pts[i].hw > 0)
                run.push(i);
            else
                flush(pts[i]);
        }
        flush(closed ? pts[start] : null);
    };

    const step = cellPx / LINE_SAMPLES_PER_CELL;
    const cx = w / 2, cy = h / 2;
    if (circular) {
        const reach = Math.hypot(w, h) / 2 + margin;
        for (let k = 0; (k + 0.5) * cellPx - half <= reach; ++k) {
            const r = (k + 0.5) * cellPx;
            const n = Math.max(12, Math.ceil(2 * Math.PI * r / step));
            const pts = [];
            for (let i = 0; i < n; ++i) {
                const t = 2 * Math.PI * i / n;
                const nx = Math.cos(t), ny = Math.sin(t);
                const x = cx + r * nx, y = cy + r * ny;
                pts.push({ x, y, nx, ny, hw: halfWidthAt(x, y, nx, ny) });
            }
            addTrack(pts, true);
        }
        return shapes;
    }
    const rad = angleDeg * Math.PI / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad);
    // Along the line (cosA, sinA), across it (-sinA, cosA).
    const nx = -sinA, ny = cosA;
    const halfGrid = Math.hypot(w, h) / 2 + margin;
    const steps = Math.ceil(2 * halfGrid / step);
    // The rows of the dot grid (see computeDots), but only as far out as the art reaches.
    for (let row = 0; ; ++row) {
        const v = -Math.hypot(w, h) + (row + 0.5) * cellPx;
        if (v > halfGrid + half)
            break;
        if (v < -halfGrid - half)
            continue;
        const pts = [];
        for (let i = 0; i <= steps; ++i) {
            const u = -halfGrid + i * step;
            const x = cx + u * cosA + v * nx, y = cy + u * sinA + v * ny;
            pts.push({ x, y, nx, ny, hw: halfWidthAt(x, y, nx, ny) });
        }
        addTrack(pts, false);
    }
    return shapes;
}

// Renders the object to RGBA8 pixels, as it appears with its fills and effects, without changing
// the document. Returns {density, mask, w, h, box}: the ink of every pixel, where the art is, and
// the document rectangle the pixels cover.
function readPixels(node) {
    const { NodeRenderingEngine, NodeRenderingEngineOptions, RasterFormat } = require('/rasterobject.js');
    // The render covers the visible box, not the base box: text glyphs (swashes, slanted letters)
    // and effects like shadows reach past the base box, and mapping the pixels onto the smaller
    // base box pulled every dot toward its top-left corner.
    const box = node.spreadVisibleBox;
    // One pixel per document unit, or fewer for very large art: past a few million pixels the
    // blur only gets slower, since every dot is sampled from a blurred image anyway.
    const options = NodeRenderingEngineOptions.create();
    options.scale = Math.min(1, Math.sqrt(MAX_RENDER_PIXELS / (box.width * box.height)));
    const engine = NodeRenderingEngine.create(node, RasterFormat.RGBA8, options);
    const w = engine.width, h = engine.height;
    const data = new Uint8Array(engine.createCompatibleBuffer(true).buffer);
    return {
        density: densityFromPixels(data, w, h, "RGBA8"),
        mask: maskFromPixels(data, w, h, "RGBA8"),
        edge: edgeFromPixels(data, w, h, "RGBA8"),
        w, h, box,
    };
}

const MAX_RENDER_PIXELS = 4e6;

// The object's outline in spread coordinates, to clip the dots to: a shape's or text's own curves,
// the curves of everything in a group, or the frame of a placed image. Returns {poly, winding},
// winding the fill rule the outline needs, or null when there is no outline to read.
function readOutline(node) {
    const { PolyCurve, WindingOrder } = require('/geometry.js');
    try {
        const poly = PolyCurve.create();
        const add = (n) => {
            const ppc = n.curvesInterface?.polyPolyCurves;
            if (ppc && ppc.polyCurveCount > 0) {
                for (let i = 0; i < ppc.polyCurveCount; ++i) {
                    const part = ppc.getTransformedPolyCurve(i);
                    part.transform(n.baseToSpreadTransform);
                    for (const curve of part)
                        poly.addCurve(curve);
                }
                return;
            }
            const children = n.children ? [...n.children] : [];
            if (children.length > 0) {
                for (const child of children)
                    add(child);
                return;
            }
            const { CurveBuilder } = require('/geometry.js');
            const b = n.baseBox, xf = n.baseToSpreadTransform;
            const corner = (x, y) => xf.applyToPoint({ x, y });
            poly.addCurve(CurveBuilder.create()
                .begin(corner(b.x, b.y))
                .lineTo(corner(b.x + b.width, b.y))
                .lineTo(corner(b.x + b.width, b.y + b.height))
                .lineTo(corner(b.x, b.y + b.height))
                .close().createCurve());
        };
        add(node);
        if (poly.curveCount == 0)
            return null;
        // One shape keeps its own fill rule, so its holes stay holes. The parts of a group join
        // where they overlap, as they print.
        const winding = node.curvesInterface?.polyPolyCurves?.polyCurveCount > 0
            ? node.curvesInterface.windingOrder
            : WindingOrder.NonZero;
        return { poly, winding };
    }
    catch (err) {
        return null;
    }
}

// How much of each pixel of a render of `box` at w × h pixels lies inside `outline` ({poly,
// winding} from readOutline), as Float32Array of w * h (0–1): the art as its outline draws it,
// without the shadows, glows or outer strokes a render also shows. Each pixel row is scanned at
// four heights, and each run inside the outline is shared out over the pixels it crosses.
function coverageFromOutline(outline, box, w, h) {
    const { Polygon, WindingOrder } = require('/geometry.js');
    const sx = w / box.width, sy = h / box.height;
    const nonZero = (outline.winding?.value ?? outline.winding) == (WindingOrder.NonZero?.value ?? WindingOrder.NonZero);
    // The outline as straight edges in pixels, each listed under every row it crosses.
    const rows = Array.from({ length: h }, () => []);
    const tolerance = 0.2 / Math.max(sx, sy);
    for (const curve of outline.poly) {
        const pg = new Polygon(curve.generatePolygon(tolerance));
        const n = pg.pointCount;
        if (n < 2)
            continue;
        let p = pg.getPoint(n - 1);
        let px = (p.x - box.x) * sx, py = (p.y - box.y) * sy;
        for (let i = 0; i < n; ++i) {
            const q = pg.getPoint(i);
            const qx = (q.x - box.x) * sx, qy = (q.y - box.y) * sy;
            if (py != qy) {
                const e = { x0: px, y0: py, x1: qx, y1: qy, dir: qy > py ? 1 : -1 };
                const r0 = Math.max(0, Math.floor(Math.min(py, qy))), r1 = Math.min(h - 1, Math.floor(Math.max(py, qy)));
                for (let r = r0; r <= r1; ++r)
                    rows[r].push(e);
            }
            px = qx;
            py = qy;
        }
    }
    const S = 4;
    const out = new Float32Array(w * h);
    for (let r = 0; r < h; ++r) {
        const edges = rows[r];
        if (edges.length == 0)
            continue;
        for (let k = 0; k < S; ++k) {
            const y = r + (k + 0.5) / S;
            const hits = [];
            for (const e of edges)
                if ((e.y0 <= y) != (e.y1 <= y))
                    hits.push({ x: e.x0 + (y - e.y0) * (e.x1 - e.x0) / (e.y1 - e.y0), dir: e.dir });
            hits.sort((a, b) => a.x - b.x);
            let wind = 0, start = 0;
            for (const hit of hits) {
                const wasInside = nonZero ? wind != 0 : (wind & 1) == 1;
                wind += hit.dir;
                const isInside = nonZero ? wind != 0 : (wind & 1) == 1;
                if (!wasInside && isInside)
                    start = hit.x;
                else if (wasInside && !isInside) {
                    const a = Math.max(0, start), b = Math.min(w, hit.x);
                    if (b <= a)
                        continue;
                    const ia = Math.floor(a), ib = Math.floor(b), row = r * w;
                    if (ia == ib)
                        out[row + ia] += (b - a) / S;
                    else {
                        out[row + ia] += (ia + 1 - a) / S;
                        for (let i = ia + 1; i < ib; ++i)
                            out[row + i] += 1 / S;
                        if (ib < w)
                            out[row + ib] += (b - ib) / S;
                    }
                }
            }
        }
    }
    for (let i = 0; i < w * h; ++i)
        out[i] = Math.min(1, out[i]);
    return out;
}

// The render's ink, art map and edge as the outline draws them, for clipped dots: ink outside the
// outline (a drop shadow, a glow, an outer stroke) is left out, so it can't lighten or darken the
// dots along the edge the clip cuts. Null when the outline can't be read.
function clippedArt(source) {
    try {
        const coverage = coverageFromOutline(source.outline, source.box, source.w, source.h);
        const n = source.w * source.h;
        const density = new Float32Array(n), mask = new Float32Array(n);
        for (let i = 0; i < n; ++i) {
            mask[i] = coverage[i] > 0 ? 1 : 0;
            density[i] = coverage[i] > 0 ? source.density[i] : 0;
        }
        return { density, mask, edge: coverage };
    }
    catch (err) {
        return null;
    }
}

// The command that adds the dots for `settings` ({cell, angle, gamma, minDot, canTouch, dropOut,
// pattern, clip, separate}, cell in document units, minDot and dropOut in percent, dropOut 0 for
// off, pattern one of PATTERNS) above the selection, named "Rosette halftone", as one undo step.
// With `clip` and an outline in `source.outline`, "Rosette halftone" is the clipping outline, with
// the dots inside it. Null when there are no dots to draw. Line and Circular draw lines instead of
// dots, and ignore canTouch and dropOut.
function dotsCommand(source, settings) {
    const { BlendMode } = require('affinity:common');
    const { SVG11 } = require('/colours.js');
    const { InsertionMode } = require('affinity:commands');
    const { AddChildNodesCommandBuilder, CompoundCommandBuilder, DocumentCommand } = require('/commands.js');
    const { FillDescriptor } = require('/fills.js');
    const { Curve, CurveBuilder, PolyCurve, Rectangle, WindingOrder } = require('/geometry.js');
    const { LineStyleDescriptor } = require('/linestyle.js');
    const { PolyCurveNodeDefinition } = require('/nodes.js');

    const box = source.box;
    // Across and down separately: the render rounds each side up to whole pixels.
    const pxPerUnitX = source.w / box.width, pxPerUnitY = source.h / box.height;
    const pxPerUnit = (pxPerUnitX + pxPerUnitY) / 2;
    const cellPx = settings.cell * pxPerUnit;
    // Clipped dots read the art as its outline draws it (source.clipped, from clippedArt).
    const clipping = settings.clip && source.outline != null;
    const art = clipping && source.clipped ? source.clipped : source;
    const lines = settings.pattern == "Line" || settings.pattern == "Circular";
    const opts = {
        cellPx,
        angleDeg: settings.angle,
        gamma: settings.gamma,
        minRadius: settings.minDot / 100,
        canTouch: settings.canTouch,
        dropOut: settings.dropOut / 100,
        mask: art.mask,
        edge: art.edge,
        euclidean: settings.pattern == "Euclidean",
        circular: settings.pattern == "Circular",
        reachEdges: clipping,
    };
    const dots = lines ? computeLines(art.density, source.w, source.h, opts) : computeDots(art.density, source.w, source.h, opts);
    if (dots.length == 0)
        return null;

    const ink = FillDescriptor.createSolid(SVG11.black, BlendMode.Normal);
    const none = FillDescriptor.createNone();
    const noLine = LineStyleDescriptor.createDefault(0);
    // Pixels to document units: the rendered pixels cover `box` exactly.
    const ellipse = (d) => {
        const x = box.x + d.x / pxPerUnitX, y = box.y + d.y / pxPerUnitY, r = d.r / pxPerUnit;
        return Curve.createEllipse(new Rectangle(x - r, y - r, 2 * r, 2 * r));
    };
    // A Euclidean cell's outline, from cell units along the turned screen grid to the document.
    const rad = settings.angle * Math.PI / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad), half = cellPx / 2;
    const euclidean = (d) => {
        const at = ([u, v]) => ({
            x: box.x + (d.x + (u * cosA - v * sinA) * half) / pxPerUnitX,
            y: box.y + (d.y + (u * sinA + v * cosA) * half) / pxPerUnitY,
        });
        const outline = euclideanOutline(d.c, d.corners ?? undefined);
        const curve = CurveBuilder.create().begin(at(outline.start));
        for (const s of outline.segments) {
            if (s.line)
                curve.lineTo(at(s.line));
            else
                curve.addBezier(at(s.c1), at(s.c2), at(s.end));
        }
        return curve.close().createCurve();
    };
    // A line's outlines, from pixels to the document.
    const lineCurves = (outlines) => outlines.map((points) => {
        const at = ([x, y]) => ({ x: box.x + x / pxPerUnitX, y: box.y + y / pxPerUnitY });
        const curve = CurveBuilder.create().begin(at(points[0]));
        for (let i = 1; i < points.length; ++i)
            curve.lineTo(at(points[i]));
        return curve.close().createCurve();
    });
    // The curves of one dot or line.
    const curves = lines ? lineCurves : settings.pattern == "Euclidean" ? (d) => [euclidean(d)] : (d) => [ellipse(d)];
    const command = CompoundCommandBuilder.create();
    // Clipping: an invisible copy of the object's outline goes in first, selected, and the dots go
    // inside it, which clips them to it. Dots on the edge are cut along the outline, as screentone
    // is cut along the drawn line, instead of poking out past it.
    const clip = settings.clip ? source.outline : null;
    const name = clip ? (lines ? "Halftone lines" : "Halftone dots") : "Rosette halftone";
    if (clip) {
        const def = PolyCurveNodeDefinition.create(clip.poly.clone(), none, none, noLine, none);
        def.userDescription = "Rosette halftone";
        const clipBuilder = AddChildNodesCommandBuilder.create();
        clipBuilder.addNode(def);
        command.addCommand(clipBuilder.createCommand(true));
        command.addCommand(DocumentCommand.createSetWindingMode(null, clip.winding));
    }
    const builder = AddChildNodesCommandBuilder.create();
    if (clip)
        builder.setInsertionMode(InsertionMode.Inside_AtBack);
    if (!settings.separate) {
        const poly = PolyCurve.create();
        for (const d of dots)
            for (const c of curves(d))
                poly.addCurve(c);
        const def = PolyCurveNodeDefinition.create(poly, ink, none, noLine, none);
        def.userDescription = name;
        builder.addNode(def);
        // Affinity fills a compound shape odd-even by default, which cuts a hole wherever two dots
        // overlap. Non-zero fills the overlaps, so dots that touch merge into solid ink, and
        // Euclidean cells that meet edge to edge fill as one, with no seam between them. A whole
        // ring's inner edge runs the other way round from its outer one, so it still cuts a hole.
        return command
            .addCommand(builder.createCommand(true))
            .addCommand(DocumentCommand.createSetWindingMode(null, WindingOrder.NonZero))
            .createCommand();
    }
    // Separate dots: add them selected, then group the selection and name the group.
    for (const d of dots) {
        const poly = PolyCurve.create();
        for (const c of curves(d))
            poly.addCurve(c);
        builder.addNode(PolyCurveNodeDefinition.create(poly, ink, none, noLine, none));
    }
    return command
        .addCommand(builder.createCommand(true))
        .addCommand(DocumentCommand.createGroupNodes(null))
        .addCommand(DocumentCommand.createSetDescription(null, name))
        .createCommand();
}

function main() {
    const { CompoundCommandBuilder, DocumentCommand } = require('/commands.js');
    const { Dialog, DialogResult } = require('/dialog.js');
    const { Document } = require('/document.js');
    const { Selection } = require('/selections.js');
    const { UnitType } = require('/units.js');

    const doc = Document.current;
    if (!doc) {
        alert("Rosette needs an open document.");
        return;
    }
    const nodes = doc.selection.nodes.toArray();
    if (nodes.length != 1) {
        alert("Select one object to halftone. To halftone several, group them first.");
        return;
    }
    const source = readPixels(nodes[0]);
    source.outline = readOutline(nodes[0]);
    source.clipped = source.outline ? clippedArt(source) : null;

    const dlg = Dialog.create(`Rosette Halftone v${VERSION}`);
    const col = dlg.addColumn();
    const screen = col.addGroup("Screen");
    const cell = screen.addUnitValueEditor("Cell size", UnitType.Pixel, doc.units, Math.max(2, source.box.width / 60), 1)
        .setNoMaxValue();
    const angle = screen.addUnitValueEditor("Angle", UnitType.Number, UnitType.Number, 45, -90, 90)
        .setPrecision(1);
    // Full width: four buttons are cramped beside the label column.
    const pattern = screen.addButtonSet("Pattern", PATTERNS, 0).setIsFullWidth(true);
    const tone = col.addGroup("Tone");
    const gamma = tone.addUnitValueEditor("Gamma", UnitType.Number, UnitType.Number, 1.5, 0.5, 4)
        .setPrecision(2).setShowPopupSlider(true);
    const minDot = tone.addUnitValueEditor("Minimum dot (%)", UnitType.Number, UnitType.Number, 0, 0, 100)
        .setPrecision(0).setShowPopupSlider(true);
    const canTouch = tone.addCheckBox("Dots can touch", false);
    const hybrid = tone.addCheckBox("Hybrid screening", false);
    const dropSize = tone.addUnitValueEditor("Drop-out size (%)", UnitType.Number, UnitType.Number, 25, 1, 100)
        .setPrecision(0).setShowPopupSlider(true);
    const output = col.addGroup("Output");
    const shape = output.addButtonSet("Dots as", ["One compound shape", "Separate dots"], 0);
    const clip = output.addCheckBox("Clip to object", source.outline != null);
    clip.isEnabled = source.outline != null;
    dlg.initialWidth = 380;

    // A check box that doesn't apply to the chosen pattern is unticked as well as grayed out, so it
    // doesn't look on, and gets its last setting back when it applies again. It is only set when
    // that changes, and `locked` is updated first, so if setting it sets off the update again, that
    // update changes nothing.
    const lockable = (box) => {
        let locked = false, saved = box.value;
        return (lock) => {
            if (lock != locked) {
                locked = lock;
                if (lock) {
                    saved = box.value;
                    box.value = false;
                }
                else
                    box.value = saved;
            }
            box.isEnabled = !lock;
        };
    };
    const lockTouch = lockable(canTouch), lockHybrid = lockable(hybrid);
    const update = (preview) => {
        const chosen = PATTERNS[pattern.selectedIndex];
        const lines = chosen == "Line" || chosen == "Circular";
        // Euclidean dots always touch: they meet as a checkerboard at 50%. Lines always can: at full
        // ink they are a whole cell wide. Hybrid screening drops dots, so lines have no use for it,
        // and rings have no angle.
        lockTouch(chosen != "Round");
        lockHybrid(lines);
        dropSize.isEnabled = !lines;
        angle.isEnabled = chosen != "Circular";
        const clipped = clip.value && source.outline != null;
        const cmd = dotsCommand(source, {
            cell: cell.value, angle: angle.value, gamma: gamma.value, minDot: minDot.value,
            canTouch: canTouch.value, dropOut: hybrid.value ? dropSize.value : 0,
            pattern: chosen, clip: clipped, separate: shape.selectedIndex == 1,
        });
        if (!cmd) {
            doc.clearPreviews();
            return false;
        }
        // Affinity outlines every curve of a selected object inside a clip, which buries the dots
        // under thousands of outlines, so the preview, and a clipped result, end with nothing
        // selected. Deselecting inside the same command keeps the result one undo step.
        if (preview || clipped)
            doc.executeCommand(CompoundCommandBuilder.create()
                .addCommand(cmd)
                .addCommand(DocumentCommand.createSetSelection(Selection.createEmpty(doc)))
                .createCommand(), preview);
        else
            doc.executeCommand(cmd);
        return true;
    };
    dlg.onControlValueChangedHandler = () => update(true);
    update(true);
    const result = dlg.runModal();
    doc.clearPreviews();
    if ((result?.value ?? result) == DialogResult.Ok.value && !update(false))
        alert("The object is all white or transparent, so there are no dots to draw.");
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
