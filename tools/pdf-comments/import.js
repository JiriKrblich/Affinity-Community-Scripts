// name: PDF Review Import
// version: 1.1.1
// author: JiriKrblich
// description: Import PDF comments, track review status and update editable layers on pages and artboards.
'use strict';
(function () {
  // PDF_CORE
  const title = 'PDF Review Import';
  function fail(message) {
    throw Error(message);
  }
  const clean = (s) =>
    String(s || '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .trim();
  function extract(bytes) {
    if (!bytes.length || bytes.length > 67108864) fail('Choose a PDF up to 64 MiB.');
    if (!String.fromCharCode(...bytes.slice(0, 1024)).includes('%PDF-')) fail('Select a PDF file.');
    const ctx = pdfCore.Parser.forBytesWithOptions(bytes, Infinity, true).parseDocument();
    if (ctx.trailerInfo.Encrypt) fail('Open an unencrypted review copy.');
    const get = (o, key) => o?.lookup?.(pdfCore.Name.of(key));
    const text = (o, k) => clean(get(o, k)?.decodeText?.());
    const list = (a) => a?.asArray?.().map((v) => ctx.lookup(v)) || [];
    const nums = (a) => list(a).map((v) => v?.asNumber?.());
    function box(raw) {
      if (raw.length !== 4 || !raw.every(Number.isFinite)) return null;
      const [x, y, u, v] = raw;
      return [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)];
    }
    const seen = new Set(),
      pages = [];
    let skipped = 0,
      total = 0,
      points = 0,
      characters = 0;
    function page(node, inherited, depth) {
      if (!node || depth > 64 || seen.has(node) || seen.size > 10000)
        fail('Invalid or excessively deep PDF page tree.');
      seen.add(node);
      const opts = { ...inherited };
      for (const k of ['MediaBox', 'CropBox', 'Rotate']) opts[k] = get(node, k) || opts[k];
      const kids = get(node, 'Kids');
      if (kids) {
        for (const kid of list(kids)) page(kid, opts, depth + 1);
        return;
      }
      const media = box(nums(opts.MediaBox)),
        crop = box(nums(opts.CropBox)) || media;
      const rotation = (((opts.Rotate?.asNumber?.() || 0) % 360) + 360) % 360;
      if (!media || !crop || rotation % 90) fail('Unsupported page geometry.');
      const x = Math.max(media[0], crop[0]),
        y = Math.max(media[1], crop[1]);
      const w = Math.min(media[2], crop[2]) - x,
        h = Math.min(media[3], crop[3]) - y;
      if (!(w > 0 && h > 0)) fail('Invalid PDF crop box.');
      function point(X, Y) {
        const u = (X - x) / w,
          v = (Y - y) / h;
        return [
          [u, 1 - v],
          [v, u],
          [1 - u, v],
          [1 - v, 1 - u],
        ][rotation / 90];
      }
      const result = { index: pages.length, ratio: rotation % 180 ? h / w : w / h, notes: [] };
      pages.push(result);
      const entries = new Map();
      for (const a of list(get(node, 'Annots'))) {
        const kind = text(a, 'Subtype');
        if (['Link', 'Popup', 'Widget'].includes(kind)) continue;
        if (
          ![
            'Text',
            'FreeText',
            'Highlight',
            'Underline',
            'Squiggly',
            'StrikeOut',
            'Caret',
            'Stamp',
            'Square',
            'Circle',
            'Ink',
            'Line',
            'Polygon',
            'PolyLine',
            'Redact',
            'FileAttachment',
          ].includes(kind)
        ) {
          skipped++;
          continue;
        }
        if (++total > 1500) fail('Import at most 1,500 annotations at once.');
        const contents =
          text(a, 'Contents') ||
          text(a, 'RC')
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        characters += contents.length + text(a, 'T').length;
        if (characters > 500000) fail('Import fewer comments at once.');
        if (contents.length > 12000) fail('One comment exceeds 12,000 characters.');
        const rect = box(nums(get(a, 'Rect'))),
          parent = get(a, 'IRT');
        const author = text(a, 'T') || 'Reviewer';
        const note = { uid: text(a, 'NM'), kind, author, contents, parent, rect, marks: [], replies: [] };
        const quad = nums(get(a, 'QuadPoints'));
        for (let i = 0; i + 7 < quad.length; i += 8) {
          const q = quad.slice(i, i + 8);
          if (q.every(Number.isFinite)) note.marks.push([0, 2, 6, 4].map((j) => point(q[j], q[j + 1])));
        }
        const paths = kind === 'Ink' ? list(get(a, 'InkList')) : [get(a, kind === 'Line' ? 'L' : 'Vertices')];
        for (const path of paths) {
          const values = nums(path);
          if (values.length >= 4 && values.length % 2 === 0 && values.every(Number.isFinite)) {
            const pts = [];
            for (let i = 0; i < values.length; i += 2) pts.push(point(values[i], values[i + 1]));
            note.marks.push(pts);
          }
        }
        points += note.marks.reduce((sum, m) => sum + m.length, 0);
        if (points > 100000) fail('Too many annotation points.');
        if (rect) {
          const [l, b, r, t] = rect;
          note.pin = point((l + r) / 2, (b + t) / 2);
          if (
            !note.marks.length &&
            [
              'FreeText',
              'Highlight',
              'Underline',
              'StrikeOut',
              'Squiggly',
              'Circle',
              'Square',
              'Redact',
            ].includes(kind)
          )
            note.marks.push([point(l, t), point(r, t), point(r, b), point(l, b)]);
        }
        entries.set(a, note);
      }
      for (const n of entries.values()) {
        let root = n;
        const chain = new Set([n]);
        while (entries.has(root.parent) && !chain.has(entries.get(root.parent))) {
          root = entries.get(root.parent);
          chain.add(root);
        }
        if (root !== n && root.pin) {
          root.replies.push({ author: n.author, contents: n.contents });
          continue;
        }
        if (!n.pin) n.pin = n.marks[0]?.[0];
        if (!n.pin || n.pin.some((v) => !Number.isFinite(v) || v < -0.03 || v > 1.03)) {
          skipped++;
          continue;
        }
        result.notes.push(n);
      }
      for (const n of result.notes) delete n.parent;
    }
    page(get(ctx.lookup(ctx.trailerInfo.Root), 'Pages'), {}, 0);
    return { pages, skipped };
  }
  function targets(doc) {
    const out = [];
    for (const spread of doc.spreads) {
      if (spread.artboardCount) {
        for (const board of spread.artboards)
          out.push({
            node: board.node,
            box: board.spreadBaseBox,
            label: board.description || 'Artboard',
            board: true,
          });
      } else {
        const box = spread.baseBox,
          count = spread.pageCount || 1,
          vertical = spread.isVerticalPageStack;
        const width = box.width / (vertical ? 1 : count),
          height = box.height / (vertical ? count : 1);
        for (let i = 0; i < count; i++)
          out.push({
            node: spread,
            label: 'Page ' + (spread.firstPageIndex + i + 1),
            box: {
              x: box.x + (vertical ? 0 : i * width),
              y: box.y + (vertical ? i * height : 0),
              width,
              height,
            },
          });
      }
    }
    return out;
  }
  const states = ['Open', 'In Progress', 'Resolved'];
  const flat = (s) => clean(s).replace(/\s+/g, ' ');
  const keyText = (s) => flat(s).split('↳')[0].replace(/\s/g, '');
  function scan(options) {
    const rows = [],
      visited = [];
    for (const t of options) {
      if (visited.some((v) => v.isSameNode(t.node))) continue;
      visited.push(t.node);
      const candidates = options.filter((p) => p.node.isSameNode(t.node));
      for (const root of t.node.children) {
        const header = /^PDF Review · (.+) · (\d+)$/.exec(root.userDescription);
        if (!header || !root.isContainerNode) continue;
        for (const layer of root.children) {
          const m = /^(?:\[(Open|In Progress|Resolved)\] )?(\d+) · (.+) · (\w+)$/.exec(layer.userDescription);
          if (!m || !layer.isContainerNode) continue;
          const nodes = Array.from(layer.children);
          const marker = nodes.find((x) => x.isShapeNode && x.userDescription === 'Marker ' + m[2]);
          const comment = nodes.find((x) => x.isArtTextNode && /^Comment \d+/.test(x.userDescription));
          if (!marker || !comment) continue;
          const box = marker.spreadBaseBox,
            x = box.x + box.width / 2,
            y = box.y + box.height / 2;
          const target =
            candidates.find(
              ({ box: b }) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height,
            ) || t;
          const number = nodes.find(
            (v) => v.isArtTextNode && v.userDescription.startsWith('Number ' + m[2] + ' · '),
          );
          const uid = number?.userDescription.slice(('Number ' + m[2] + ' · ').length) || '';
          const body = flat(comment.storyInterface.story.getText());
          const prefix = m[3] + ' — ' + m[4];
          rows.push({
            source: header[1],
            page: +header[2],
            id: m[2],
            author: m[3],
            kind: m[4],
            state: m[1] || states[0],
            body: body.startsWith(prefix) ? body.slice(prefix.length).trim() : body,
            uid,
            root,
            layer,
            marker,
            target,
            pin: [(x - target.box.x) / target.box.width, (y - target.box.y) / target.box.height],
          });
        }
      }
    }
    return rows;
  }
  function activate(doc, target) {
    const spread = target.board ? target.node.spread : target.node;
    if (!doc.currentSpread.isSameNode(spread))
      doc.executeCommand(require('/commands').DocumentCommand.createSetCurrentSpread(spread));
  }
  function status(doc, row, value) {
    const { DocumentCommand: C, CompoundCommandBuilder: Batch } = require('/commands');
    if (!states.includes(value) || row.layer.isLocked || row.root.isLocked || row.target.node.isLocked)
      fail('Unlock the review layer first.');
    activate(doc, row.target);
    const b = Batch.create();
    b.addCommand(
      C.createSetDescription(
        row.layer.selfSelection,
        '[' + value + '] ' + row.id + ' · ' + row.author + ' · ' + row.kind,
      ),
    );
    if (row.layer.isVisible !== (value !== 'Resolved'))
      b.addCommand(C.createSetVisibility(row.layer.selfSelection, value !== 'Resolved'));
    doc.executeCommand(b.createCommand());
    row.state = value;
  }
  function focus(doc, row) {
    const C = require('/commands').DocumentCommand;
    if (row.layer.isLocked || row.root.isLocked || row.target.node.isLocked)
      fail('Unlock the review layer first.');
    activate(doc, row.target);
    for (const v of [row.root, row.layer, row.marker])
      if (!v.isVisible) doc.executeCommand(C.createSetVisibility(v.selfSelection, true));
    doc.selection = [row.marker];
  }
  // Prefer PDF annotation names. A fallback match must be unambiguous in both directions.
  function transfer(old, pages) {
    const fresh = pages.flatMap((page) => page.notes.map((n) => ({ n, page: page.index + 1 })));
    const taken = new Set();
    function match(predicate) {
      const available = old.filter((r) => !taken.has(r));
      const hits = new Map(),
        claimed = new Set();
      for (const entry of fresh) {
        if (entry.n.state) continue;
        const matches = available.filter((r) => predicate(r, entry.n, entry.page));
        if (matches.length !== 1) continue;
        const r = matches[0];
        if (claimed.has(r)) hits.delete(r);
        else hits.set(r, entry.n);
        claimed.add(r);
      }
      for (const [r, n] of hits) {
        n.state = r.state;
        taken.add(r);
      }
    }
    match((r, n) => n.uid && n.uid === r.uid && r.kind === n.kind);
    const similar = (r, n, page) =>
      r.page === page &&
      (!r.uid || !n.uid) &&
      r.author === flat(n.author).slice(0, 40) &&
      r.kind === n.kind &&
      keyText(r.body) === keyText(n.contents || n.kind);
    match(
      (r, n, page) => similar(r, n, page) && Math.hypot(n.pin[0] - r.pin[0], n.pin[1] - r.pin[1]) < 0.025,
    );
    match(similar);
    return taken.size;
  }
  function update(doc, config, source, rows) {
    const { DocumentCommand: C } = require('/commands');
    const pages = config.pairs.map(([p]) => p);
    const old = rows.filter((r) => r.source === source && pages.some((p) => p.index + 1 === r.page));
    const roots = [...new Set(old.map((r) => r.root))];
    if (roots.some((v) => v.isLocked || v.parent.isLocked)) fail('Unlock the old review layers first.');
    const kept = transfer(old, pages),
      pos = doc.history.position;
    try {
      const result = render(
        doc,
        { ...config, pairs: config.pairs.filter(([p]) => p.notes.length), repeat: true },
        source,
      );
      for (const root of roots) {
        activate(doc, old.find((r) => r.root === root).target);
        doc.executeCommand(C.createSetDescription(root.selfSelection, 'Archived · ' + root.userDescription));
        if (root.isVisible) doc.executeCommand(C.createSetVisibility(root.selfSelection, false));
      }
      return { ...result, kept, archived: roots.length };
    } catch (e) {
      if (doc.history.position > pos) doc.history.position = pos;
      throw e;
    }
  }
  function review(doc, options, rows) {
    const { Dialog, DialogResult } = require('/dialog');
    const ok = (d) => d.runModal().value === DialogResult.Ok.value;
    const authors = [...new Set(rows.map((r) => r.author))].sort(),
      sources = [...new Set(rows.map((r) => r.source))];
    const locations = options.filter((t) => rows.some((r) => r.target === t));
    const location = (t) => (t.board ? 'Artboard ' + (options.indexOf(t) + 1) + ' · ' : '') + t.label;
    const label = (r) => location(r.target) + '   /   #' + r.id + '   /   ' + r.author;
    const dlg = Dialog.create('Review Manager');
    dlg.initialWidth = 560;
    const g = dlg.addColumn().addGroup(rows.length + ' comments');
    g.addStaticText(
      '',
      states.map((v) => v + ' ' + rows.filter((r) => r.state === v).length).join('     ·     '),
    );
    const action = g.addComboBox(
      'Action',
      [
        'Review comments',
        'Update from revised PDF',
        'Import another PDF',
        'Hide review layers',
        'Show active comments',
      ],
      0,
    );
    const source = g.addComboBox('Review', ['All reviews', ...sources], sources.length === 1 ? 1 : 0);
    const author = g.addComboBox('Author', ['All authors', ...authors], 0);
    const target = g.addComboBox('Location', ['All pages and artboards', ...locations.map(location)], 0);
    const state = g.addComboBox('Status', ['All statuses', ...states], 0);
    const search = g.addTextBox('Search', '');
    function enable() {
      for (const c of [author, target, state, search]) c.isEnabled = action.selectedIndex === 0;
      source.isEnabled = action.selectedIndex !== 2;
    }
    action.onValueChangedHandler = enable;
    enable();
    if (!ok(dlg)) return null;
    const file = sources[source.selectedIndex - 1],
      kind = action.selectedIndex;
    if (kind === 2) return {};
    if (kind === 1) {
      if (!file) fail('Choose a single review to update.');
      return { file };
    }
    const selected = rows.filter((r) => !file || r.source === file);
    if (kind === 3 || kind === 4) {
      const { DocumentCommand: C } = require('/commands');
      const pos = doc.history.position,
        spread = doc.currentSpread;
      try {
        for (const root of new Set(selected.map((r) => r.root))) {
          const group = selected.filter((r) => r.root === root);
          activate(doc, group[0].target);
          if (root.isVisible !== (kind === 4))
            doc.executeCommand(C.createSetVisibility(root.selfSelection, kind === 4));
          if (kind === 4)
            for (const r of group)
              if (r.layer.isVisible !== (r.state !== 'Resolved'))
                doc.executeCommand(C.createSetVisibility(r.layer.selfSelection, r.state !== 'Resolved'));
        }
        if (!doc.currentSpread.isSameNode(spread)) doc.executeCommand(C.createSetCurrentSpread(spread));
      } catch (e) {
        if (doc.history.position > pos) doc.history.position = pos;
        throw e;
      }
      return null;
    }
    const query = flat(search.text).toLowerCase();
    const filtered = selected.filter(
      (r) =>
        (!author.selectedIndex || authors[author.selectedIndex - 1] === r.author) &&
        (!target.selectedIndex || locations[target.selectedIndex - 1] === r.target) &&
        (!state.selectedIndex || states[state.selectedIndex - 1] === r.state) &&
        (r.author + ' ' + r.kind + ' ' + r.body).toLowerCase().includes(query),
    );
    if (!filtered.length) fail('No comments match these filters.');
    let index = 0;
    while (true) {
      const d = Dialog.create('Review Manager');
      d.initialWidth = 620;
      const panel = d.addColumn().addGroup(filtered.length + ' matching comments');
      const pick = panel.addComboBox(
        'Comment',
        filtered.map((r) => r.state + ' · ' + label(r) + ' · ' + r.body.slice(0, 43)),
        index,
      );
      const info = panel.addStaticText('', ''),
        body = panel.addTextBox('Text', '');
      body.isMultiLine = true;
      body.rowSpan = 4;
      body.isEnabled = false;
      const next = panel.addComboBox('Status', states, 0);
      const done = panel.addComboBox(
        'On OK',
        ['Save and next', 'Save and close', 'Save and locate marker'],
        filtered.length === 1 ? 1 : 0,
      );
      const show = () => {
        const r = filtered[pick.selectedIndex];
        info.text = r.source.slice(0, 45) + ' · PDF ' + r.page + ' · ' + r.kind;
        body.text = r.body.replace(/↳ /g, '\n↳ ');
        next.selectedIndex = states.indexOf(r.state);
      };
      pick.onValueChangedHandler = show;
      show();
      panel.addStaticText(
        '',
        'Edit text in Layers. Locating a resolved marker reveals it until you hide it again.',
      );
      if (!ok(d)) return null;
      index = pick.selectedIndex;
      const row = filtered[index],
        value = states[next.selectedIndex];
      if (value !== row.state || (value === 'Resolved' && row.layer.isVisible)) status(doc, row, value);
      if (done.selectedIndex === 2) focus(doc, row);
      if (done.selectedIndex || ++index >= filtered.length) return null;
    }
  }

  function choose(data, options, previous = []) {
    const { Dialog, DialogResult } = require('/dialog');
    const pages = data.pages.filter((p) => p.notes.length || previous.some((r) => r.page === p.index + 1));
    if (!pages.length) fail('No supported PDF annotations found. Flattened marks have no comment data.');
    const boards = options.some((t) => t.board);
    const dlg = Dialog.create(title);
    dlg.initialWidth = 520;
    const g = dlg.addColumn().addGroup('Review layers');
    const count = pages.reduce((v, p) => v + p.notes.length, 0);
    g.addStaticText(
      '',
      count +
        ' comments on ' +
        pages.length +
        ' of ' +
        data.pages.length +
        ' PDF pages · ' +
        data.skipped +
        ' skipped',
    );
    const start = g.addComboBox(
      boards ? 'PDF page 1 starts at' : 'First target',
      options.map((t, i) => i + 1 + ' · ' + t.label),
      0,
    );
    const cards = g.addSwitch('Show editable comment cards', true);
    const marks = g.addSwitch('Draw highlights and markup', true);
    const repeat = previous.length
      ? { value: true }
      : g.addSwitch('Allow another copy of existing review layers', false);
    if (previous.length)
      g.addStaticText('', 'Mapped pages replace their review layers. Old layers are hidden as archives.');
    g.addStaticText('', 'Hide review layers before exporting or printing.');
    if (dlg.runModal().value !== DialogResult.Ok.value) return null;
    const pairs = [];
    for (let i = 0; i < pages.length; i += 8) {
      const confirm = Dialog.create('Map PDF pages');
      confirm.initialWidth = 540;
      const panel = confirm.addColumn().addGroup(boards ? 'Choose artboards' : 'Choose document pages');
      const labels = [
        'Skip',
        ...options.map(
          (t, j) =>
            j +
            1 +
            ' · ' +
            t.label +
            '  (' +
            Math.round(t.box.width) +
            ' × ' +
            Math.round(t.box.height) +
            ')',
        ),
      ];
      const controls = pages.slice(i, i + 8).map((p) => {
        const prior = previous.find((r) => r.page === p.index + 1);
        const j =
          prior && start.selectedIndex === 0 ? options.indexOf(prior.target) : start.selectedIndex + p.index;
        return [
          p,
          panel.addComboBox(
            'PDF ' +
              (p.index + 1) +
              ' · ' +
              p.notes.length +
              ' notes · ' +
              (p.ratio > 1 ? 'landscape' : 'portrait'),
            labels,
            p.notes.length && j < options.length ? j + 1 : 0,
          ),
        ];
      });
      panel.addStaticText(
        '',
        previous.length
          ? 'Mapping a page with no notes only archives its old review.'
          : 'Each PDF page is scaled to its target. Check order and orientation.',
      );
      if (confirm.runModal().value !== DialogResult.Ok.value) return null;
      for (const [p, c] of controls) if (c.selectedIndex > 0) pairs.push([p, options[c.selectedIndex - 1]]);
    }
    if (new Set(pairs.map((pair) => pair[1])).size !== pairs.length)
      fail('Choose a different target for each PDF page.');
    if (!pairs.length) return null;
    return { pairs, cards: cards.value, marks: marks.value, repeat: repeat.value };
  }
  function render(doc, config, filename) {
    const N = require('/nodes'),
      { AddChildNodesCommandBuilder: Add } = require('/commands');
    const { CurveBuilder, PolyCurve, Rectangle } = require('/geometry');
    const { ShapeEllipse, ShapeRectangle } = require('/shapes');
    const { LineStyleDescriptor } = require('/linestyle');
    const { StoryBuilder } = require('/storybuilder');
    const { Colour } = require('/colours'),
      { FillDescriptor } = require('/fills');
    const ink = (r, g, b, alpha = 255) => FillDescriptor.createSolid(Colour.createRGBA8({ r, g, b, alpha }));
    const navy = ink(29, 40, 65),
      paper = ink(255, 249, 217),
      gold = ink(255, 181, 54),
      red = ink(222, 66, 79);
    const before = doc.history.position;
    let imported = 0,
      replies = 0,
      duplicates = 0,
      compact = 0;
    function builder(parent) {
      const b = Add.create();
      b.setInsertionTarget(parent);
      return b;
    }
    function layer(parent, name) {
      const b = builder(parent);
      b.addNode(N.ContainerNodeDefinition.create(name));
      const cmd = b.createCommand(false);
      doc.executeCommand(cmd);
      const v = cmd.newNodes[0];
      if (!v || !v.parent.isSameNode(parent)) fail('Unable to create the review layer.');
      return v;
    }
    try {
      for (const [page, target] of config.pairs) {
        const { box, node } = target;
        if (!node || node.isLocked || !(box.width > 0 && box.height > 0))
          fail('Target is locked or unavailable.');
        const name = 'PDF Review · ' + filename + ' · ' + (page.index + 1);
        if (!config.repeat && Array.from(node.children).some((v) => v.userDescription === name)) {
          duplicates++;
          continue;
        }
        activate(doc, target);
        const root = layer(node, name);
        const unit = Math.min(box.width / 400, box.height / 520);
        const from = ([x, y]) => ({ x: box.x + x * box.width, y: box.y + y * box.height });
        let next = box.y + 6 * unit;
        const pins = page.notes.map((note) => from(note.pin)).sort((a, b) => a.y - b.y);
        for (const [index, n] of page.notes.entries()) {
          const id = String(index + 1);
          const body = [
            n.contents || n.kind,
            ...n.replies.map((r) => '↳ ' + r.author + ' — ' + r.contents),
          ].join('\n');
          const parent = layer(
            root,
            '[' + (n.state || 'Open') + '] ' + id + ' · ' + flat(n.author).slice(0, 40) + ' · ' + n.kind,
          );
          const b = builder(parent);
          function add(def, label) {
            def.userDescription = label;
            b.addNode(def);
          }
          function shape(x, y, w, h, paint, ellipse, label) {
            add(
              N.ShapeNodeDefinition.create(
                (ellipse ? ShapeEllipse : ShapeRectangle).create(),
                new Rectangle(x, y, w, h),
                paint,
              ),
              label,
            );
          }
          function text(x, y, lines, height, paint, label) {
            const sb = StoryBuilder.create();
            sb.setToArtisticTextDefaultStyle(doc.dpi, doc.format);
            const ga = sb.glyphAtts.clone();
            ga.height = height;
            ga.brushFill = paint;
            sb.setGlyphAtts(ga);
            lines.forEach((s, i) => {
              if (i) sb.addParagraphBreak();
              sb.addText(s);
            });
            add(N.ArtTextNodeDefinition.createFromStoryBuilder({ x, y }, sb), label);
          }
          if (config.marks)
            for (const mark of n.marks) {
              let pts = mark.map(from);
              const highlight = n.kind === 'Highlight';
              const closed =
                highlight || ['FreeText', 'Square', 'Circle', 'Polygon', 'Redact'].includes(n.kind);
              if (['Underline', 'StrikeOut', 'Squiggly'].includes(n.kind) && pts.length === 4) {
                const t = n.kind === 'StrikeOut' ? 0.5 : 1;
                const edge = (a, b) => ({ x: a.x * (1 - t) + b.x * t, y: a.y * (1 - t) + b.y * t });
                pts = [edge(pts[0], pts[3]), edge(pts[1], pts[2])];
              }
              if (pts.length < 2 || pts.some((p) => !Number.isFinite(p.x + p.y))) continue;
              const pc = PolyCurve.create(),
                curve = CurveBuilder.create();
              curve.begin(pts[0]);
              for (const pt of pts.slice(1)) curve.lineTo(pt);
              if (closed) curve.close();
              pc.addCurve(curve.createCurve());
              add(
                N.PolyCurveNodeDefinition.create(
                  pc,
                  highlight ? ink(255, 211, 0, 95) : FillDescriptor.createNone(),
                  highlight ? undefined : red,
                  highlight ? undefined : LineStyleDescriptor.createDefault(1.3 * unit),
                ),
                n.kind,
              );
            }
          const pt = from(n.pin),
            r = 8 * unit;
          const x = Math.max(box.x + r, Math.min(box.x + box.width - r, pt.x)),
            y = Math.max(box.y + r, Math.min(box.y + box.height - r, pt.y));
          shape(x - r, y - r, 2 * r, 2 * r, gold, true, 'Marker ' + id);
          text(
            x - 2.2 * unit * id.length,
            y + 2.7 * unit,
            [id],
            7.5 * unit,
            navy,
            'Number ' + id + (n.uid ? ' · ' + n.uid : ''),
          );
          const lines = [];
          for (const row of body.split(/\r\n?|\n/)) {
            let words = row.trim();
            while (words.length > 27) {
              const at = words.lastIndexOf(' ', 27),
                cut = at > 9 ? at : 27;
              lines.push(words.slice(0, cut));
              words = words.slice(cut).trimStart();
            }
            lines.push(words);
          }
          const width = 154 * unit,
            height = (23 + lines.length * 10.5) * unit;
          const tx = box.x + box.width - width - 6 * unit;
          // Keep the entire column clear of the numbered pins.
          if (config.cards)
            for (const p of pins) {
              if (p.x >= tx - r && next < p.y + r && next + height > p.y - r) next = p.y + r + 3 * unit;
            }
          const show = config.cards && next + height < box.y + box.height - 3 * unit;
          if (show) {
            shape(tx, next, width, height, paper, false, 'Card');
            text(
              tx + 6 * unit,
              next + 11 * unit,
              [id + ' · ' + n.author.slice(0, 23)],
              8 * unit,
              navy,
              n.author,
            );
            text(tx + 6 * unit, next + 22 * unit, lines, 7.5 * unit, navy, 'Comment ' + id);
            next += height + 5 * unit;
          } else {
            text(
              x,
              y,
              [n.author + ' — ' + n.kind, ...lines],
              8 * unit,
              navy,
              'Comment ' + id + ' · show to read',
            );
          }
          const cmd = b.createCommand(false);
          doc.executeCommand(cmd);
          if (!show) {
            const notes = cmd.newNodes;
            const last = Array.from(notes).find(
              (v) => v.isArtTextNode && v.userDescription.startsWith('Comment '),
            );
            if (!last) fail('Cannot create a hidden comment.');
            doc.executeCommand(
              require('/commands').DocumentCommand.createSetVisibility(last.selfSelection, false),
            );
            compact++;
          }
          if (n.state === 'Resolved')
            doc.executeCommand(
              require('/commands').DocumentCommand.createSetVisibility(parent.selfSelection, false),
            );
          imported++;
          replies += n.replies.length;
        }
      }
      return { imported, replies, duplicates, compact };
    } catch (e) {
      if (doc.history.position > before) doc.history.position = before;
      throw e;
    }
  }
  function chooseReadablePDF(app, File) {
    while (true) {
      const path = app.chooseFile();
      if (!path) return null;
      try {
        const file = File.create(path, 'rb');
        try {
          const length = file.length;
          if (!length || length > 67108864) fail('Select a nonempty PDF up to 64 MiB.');
          const buffer = require('/buffer').Buffer.create(length);
          file.read(buffer, length);
          return { path, buffer };
        } finally {
          file.close();
        }
      } catch (e) {
        if (!/PERMISSION_DENIED|permission denied|EACCES/i.test(String(e.message || e))) throw e;
        const retry = app.confirm(
          'Affinity cannot read this PDF in its current location.\n\n' +
            'Save a local copy on your Desktop and select that copy. Keep the same filename for existing reviews.\n\n' +
            'Choose a PDF again?',
          title,
        );
        if (!retry) return null;
      }
    }
  }
  function main() {
    const doc = require('/document').Document.current;
    if (!doc) fail('Open the Affinity document to review first.');
    const { app } = require('/application'),
      { File } = require('/fs');
    const options = targets(doc);
    if (!options.length) fail('No pages or artboards found.');
    const rows = scan(options);
    const mode = rows.length ? review(doc, options, rows) : {};
    if (!mode) return;
    const selected = chooseReadablePDF(app, File);
    if (!selected) return;
    const { path, buffer } = selected;
    const data = extract(new Uint8Array(buffer.buffer));
    const config = choose(
      data,
      options,
      rows.filter((r) => r.source === mode.file),
    );
    if (!config) return;
    const filename = String(path).split(/[\\/]/).pop();
    const result = mode.file ? update(doc, config, mode.file, rows) : render(doc, config, filename);
    app.alert(
      (mode.file
        ? result.kept + ' statuses carried over · ' + result.archived + ' review layers archived.\n'
        : '') +
        result.imported +
        ' comments · ' +
        result.replies +
        ' replies · ' +
        result.duplicates +
        ' existing layers skipped.\n' +
        result.compact +
        ' hidden comment texts. Toggle their visibility in Layers to read them.\nHide PDF Review layers before export.',
      title,
    );
  }
  // ENTRY_POINT
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
