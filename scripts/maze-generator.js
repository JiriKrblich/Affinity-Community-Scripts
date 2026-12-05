// @title Maze Generator
// @description Square and circular mazes with adjustable complexity, drawn as editable vector curves
// @author Claude
// @version 1.0.0

'use strict';

// Install: Window > General > Scripts, add a new script, paste this whole file,
// then open a document and run it. If objects are selected, the maze is centred
// on them; otherwise it is placed near the top-left of the spread.
//
// Output: one layer "Maze" containing
//   "Maze walls"  one stroked compound curve (all walls)
//   "Solution"    optional stroked path from start to exit
//   "Start"       small dot at the centre (circular mazes only)

const { BlendMode } = require('affinity:common');
const { SVG11 } = require('/colours.js');
const {
  AddChildNodesCommandBuilder,
  CompoundCommandBuilder,
  DocumentCommand
} = require('/commands.js');
const { Dialog, DialogResult } = require('/dialog.js');
const { Document } = require('/document.js');
const { FillDescriptor } = require('/fills.js');
const { Curve, CurveBuilder, PolyCurve, Rectangle, unionRects } = require('/geometry.js');
const { LineStyleDescriptor } = require('/linestyle.js');
const {
  ContainerNodeDefinition,
  PolyCurveNodeDefinition
} = require('/nodes.js');
const { UnitType } = require('/units.js');

const TAU = Math.PI * 2;

function isOk(result) {
  return (result?.value ?? result) == DialogResult.Ok.value;
}

// ---------------------------------------------------------------------------
//  Seeded random numbers (mulberry32) so a seed always gives the same maze
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  return {
    next,
    int,
    pick: (arr) => arr[int(arr.length)],
    shuffle: (arr) => {
      for (let i = arr.length - 1; i > 0; --i) {
        const j = int(i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    }
  };
}

// ---------------------------------------------------------------------------
//  Graphs: a maze is a spanning tree (plus optional loops) on a graph
// ---------------------------------------------------------------------------
class Graph {
  constructor(n) {
    this.n = n;
    this.adj = Array.from({ length: n }, () => []);
    this.pass = Array.from({ length: n }, () => new Set());
  }
  edge(a, b) { this.adj[a].push(b); this.adj[b].push(a); }
  link(a, b) { this.pass[a].add(b); this.pass[b].add(a); }
}

function squareGraph(rows, cols) {
  const g = new Graph(rows * cols);
  g.kind = 'square';
  g.rows = rows;
  g.cols = cols;
  for (let r = 0; r < rows; ++r)
    for (let c = 0; c < cols; ++c) {
      const i = r * cols + c;
      if (c + 1 < cols) g.edge(i, i + 1);
      if (r + 1 < rows) g.edge(i, i + cols);
    }
  g.start = 0;
  g.end = rows * cols - 1;
  return g;
}

// Ring 0 is one centre cell; outer rings are subdivided so cells stay squarish.
function polarGraph(rings) {
  const counts = [1];
  for (let i = 1; i < rings; ++i) {
    const ratio = Math.max(1, Math.round(TAU * i / counts[i - 1]));
    counts.push(counts[i - 1] * ratio);
  }
  const offsets = [0];
  for (let i = 0; i < rings - 1; ++i) offsets.push(offsets[i] + counts[i]);
  const g = new Graph(counts.reduce((a, b) => a + b, 0));
  g.kind = 'polar';
  g.rings = rings;
  g.counts = counts;
  g.offsets = offsets;
  g.ringOf = [];
  g.idxOf = [];
  for (let i = 0; i < rings; ++i)
    for (let j = 0; j < counts[i]; ++j) { g.ringOf.push(i); g.idxOf.push(j); }
  g.id = (i, j) => offsets[i] + j;
  for (let i = 1; i < rings; ++i) {
    const n = counts[i];
    const ratio = n / counts[i - 1];
    for (let j = 0; j < n; ++j) {
      const id = g.id(i, j);
      g.edge(id, g.id(i, (j + 1) % n));
      g.edge(id, g.id(i - 1, Math.floor(j / ratio)));
    }
  }
  g.start = 0;
  g.end = -1; // chosen after carving
  return g;
}

// ---------------------------------------------------------------------------
//  Generation algorithms
// ---------------------------------------------------------------------------
function backtracker(g, rng) {          // long winding corridors, few dead ends
  const seen = new Array(g.n).fill(false);
  const s = rng.int(g.n);
  seen[s] = true;
  const stack = [s];
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const opts = g.adj[cur].filter(n => !seen[n]);
    if (opts.length) {
      const nx = rng.pick(opts);
      g.link(cur, nx);
      seen[nx] = true;
      stack.push(nx);
    } else {
      stack.pop();
    }
  }
}

function prim(g, rng) {                 // branchy, many short dead ends
  const seen = new Array(g.n).fill(false);
  const s = rng.int(g.n);
  seen[s] = true;
  const frontier = g.adj[s].map(n => [s, n]);
  while (frontier.length) {
    const k = rng.int(frontier.length);
    [frontier[k], frontier[frontier.length - 1]] =
      [frontier[frontier.length - 1], frontier[k]];
    const [a, b] = frontier.pop();
    if (seen[b]) continue;
    g.link(a, b);
    seen[b] = true;
    for (const n of g.adj[b]) if (!seen[n]) frontier.push([b, n]);
  }
}

function kruskal(g, rng) {              // even texture, many small branches
  const parent = Array.from({ length: g.n }, (_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  const edges = [];
  for (let a = 0; a < g.n; ++a)
    for (const b of g.adj[a]) if (a < b) edges.push([a, b]);
  rng.shuffle(edges);
  for (const [a, b] of edges) {
    const ra = find(a), rb = find(b);
    if (ra !== rb) { parent[ra] = rb; g.link(a, b); }
  }
}

function wilson(g, rng) {               // unbiased: every maze equally likely
  const inTree = new Array(g.n).fill(false);
  inTree[rng.int(g.n)] = true;
  const order = rng.shuffle(Array.from({ length: g.n }, (_, i) => i));
  for (const first of order) {
    if (inTree[first]) continue;
    let path = [first];
    const pos = new Map([[first, 0]]);
    let cur = first;
    while (!inTree[cur]) {
      cur = rng.pick(g.adj[cur]);
      if (pos.has(cur)) {
        const idx = pos.get(cur);
        for (const x of path.slice(idx + 1)) pos.delete(x);
        path = path.slice(0, idx + 1);
      } else {
        pos.set(cur, path.length);
        path.push(cur);
      }
    }
    for (let i = 0; i + 1 < path.length; ++i) g.link(path[i], path[i + 1]);
    for (const x of path) inTree[x] = true;
  }
}

const ALGORITHMS = [backtracker, prim, kruskal, wilson];
const ALGORITHM_NAMES = ['Backtracker', 'Prim', 'Kruskal', 'Wilson'];

// Opens extra passages at a fraction p of the dead ends (creates loops).
function braid(g, rng, p) {
  if (p <= 0) return;
  const dead = [];
  for (let i = 0; i < g.n; ++i) if (g.pass[i].size === 1) dead.push(i);
  rng.shuffle(dead);
  for (const i of dead) {
    if (g.pass[i].size !== 1 || rng.next() >= p) continue;
    const cand = g.adj[i].filter(n => !g.pass[i].has(n));
    if (!cand.length) continue;
    const ends = cand.filter(n => g.pass[n].size === 1);
    g.link(i, rng.pick(ends.length ? ends : cand));
  }
}

function bfs(g, s) {
  const dist = new Array(g.n).fill(-1);
  const prev = new Array(g.n).fill(-1);
  dist[s] = 0;
  const q = [s];
  for (let h = 0; h < q.length; ++h) {
    const u = q[h];
    for (const v of g.pass[u])
      if (dist[v] < 0) { dist[v] = dist[u] + 1; prev[v] = u; q.push(v); }
  }
  return { dist, prev };
}

function buildMaze(o) {
  const rng = makeRng(o.seed);
  const g = o.circular ? polarGraph(o.rings) : squareGraph(o.rows, o.cols);
  ALGORITHMS[o.alg](g, rng);
  braid(g, rng, o.loops / 100);
  const { dist, prev } = bfs(g, g.start);
  if (o.circular) {
    let best = g.offsets[g.rings - 1];
    for (let i = best; i < g.n; ++i) if (dist[i] > dist[best]) best = i;
    g.end = best;
  }
  const path = [];
  for (let e = g.end; e !== -1; e = prev[e]) path.push(e);
  path.reverse();
  return { g, path };
}

// ---------------------------------------------------------------------------
//  Geometry: walls as line segments and arcs, in a local frame whose top-left
//  is (0,0). Translated into the spread when the curves are created.
// ---------------------------------------------------------------------------
function mergeSegments(segs) {
  const eps = 1e-6;
  const key = v => Math.round(v * 1000);
  const horiz = new Map(), vert = new Map();
  for (const [x1, y1, x2, y2] of segs) {
    if (Math.abs(y1 - y2) < eps) {
      const k = key(y1);
      if (!horiz.has(k)) horiz.set(k, { pos: y1, list: [] });
      horiz.get(k).list.push([Math.min(x1, x2), Math.max(x1, x2)]);
    } else {
      const k = key(x1);
      if (!vert.has(k)) vert.set(k, { pos: x1, list: [] });
      vert.get(k).list.push([Math.min(y1, y2), Math.max(y1, y2)]);
    }
  }
  const merge = (list) => {
    list.sort((a, b) => a[0] - b[0]);
    const res = [list[0].slice()];
    for (let i = 1; i < list.length; ++i) {
      const [a, b] = list[i];
      const last = res[res.length - 1];
      if (a <= last[1] + eps) last[1] = Math.max(last[1], b);
      else res.push([a, b]);
    }
    return res;
  };
  const out = [];
  for (const { pos, list } of horiz.values())
    for (const [a, b] of merge(list)) out.push([a, pos, b, pos]);
  for (const { pos, list } of vert.values())
    for (const [a, b] of merge(list)) out.push([pos, a, pos, b]);
  return out;
}

function squareScene(g, path, cs) {
  const { rows, cols } = g;
  const segs = [];
  for (let r = 0; r < rows; ++r)
    for (let c = 0; c < cols; ++c) {
      const i = r * cols + c;
      const x = c * cs, y = r * cs;
      if (r === 0 && i !== g.start) segs.push([x, y, x + cs, y]);
      if (c === 0) segs.push([x, y, x, y + cs]);
      if (c === cols - 1 || !g.pass[i].has(i + 1)) segs.push([x + cs, y, x + cs, y + cs]);
      if (r === rows - 1) {
        if (i !== g.end) segs.push([x, y + cs, x + cs, y + cs]);
      } else if (!g.pass[i].has(i + cols)) {
        segs.push([x, y + cs, x + cs, y + cs]);
      }
    }
  const sol = path.map(n => [((n % cols) + 0.5) * cs, (Math.floor(n / cols) + 0.5) * cs]);
  sol.unshift([sol[0][0], -0.5 * cs]);
  sol.push([sol[sol.length - 1][0], rows * cs + 0.5 * cs]);
  return {
    W: cols * cs, H: rows * cs,
    lines: mergeSegments(segs), arcs: [], dots: [], sol
  };
}

function polarScene(g, path, cs) {
  const R = g.rings;
  const cx = R * cs, cy = R * cs;
  const lines = [], arcs = [];
  for (let i = 1; i < R; ++i) {
    const n = g.counts[i];
    const ratio = n / g.counts[i - 1];
    const rIn = i * cs, rOut = (i + 1) * cs;
    const inward = [];
    for (let j = 0; j < n; ++j) {
      const id = g.id(i, j);
      const a0 = TAU * j / n, a1 = TAU * (j + 1) / n;
      if (!g.pass[id].has(g.id(i - 1, Math.floor(j / ratio)))) {
        const last = inward[inward.length - 1];
        if (last && a0 <= last[1] + 1e-9) last[1] = a1;
        else inward.push([a0, a1]);
      }
      if (!g.pass[id].has(g.id(i, (j + 1) % n)))
        lines.push([
          cx + rIn * Math.cos(a1), cy + rIn * Math.sin(a1),
          cx + rOut * Math.cos(a1), cy + rOut * Math.sin(a1)
        ]);
    }
    if (inward.length > 1 && inward[0][0] < 1e-9 && inward[inward.length - 1][1] > TAU - 1e-9) {
      inward[inward.length - 1][1] += inward[0][1];
      inward.shift();
    }
    for (const [a0, a1] of inward) arcs.push([cx, cy, rIn, a0, a1]);
  }
  // outer wall with the exit gap
  const n = g.counts[R - 1];
  const j = g.idxOf[g.end];
  arcs.push([cx, cy, R * cs, TAU * (j + 1) / n, TAU * j / n + TAU]);

  // solution path, interpolated in polar coordinates so it follows the rings
  const pol = path.map(nd => {
    const i = g.ringOf[nd];
    return i === 0 ? [0, null] : [(i + 0.5) * cs, TAU * (g.idxOf[nd] + 0.5) / g.counts[i]];
  });
  const sol = [[cx, cy]];
  for (let k = 1; k < pol.length; ++k) {
    const [r, t] = pol[k];
    let [r0, t0] = pol[k - 1];
    if (t0 === null) t0 = t;
    const d = ((t - t0 + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const steps = r0 === 0 ? 1 : 6;
    for (let s = 1; s <= steps; ++s) {
      const f = s / steps;
      const rr = r0 + (r - r0) * f, tt = t0 + d * f;
      sol.push([cx + rr * Math.cos(tt), cy + rr * Math.sin(tt)]);
    }
  }
  const [, tEnd] = pol[pol.length - 1];
  sol.push([cx + (R + 0.5) * cs * Math.cos(tEnd), cy + (R + 0.5) * cs * Math.sin(tEnd)]);

  return {
    W: 2 * R * cs, H: 2 * R * cs,
    lines, arcs, dots: [[cx, cy, cs * 0.35]], sol
  };
}

// ---------------------------------------------------------------------------
//  Scene -> Affinity curves and node definitions
// ---------------------------------------------------------------------------
function arcCurve(cx, cy, r, a0, a1) {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-9));
  const d = (a1 - a0) / n;
  const k = 4 / 3 * Math.tan(d / 4) * r;
  const b = CurveBuilder.create().beginXY(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
  for (let i = 0; i < n; ++i) {
    const s = a0 + d * i, e = s + d;
    b.addBezierXY(
      cx + r * Math.cos(s) - k * Math.sin(s), cy + r * Math.sin(s) + k * Math.cos(s),
      cx + r * Math.cos(e) + k * Math.sin(e), cy + r * Math.sin(e) - k * Math.cos(e),
      cx + r * Math.cos(e), cy + r * Math.sin(e));
  }
  return b.createCurve();
}

// A straight bezier segment has its control points on its end points.
function polylineCurve(pts, tx, ty) {
  const b = CurveBuilder.create().beginXY(pts[0][0] + tx, pts[0][1] + ty);
  for (let i = 1; i < pts.length; ++i) {
    const [px, py] = pts[i - 1], [x, y] = pts[i];
    b.addBezierXY(px + tx, py + ty, x + tx, y + ty, x + tx, y + ty);
  }
  return b.createCurve();
}

function strokeDef(curves, name, lineFill, weight) {
  const poly = PolyCurve.create();
  for (const c of curves) poly.addCurve(c);
  const def = PolyCurveNodeDefinition.create(
    poly,
    FillDescriptor.createNone(),
    lineFill,
    LineStyleDescriptor.createDefault(weight),
    FillDescriptor.createNone());
  def.userDescription = name;
  return def;
}

function dotDef(x, y, r, fill, name) {
  const poly = PolyCurve.create();
  poly.addCurve(Curve.createEllipse(new Rectangle(x - r, y - r, 2 * r, 2 * r)));
  const def = PolyCurveNodeDefinition.create(
    poly,
    fill,
    FillDescriptor.createNone(),
    LineStyleDescriptor.createDefault(0),
    FillDescriptor.createNone());
  def.userDescription = name;
  return def;
}

function namedColour(names, index, fallback) {
  return SVG11[names[index]] ?? fallback;
}

const WALL_COLOURS = ['black', 'navy', 'maroon', 'darkgreen'];
const SOLUTION_COLOURS = ['red', 'blue', 'orange'];

// ---------------------------------------------------------------------------
//  Options
// ---------------------------------------------------------------------------
const PRESETS = [
  null, // Custom
  { cols: 10, rows: 10, rings: 5,  alg: 0, loops: 0 },   // Easy
  { cols: 20, rows: 20, rings: 10, alg: 2, loops: 0 },   // Medium
  { cols: 35, rows: 35, rings: 18, alg: 1, loops: 0 },   // Hard
  { cols: 60, rows: 60, rings: 30, alg: 3, loops: 0 }    // Expert
];

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));

function readOptions(dlg) {
  const base = PRESETS[dlg.preset.selectedIndex] ?? {
    cols: dlg.cols.value,
    rows: dlg.rows.value,
    rings: dlg.rings.value,
    alg: dlg.alg.selectedIndex,
    loops: dlg.loops.value
  };
  return {
    circular: dlg.shape.selectedIndex === 1,
    cols: clampInt(base.cols, 2, 150),
    rows: clampInt(base.rows, 2, 150),
    rings: clampInt(base.rings, 2, 70),
    alg: base.alg,
    loops: clampInt(base.loops, 0, 100),
    seed: clampInt(dlg.seed.value, 0, 999999),
    cell: Math.max(2, dlg.cell.value),
    weight: dlg.weight.value,
    wallColour: dlg.wallColour.selectedIndex,
    solutionColour: dlg.solutionColour.selectedIndex,
    showSolution: dlg.showSolution.value
  };
}

// Regenerating a big maze on every colour tweak would be slow, so keep the last one.
let cache = { key: null, maze: null };
function getMaze(o) {
  const key = [o.circular, o.cols, o.rows, o.rings, o.alg, o.loops, o.seed].join('|');
  if (cache.key !== key) cache = { key, maze: buildMaze(o) };
  return cache.maze;
}

// ---------------------------------------------------------------------------
//  Command
// ---------------------------------------------------------------------------
function createMazeCommand(o, centre) {
  const { g, path } = getMaze(o);
  const cs = o.cell;
  const sc = o.circular ? polarScene(g, path, cs) : squareScene(g, path, cs);

  const tx = centre ? centre.x - sc.W / 2 : cs;
  const ty = centre ? centre.y - sc.H / 2 : cs;

  const wallFill = FillDescriptor.createSolid(
    namedColour(WALL_COLOURS, o.wallColour, SVG11.black), BlendMode.Normal);
  const solFill = FillDescriptor.createSolid(
    namedColour(SOLUTION_COLOURS, o.solutionColour, SVG11.red), BlendMode.Normal);

  const curves = [];
  for (const [x1, y1, x2, y2] of sc.lines)
    curves.push(Curve.createLineXY(x1 + tx, y1 + ty, x2 + tx, y2 + ty));
  for (const [cx, cy, r, a0, a1] of sc.arcs)
    curves.push(arcCurve(cx + tx, cy + ty, r, a0, a1));

  const defs = [strokeDef(curves, 'Maze walls', wallFill, o.weight)];
  for (const [x, y, r] of sc.dots)
    defs.push(dotDef(x + tx, y + ty, r, wallFill, 'Start'));
  if (o.showSolution)
    defs.push(strokeDef(
      [polylineCurve(sc.sol, tx, ty)], 'Solution', solFill, Math.max(o.weight, cs * 0.3)));

  // Add a layer and select it, then add the nodes with no insertion target so
  // they land in the current selection (the layer). One compound = one undo.
  const layerBuilder = AddChildNodesCommandBuilder.create();
  layerBuilder.addNode(ContainerNodeDefinition.create('Maze'));
  const nodesBuilder = AddChildNodesCommandBuilder.create();
  for (const def of defs) nodesBuilder.addNode(def);
  return CompoundCommandBuilder.create()
    .addCommand(layerBuilder.createCommand(true))
    .addCommand(nodesBuilder.createCommand(false))
    .createCommand();
}

// ---------------------------------------------------------------------------
//  Dialog
// ---------------------------------------------------------------------------
function buildDialog(doc, seed) {
  const pt = doc.dpi / 72;
  const dlg = Dialog.create('Maze Generator');
  const col = dlg.addColumn();

  const maze = col.addGroup('Maze');
  dlg.shape = maze.addButtonSet('Shape', ['Square', 'Circular'], 0);
  dlg.preset = maze.addButtonSet('Complexity', ['Custom', 'Easy', 'Medium', 'Hard', 'Expert'], 0);
  dlg.cols = maze.addUnitValueEditor(
    'Columns', UnitType.Number, UnitType.Number, 20, 2, 150).setPrecision(0);
  dlg.rows = maze.addUnitValueEditor(
    'Rows', UnitType.Number, UnitType.Number, 20, 2, 150).setPrecision(0);
  dlg.rings = maze.addUnitValueEditor(
    'Rings', UnitType.Number, UnitType.Number, 10, 2, 70).setPrecision(0);
  dlg.alg = maze.addButtonSet('Algorithm', ALGORITHM_NAMES, 2);
  dlg.loops = maze.addUnitValueEditor(
    'Loops (%)', UnitType.Number, UnitType.Number, 0, 0, 100).setPrecision(0);
  dlg.seed = maze.addUnitValueEditor(
    'Seed', UnitType.Number, UnitType.Number, seed, 0, 999999).setPrecision(0);

  const look = col.addGroup('Appearance');
  dlg.cell = look.addUnitValueEditor(
    'Cell size', UnitType.Pixel, doc.units, 12 * pt, 2).setNoMaxValue();
  dlg.weight = look.addUnitValueEditor(
    'Wall weight', UnitType.Pixel, UnitType.Point, 1.5 * pt, 0).setNoMaxValue().setPrecision(2);
  dlg.wallColour = look.addButtonSet('Wall colour', ['Black', 'Navy', 'Maroon', 'Green'], 0);
  dlg.showSolution = look.addSwitch('Show solution', false);
  dlg.solutionColour = look.addButtonSet('Solution colour', ['Red', 'Blue', 'Orange'], 0);

  const opts = col.addGroup('Options');
  dlg.live = opts.addSwitch('Live preview (turn off for big mazes)', true);

  dlg.initialWidth = 440;
  return dlg;
}

// Size controls only apply to the chosen shape, and a preset overrides them all.
function syncEnabled(dlg) {
  const circular = dlg.shape.selectedIndex === 1;
  const custom = dlg.preset.selectedIndex === 0;
  dlg.cols.isEnabled = custom && !circular;
  dlg.rows.isEnabled = custom && !circular;
  dlg.rings.isEnabled = custom && circular;
  dlg.alg.isEnabled = custom;
  dlg.loops.isEnabled = custom;
  dlg.solutionColour.isEnabled = dlg.showSolution.value;
}

function main() {
  const doc = Document.current;
  if (!doc) {
    alert('This script requires an open document');
    return;
  }

  // Centre on the current selection, if any.
  let centre = null;
  const nodes = doc.selection.nodes.toArray();
  if (nodes.length > 0) {
    const rc = nodes.map(n => n.getSpreadVisibleBox()).reduce((a, b) => unionRects(a, b));
    centre = { x: rc.x + rc.width / 2, y: rc.y + rc.height / 2 };
  }

  const dlg = buildDialog(doc, Math.floor(Math.random() * 1000000));

  const update = (preview) => {
    const cmd = createMazeCommand(readOptions(dlg), centre);
    doc.executeCommand(cmd, preview);
  };

  dlg.onControlValueChangedHandler = () => {
    syncEnabled(dlg);
    if (dlg.live.value) update(true);
    else doc.clearPreviews();
  };

  syncEnabled(dlg);
  update(true);
  if (isOk(dlg.runModal()))
    update(false);
  doc.clearPreviews();
}

main();
