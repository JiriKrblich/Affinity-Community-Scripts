// name: Hidden Image
// version: 1.0.0
// author: JiriKrblich
// description: Reveal an image through editable typography using local contrast and font weight.
'use strict';
(function () {
  const { Document } = require('/document');
  const { Dialog, DialogResult } = require('/dialog');
  const { Font, FontWeight } = require('/fonts');
  const { StoryBuilder } = require('/storybuilder');
  const { ShapeNodeDefinition, ArtTextNodeDefinition } = require('/nodes');
  const { Rectangle } = require('/geometry');
  const {
    DocumentCommand: C,
    CompoundCommandBuilder: Batch,
    AddChildNodesCommandBuilder: Add,
  } = require('/commands');
  const { UnitType } = require('/units');
  const { Colour } = require('/colours');
  const { FillDescriptor } = require('/fills');
  const title = 'Hidden Image',
    doc = Document.current;
  const fail = (message) => {
    throw Error(message);
  };
  const limit = (x) => Math.max(0, Math.min(1, x));
  function solid(rgb) {
    const [r, g, b] = rgb;
    return FillDescriptor.createSolid(Colour.createRGBA8({ r, g, b, alpha: 255 }));
  }
  // Downsample over each cell, not a single pixel. Fixed sample count keeps
  // slider work independent of the original photo resolution.
  function grid(pixels, w, h, cols, rows, flipX, flipY) {
    const cells = new Float32Array(cols * rows);
    const dx = Math.min(6, Math.ceil(w / cols)),
      dy = Math.min(6, Math.ceil(h / rows));
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        let sum = 0;
        for (let j = 0; j < dy; j++)
          for (let i = 0; i < dx; i++) {
            const x = Math.floor(((col + (i + 0.5) / dx) * w) / cols),
              y = Math.floor(((row + (j + 0.5) / dy) * h) / rows);
            const k = ((flipY ? h - y - 1 : y) * w + (flipX ? w - x - 1 : x)) * 4;
            const lum = (0.2126 * pixels[k] + 0.7152 * pixels[k + 1] + 0.0722 * pixels[k + 2]) / 255;
            sum += ((1 - lum) * pixels[k + 3]) / 255;
          }
        cells[row * cols + col] = sum / (dx * dy);
      }
    return cells;
  }
  function main() {
    if (!doc) fail('Open a document and select a pixel layer.');
    const selected = Array.from({ length: doc.selection.length }, (_, i) => doc.selection.at(i).node);
    const source = selected.find((n) => n.rasterInterface),
      text = selected.find((n) => n.storyInterface);
    if (!source || selected.length !== (text ? 2 : 1))
      fail(
        'Select one RGB/8 pixel layer, optionally with one text frame. Rasterize a copy of placed images first.',
      );
    const ri = source.rasterInterface,
      w = ri.width,
      h = ri.height,
      b = source.getSpreadBaseBox(false);
    if (!w || !h || !(b.width > 0 && b.height > 0) || w * h > 40000000)
      fail('Use a visible image of up to 40 megapixels.');
    if (String(ri.format) !== 'RGBA8') fail('Use an RGB/8 pixel layer.');
    const t = source.baseToSpreadTransform.data;
    if (Math.abs(t[1]) + Math.abs(t[3]) > 1e-6)
      fail('Rasterize a copy of the rotated or skewed layer first.');
    const buffer = ri.createCompatibleBuffer(true),
      pixels = new Uint8Array(buffer.buffer);
    if (pixels.length !== 4 * w * h) fail('Unexpected pixel format.');
    let original = '';
    if (text) {
      const si = text.storyInterface,
        r = si.storyRange;
      original = si.story.getText(r.begin, r.end - r.begin);
      if (original.includes('<FillerText>')) fail('Expand the filler text before using it.');
    }
    const installed = Font.all.filter((f) => f.isMonospaced && f.isNormal);
    const fonts = [
      'JetBrains Mono',
      'Menlo',
      'Consolas',
      'Courier New',
      'Liberation Mono',
      'DejaVu Sans Mono',
    ]
      .map((name) => installed.find((f) => f.familyName === name))
      .filter(Boolean);
    if (!fonts.length) fonts.push(Font.createDefaultMonospaced());
    const dlg = Dialog.create(title);
    dlg.initialWidth = 480;
    const column = dlg.addColumn(),
      content = column.addGroup('Text'),
      g = column.addGroup('Print');
    const input = content.addTextBox('Repeat', 'Read between the lines. A picture hides in every word.');
    input.isMultiLine = true;
    input.rowSpan = 3;
    const use = text ? content.addSwitch('Use selected text instead', true) : null;
    const font = content.addComboBox(
      'Monospaced type',
      fonts.map((f) => f.familyName),
      0,
    );
    const palettes = [
      [
        [255, 253, 247],
        [21, 24, 31],
      ],
      [
        [18, 22, 32],
        [215, 255, 162],
      ],
      [
        [241, 244, 255],
        [22, 52, 174],
      ],
      [
        [255, 255, 255],
        [0, 0, 0],
      ],
    ];
    const palette = g.addComboBox(
      'Paper and ink',
      ['Ivory / Charcoal', 'Night / Lime', 'Mist / Ultramarine', 'White / Black'],
      0,
    );
    function number(label, v, min, max) {
      const field = g.addUnitValueEditor(label, UnitType.Number, UnitType.Number, v, min, max);
      field.showPopupSlider = true;
      return field;
    }
    const columns = number('Characters per line', 90, 24, 220),
      spacing = number('Line height (%)', 110, 95, 160),
      contrast = number('Contrast (%)', 120, 25, 300),
      floor = number('Minimum ink (%)', 12, 0, 70);
    const invert = g.addSwitch('Invert tones', false),
      bold = g.addSwitch('Use heavier type in shadows', true);
    const view = column.addGroup('Preview');
    const scale = view.addComboBox('View', ['Actual layout', 'From a distance', 'Original image'], 0);
    const info = view.addStaticText('', '');
    info.isFullWidth = true;
    const tip = view.addStaticText('', 'OK creates full-size editable rows over the original layer.');
    tip.isFullWidth = true;
    let cached = null;
    function build(proof) {
      const chars = Array.from(
        (use?.value ? original : input.text).replace(/\s+/gu, ' ').trim().slice(0, 30001),
      );
      if (!chars.length) fail('Enter text or choose a populated text frame.');
      chars.push(' ');
      const cols = Math.round(columns.value),
        cell = b.width / (cols + 1),
        height = cell / 0.605;
      const rows = Math.floor(b.height / ((height * spacing.value) / 100));
      if (rows < 1 || rows > 350 || cols * rows > 30000)
        fail(
          'Adjust the column count or crop the image to fit 1–30,000 characters and at most 350 rows.',
        );
      const regular = fonts[font.selectedIndex];
      const heavy = Font.create(regular.familyName, FontWeight.Bold, false, regular.width);
      const [paper, ink] = palettes[palette.selectedIndex];
      const size = proof ? 0.32 : 1;
      const left = b.x + (b.width * (1 - size)) / 2,
        top = b.y + (b.height * (1 - size)) / 2;
      const builder = Add.create();
      let target = source.parent;
      while (target && !target.isSpreadNode && !target.artboardInterface?.isArtboardEnabled)
        target = target.parent;
      builder.setInsertionTarget(target || doc.currentSpread);
      const bg = ShapeNodeDefinition.create(
        require('/shapes').ShapeRectangle.create(),
        new Rectangle(b.x, b.y, b.width, b.height),
        solid(paper),
      );
      bg.userDescription = 'Paper';
      builder.addNode(bg);
      if (!cached || cached.cols !== cols || cached.rows !== rows)
        cached = { cols, rows, values: grid(pixels, w, h, cols, rows, t[0] < 0, t[4] < 0) };
      const styles = [];
      const model = StoryBuilder.create();
      model.setToArtisticTextDefaultStyle(doc.dpi, doc.format);
      for (let i = 0; i < 16; i++) {
        const amount = floor.value / 100 + ((1 - floor.value / 100) * i) / 15;
        const a = model.glyphAtts.clone();
        a.font = bold.value && i >= 8 && heavy.isValid ? heavy : regular;
        a.height = height * size;
        a.brushFill = solid(ink.map((v, k) => Math.round(paper[k] + (v - paper[k]) * amount)));
        styles.push(a);
      }
      let index = 0;
      for (let row = 0; row < rows; row++) {
        const sb = StoryBuilder.create();
        sb.setToArtisticTextDefaultStyle(doc.dpi, doc.format);
        let level = -1,
          run = '';
        function flush() {
          if (run) {
            sb.setGlyphAtts(styles[level]);
            sb.addText(run);
            run = '';
          }
        }
        for (let col = 0; col < cols; col++) {
          const raw = cached.values[row * cols + col],
            tone = invert.value ? 1 - raw : raw;
          const next = Math.round(15 * limit(0.5 + ((tone - 0.5) * contrast.value) / 100));
          if (next !== level) {
            flush();
            level = next;
          }
          run += chars[index++ % chars.length];
        }
        flush();
        const y = top + size * (((row + 0.5) * b.height) / rows + height * 0.31);
        const def = ArtTextNodeDefinition.createFromStoryBuilder({ x: left + cell * size * 0.5, y }, sb);
        builder.addNode(def);
      }
      info.text =
        cols +
        ' × ' +
        rows +
        ' · ' +
        index +
        ' characters · ' +
        ((height * 72) / doc.dpi).toFixed(1) +
        ' pt';
      return Batch.create()
        .addCommand(builder.createCommand(true))
        .addCommand(C.createGroupNodes(null))
        .addCommand(C.createSetDescription(null, title + ' · ' + cols + ' × ' + rows))
        .createCommand();
    }
    let active = false,
      busy = false;
    function clear() {
      if (active) {
        doc.executeCommand(C.createClearPreviews());
        active = false;
      }
    }
    function refresh() {
      if (busy) return;
      busy = true;
      try {
        clear();
        input.isEnabled = !use?.value;
        if (scale.selectedIndex === 2) {
          info.text = 'Original · ' + w + ' × ' + h + ' px';
          return;
        }
        const cmd = build(scale.selectedIndex === 1);
        active = true;
        doc.executeCommand(cmd, true);
      } catch (e) {
        clear();
        info.text = String(e.message || e);
      } finally {
        busy = false;
      }
    }
    for (const field of [
      input,
      use,
      font,
      palette,
      columns,
      spacing,
      contrast,
      floor,
      invert,
      bold,
      scale,
    ])
      if (field) field.onValueChangedHandler = refresh;
    let apply = false;
    try {
      refresh();
      apply = dlg.runModal().value === DialogResult.Ok.value;
    } finally {
      busy = true;
      clear();
    }
    if (apply) doc.executeCommand(build(false));
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();
