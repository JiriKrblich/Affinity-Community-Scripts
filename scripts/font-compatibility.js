// name: Font Compatibility
// version: 1.0.0
// author: JiriKrblich
// description: Match x-height and sample width across installed typefaces while preserving local text styling.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    { UnitType } = require('/units');
  const {
    DocumentCommand: C,
    CompoundCommandBuilder: Batch,
    AddChildNodesCommandBuilder: Add,
  } = require('/commands');
  const { Selection } = require('/selections'),
    { Rectangle } = require('/geometry');
  const title = 'Font Compatibility',
    doc = Document.current;
  const fail = (message) => {
    throw Error(message);
  };
  function num(g, label, v, min, max) {
    const field = g.addUnitValueEditor(label, UnitType.Number, UnitType.Number, v, min, max);
    field.showPopupSlider = true;
    return field;
  }
  function note(g, text) {
    const t = g.addStaticText('', text);
    t.isFullWidth = true;
    return t;
  }
  function box(n) {
    const b = n.getSpreadBaseBox(false);
    return { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
  }
  function main() {
    if (!doc) fail('Open a document first.');
    const spread = doc.currentSpread,
      sel = doc.selection;
    const nodes = Array.from({ length: sel.length }, (_, i) => sel.at(i).node);
    const dlg = Dialog.create(title);
    dlg.initialWidth = 470;
    const column = dlg.addColumn(),
      g = column.addGroup('Settings');
    const ok = () => dlg.runModal().value === DialogResult.Ok.value;
    const { Font } = require('/fonts'),
      { StoryDelta, FontField, GlyphAttDoubleType } = require('/storydelta');
    const { TextSelection } = require('/selections');
    if (!nodes.length || nodes.some((n) => !n.storyInterface || n.isLocked))
      fail('Select editable text frames or artistic text.');
    const runs = [],
      families = new Set();
    for (let j = 0; j < nodes.length; j++) {
      const n = nodes[j],
        si = n.storyInterface,
        r = si.storyRange,
        story = si.story,
        item = sel.at(j),
        ranges = [];
      for (let i = 0; i < item.subSelectionCount; i++)
        for (const p of item.getSubSelection(i).ranges || []) if (p.end > p.begin) ranges.push(p);
      if (!ranges.length) ranges.push({ begin: r.begin, end: r.end });
      for (const p of ranges) {
        const stop = r.begin + Array.from(story.getText(r.begin, r.end - r.begin)).length;
        const text = story.getText(p.begin, p.end - p.begin);
        if (text.includes('<FillerText>')) fail('Expand dynamic filler text first.');
        let run;
        for (let i = p.begin; i < Math.min(p.end, r.end); i++) {
          const ch = story.getGlyph(i);
          if (!ch.isCharGlyph || i >= stop) {
            run = null;
            continue;
          }
          const a = story.getGlyphAtts(i),
            font = a.font,
            key = [font.postscriptName, a.height, a.scaleX].join('|');
          if (!run || run.key !== key) {
            run = { n, key, font, height: a.height, sx: a.scaleX, begin: i, end: i + 1 };
            runs.push(run);
            families.add(font.familyName);
          } else run.end = i + 1;
        }
      }
    }
    if (!runs.length || runs.length > 800) fail('Select live text with 1–800 style runs.');
    const available = [
      ...new Set(Font.all.map((f) => f.familyName).filter((f) => f && !f.startsWith('.'))),
    ].sort();
    const source = g.addComboBox('Replace family', [...families], 0);
    const first = ['Georgia', 'Arial', 'Helvetica'].find(
      (n) => available.includes(n) && !families.has(n),
    );
    const target = g.addComboBox('Installed family', available, Math.max(0, available.indexOf(first)));
    const ref = g.addComboBox('Match height', ['Lowercase x', 'Capital H', 'Keep point size'], 0);
    const limit = num(g, 'Width correction limit (%)', 12, 0, 35);
    note(
      g,
      'Next: compare faces and preview. Local size, weight and italic requests are matched per run.',
    );
    if (!ok()) return;
    const family = available[target.selectedIndex],
      from = [...families][source.selectedIndex];
    if (family === from) fail('Pick a different target family.');
    const chosen = runs.filter((r) => r.font.familyName === from);
    const pairs = new Map();
    for (const run of chosen) {
      const key = run.font.postscriptName;
      if (!pairs.has(key)) {
        const font = Font.create(family, run.font.weight, run.font.isItalic, run.font.width);
        if (!font.isValid || font.familyName !== family) fail('No match for ' + family);
        pairs.set(key, { old: run.font, font, words: [] });
      }
      run.pair = pairs.get(key);
      if (run.pair.words.length < 12)
        run.pair.words.push(
          run.n.storyInterface.story.getText(run.begin, Math.min(run.end - run.begin, 60)),
        );
    }
    // Use an isolated document so measurements never enter the artwork history.
    const scratch = Document.create(require('/document').NewDocumentOptions.createDefault());
    try {
      function measure(font, text) {
        const sb = require('/storybuilder').StoryBuilder.create();
        sb.setToArtisticTextDefaultStyle(scratch.dpi, scratch.format);
        const att = sb.glyphAtts.clone();
        att.font = font;
        att.height = 80;
        sb.setGlyphAtts(att);
        sb.addText(text);
        const b = Add.create();
        b.setInsertionTarget(scratch.currentSpread);
        b.addNode(require('/nodes').ArtTextNodeDefinition.createFromStoryBuilder({ x: 20, y: 120 }, sb));
        const cmd = b.createCommand(true);
        scratch.executeCommand(cmd);
        return box(cmd.newNodes[0]);
      }
      for (const p of pairs.values()) {
        const sample = p.words.join(' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Hamburgefonts';
        const symbol = ref.selectedIndex ? 'H' : 'x';
        p.size = ref.selectedIndex === 2 ? 1 : measure(p.old, symbol).h / measure(p.font, symbol).h;
        p.width = measure(p.old, sample).w / (measure(p.font, sample).w * p.size);
        if (!(p.size > 0 && p.size < 4 && p.width > 0 && isFinite(p.width)))
          fail('The selected fonts could not be measured.');
      }
    } finally {
      scratch.close();
    }
    if (!Document.current.currentSpread.isSameNode(spread)) fail('Return to the original document.');
    const review = Dialog.create(title + ' · Compare'),
      panel = review.addColumn().addGroup(from + ' → ' + family);
    for (const p of [...pairs.values()].slice(0, 5))
      note(
        panel,
        p.old.postscriptName +
          ' → ' +
          p.font.postscriptName +
          '\nSize ' +
          (100 * p.size).toFixed(1) +
          '% · Ideal width ' +
          (100 * p.width).toFixed(1) +
          '%',
      );
    const adapt = num(panel, 'Height match (%)', 100, 0, 100),
      correct = panel.addSwitch('Compensate width', true);
    const live = panel.addSwitch('Live preview', true);
    function plan() {
      const b = Batch.create();
      for (const r of chosen) {
        const p = r.pair,
          scale = 1 + ((p.size - 1) * adapt.value) / 100,
          cap = limit.value / 100;
        const width = Math.max(1 - cap, Math.min(1 + cap, (p.width * p.size) / scale));
        const range = Selection.create(doc, r.n);
        range.addSubSelectionForNode(r.n, TextSelection.create([{ begin: r.begin, end: r.end }]));
        const deltas = [
          StoryDelta.createFont(FontField.FamilyName.value, p.font),
          StoryDelta.createGlyphDouble(GlyphAttDoubleType.Height, r.height * scale),
        ];
        if (correct.value)
          deltas.push(StoryDelta.createGlyphDouble(GlyphAttDoubleType.ScaleX, r.sx * width));
        for (const delta of deltas) b.addCommand(C.createFormatText(range, delta));
      }
      return b.createCommand();
    }
    let shown = false;
    function clear() {
      if (shown) doc.executeCommand(C.createClearPreviews());
      shown = false;
    }
    function refresh() {
      clear();
      if (live.value) {
        shown = true;
        doc.executeCommand(plan(), true);
      }
    }
    for (const f of [adapt, correct, live]) f.onValueChangedHandler = refresh;
    let apply = false;
    try {
      refresh();
      apply = review.runModal().value === DialogResult.Ok.value;
    } finally {
      clear();
    }
    if (apply) doc.executeCommand(plan());
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
