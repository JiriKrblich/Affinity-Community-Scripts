// name: Risograph
// version: 2.0.0
// author: JiriKrblich
// description: Print with spot inks, distressed solids, halftones and adjustable registration.
'use strict';
(function () {
  const { Document } = require('/document'),
    { Dialog, DialogResult } = require('/dialog'),
    {
      DocumentCommand: C,
      CompoundCommandBuilder: Batch,
      AddChildNodesCommandBuilder: Add,
      InsertionMode,
    } = require('/commands'),
    { Transform } = require('/geometry'),
    { ImageNodeDefinition } = require('/nodes'),
    {
      NodeRenderingEngine: Engine,
      NodeRenderingEngineOptions: Options,
      PixelBuffer,
      RasterFormat,
    } = require('/rasterobject'),
    { BlendMode } = require('affinity:common'),
    { UnitType } = require('/units');
  const inks = {
    FluorescentPink: [255, 72, 176],
    Marine: [50, 82, 165],
    BrightRed: [241, 80, 54],
    KellyGreen: [0, 169, 92],
    Apricot: [246, 169, 77],
    Burgundy: [145, 78, 114],
    Yellow: [255, 232, 0],
    Blue: [27, 69, 199],
    'Hot pink': [255, 42, 128],
    Sunflower: [255, 196, 24],
    Teal: [0, 142, 136],
    Vermilion: [255, 73, 43],
    Black: [35, 31, 42],
    Violet: [111, 68, 190],
    Carbon: [26, 25, 30],
    Poppy: [244, 55, 26],
    Cobalt: [21, 63, 211],
    Ochre: [255, 178, 4],
    Pine: [23, 67, 61],
    Carmine: [196, 23, 52],
    Slate: [105, 149, 167],
    Mint: [63, 201, 156],
  };
  const sets = [
    ['Blue', 'Hot pink', 'Sunflower'],
    ['Teal', 'Vermilion'],
    ['Blue', 'Hot pink'],
    ['Black', 'Vermilion', 'Sunflower'],
    ['Violet', 'Mint'],
    ['Black'],
  ];
  // The key plate holds shadows. Cool and warm art use separate spot inks.
  const spots = [
    ['Carbon', 'Cobalt', 'Poppy'],
    ['Carbon', 'Slate', 'Poppy'],
    ['Carbon', 'Ochre'],
    ['Pine', 'Carmine'],
    ['Carbon', 'Cobalt', 'Ochre'],
  ];
  function hash(x, y, seed) {
    let v = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(seed, 83492791);
    v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  }
  function paperTooth(x, y, seed) {
    return (
      0.55 * hash(Math.floor((x + y * 0.22) / 5), Math.floor(y * 2 - x * 0.13), seed) +
      0.45 * hash(Math.floor(x * 1.6), Math.floor((y + x * 0.34) / 4), seed + 1)
    );
  }
  // Work on a copy so edge displacements do not accumulate along scan lines.
  function finishPlate(dst, w, h, scale, rough, trap, bleed, seed, occupied) {
    if (!rough && !trap && !bleed) return;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = dst[i * 4 + 3];
    const shift = rough * scale,
      radius = trap * scale,
      blur = bleed * scale;
    const step = Math.ceil(radius),
      reach = Math.ceil(blur);
    function read(x, y) {
      return mask[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
    }
    function expand(x, y, i) {
      let a = read(x, y);
      if (radius && occupied[i] && !mask[i])
        for (let d = 1; d <= step; d++) {
          const m = Math.max(read(x - d, y), read(x + d, y), read(x, y - d), read(x, y + d));
          a += Math.max(0, m - a) * Math.min(1, radius - d + 1);
        }
      return a;
    }
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        let cx = x,
          cy = y;
        if (shift) {
          const u = Math.floor(x / scale),
            v = Math.floor(y / scale);
          cx += Math.round((hash(u, v, seed) - 0.5) * 2 * shift);
          cy += Math.round((hash(v, u, seed + 7) - 0.5) * 2 * shift);
        }
        let a = expand(cx, cy, i);
        if (blur) {
          const avg =
            (read(cx - reach, cy) + read(cx + reach, cy) + read(cx, cy + reach) + read(cx, cy - reach)) *
            0.25;
          a += Math.max(0, avg - a) * Math.min(1, blur) * 0.85;
        }
        dst[4 * i + 3] = Math.round(a);
      }
  }
  function exportPlates(plates, w, h) {
    const lib = require('/document'),
      { File } = require('/fs'),
      app = require('/application').app;
    const opts = lib.NewDocumentOptions.createDefault();
    opts.units = UnitType.Pixel;
    opts.width = w;
    opts.height = h;
    opts.dpi = 72;
    opts.createArtboard = false;
    const prefix = app.userDesktopPath + '/Riso-' + Date.now() + '-';
    const tmp = Document.create(opts);
    if (!tmp) throw Error('Cannot create export document.');
    try {
      for (const [index, plate] of plates.entries()) {
        const buf = PixelBuffer.create(w, h, RasterFormat.RGBA8),
          pixels = new Uint8Array(buf.buffer);
        for (let i = 0; i < plate.mask.length; i++) {
          const j = 4 * i;
          pixels[j] = pixels[j + 1] = pixels[j + 2] = 255 - plate.mask[i];
          pixels[j + 3] = 255;
        }
        const def = ImageNodeDefinition.create(RasterFormat.RGBA8);
        def.bitmap = buf.createCompatibleBitmap(true);
        const add = Add.create();
        add.setInsertionTarget(tmp.currentSpread);
        add.addImageNode(def);
        const pos = tmp.history.position;
        tmp.executeCommand(add.createCommand(true));
        const path = prefix + (index + 1) + '-' + plate.name + '.png';
        tmp.export(
          path,
          lib.FileExportOptions.createWithPresetName('PNG'),
          lib.FileExportArea.createForCurrentSpread(),
        );
        if (!(File.size(path) > 0)) throw Error('Export failed: ' + path);
        tmp.history.position = pos;
      }
    } finally {
      tmp.close();
    }
  }
  function main() {
    const doc = Document.current;

    if (!doc || !doc.selection.length || doc.selection.length > 3)
      throw Error('Select one artwork or 2–3 sibling layers, one per ink.');
    const nodes = Array.from({ length: doc.selection.length }, (_, i) => doc.selection.at(i).node);
    const node = nodes[0],
      multi = nodes.length > 1;
    const boxes = nodes.map((n) => n.getSpreadBaseBox(false));
    if (
      nodes.some(
        (n, i) =>
          n.artboardInterface?.isArtboardEnabled ||
          !n.parent.isSameNode(node.parent) ||
          !(boxes[i].width > 0 && boxes[i].height > 0),
      )
    )
      throw Error('Select visible artwork in the same container.');
    const x = Math.min(...boxes.map((b) => b.x)),
      y = Math.min(...boxes.map((b) => b.y));
    const box = {
      x,
      y,
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    };
    const longest = Math.max(box.width, box.height);
    const dlg = Dialog.create('Risograph');
    dlg.initialWidth = 910;
    const g = dlg.addColumn().addGroup('Print');
    const colors = g.addComboBox(
      'Inks',
      sets.map((s) => s.join(' + ')),
      0,
    );
    const spot = g.addComboBox(
      'Spot inks',
      spots.map((s) => s.join(' + ')),
      0,
    );
    const screen = g.addComboBox(
      'Screen',
      ['Round dots', 'Lines', 'Stochastic grain', 'Solid ink', 'Screen print', 'Mixed'],
      4,
    );
    function slider(label, value, low, high, group = g) {
      const f = group.addUnitValueEditor(label, UnitType.Number, UnitType.Number, value, low, high);
      f.showPopupSlider = true;
      return f;
    }
    const size = slider('Screen spacing', 6, 3, 28),
      offset = slider('Misregistration', 1.5, 0, 24),
      grain = slider('Grain (%)', 35, 0, 100),
      wear = slider('Dry ink (%)', 38, 0, 100),
      density = slider('Ink density (%)', 100, 20, 160),
      contrast = slider('Contrast (%)', 105, 25, 200),
      seed = slider('Seed', 13, 0, 9999);
    const stock = g.addComboBox('Paper', ['Warm', 'White', 'Transparent'], 0),
      quality = g.addComboBox('Long edge', ['800 px', '1600 px', '2400 px'], 1),
      live = g.addSwitch('Live preview', true);

    const right = dlg.addColumn(),
      fx = right.addGroup('Press'),
      mapping = right.addGroup('Ink library');
    const bleed = slider('Ink bleed', 0.4, 0, 3, fx),
      rough = slider('Rough edges', 0.45, 0, 3, fx),
      trap = slider('Trapping', 0, 0, 4, fx),
      pressureAmount = slider('Ink pressure variation (%)', 20, 0, 100, fx),
      fibers = slider('Paper fibers (%)', 25, 0, 100, fx),
      defects = slider('Scratches & roller marks (%)', 0, 0, 100, fx);
    const over = fx.addSwitch('Overprint', true);
    const library = Object.keys(inks);
    const custom = mapping.addSwitch('Custom inks', multi);
    const picks = Array.from({ length: multi ? nodes.length : 3 }, (_, i) =>
      mapping.addComboBox(
        multi ? i + 1 + ' · ' + (nodes[i].userDescription || 'Layer').slice(0, 16) : 'Ink ' + (i + 1),
        library,
        library.indexOf((multi ? ['Cobalt', 'Poppy', 'Carbon'] : spots[0])[i]),
      ),
    );
    const byAlpha = multi ? mapping.addSwitch('Use layer alpha instead of darkness', true) : null;
    const match = multi ? null : mapping.addSwitch('Map source colors (#RRGGBB)', false);
    const codes = multi ? [] : picks.map((_, i) => mapping.addTextBox('Source → ink ' + (i + 1), ''));
    const tolerance = multi ? null : slider('Color tolerance', 35, 0, 180, mapping);
    const save = mapping.addSwitch('Export B&W plates to Desktop on OK', false);
    const note = g.addStaticText('', '');
    note.isFullWidth = true;
    let cache;
    function sample(limit) {
      if (cache?.limit === limit) return cache;

      const w = Math.max(1, Math.round((box.width * limit) / longest)),
        h = Math.max(1, Math.round((box.height * limit) / longest));
      const samples = nodes.map((n, k) => {
        const opts = Options.create();
        opts.scale = limit / longest;
        opts.isIsolatedRendering = true;
        opts.drawBackground = false;
        opts.clipToSpread = false;
        const buf = Engine.create(n, RasterFormat.RGBA8, opts).createCompatibleBuffer(true);
        if (!buf.width || !buf.height || buf.width * buf.height > 6400000)
          throw Error('Cannot sample layer ' + (k + 1));
        const pixels = new Uint8Array(buf.buffer),
          b = boxes[k];
        if (!multi && buf.width === w && buf.height === h) return pixels;
        const data = new Uint8Array(w * h * 4),
          left = Math.round(((b.x - box.x) * w) / box.width),
          top = Math.round(((b.y - box.y) * h) / box.height);
        const width = Math.min(w - left, buf.width);
        for (let row = 0; row < Math.min(h - top, buf.height); row++) {
          const start = row * buf.width * 4;
          data.set(pixels.subarray(start, start + width * 4), ((row + top) * w + left) * 4);
        }
        return data;
      });
      cache = { limit, w, h, src: samples[0], samples };
      return cache;
    }
    function build(preview) {
      const limit = preview ? 640 : [800, 1600, 2400][quality.selectedIndex],
        { src, w, h } = sample(limit),
        scale = Math.max(w, h) / 800;
      const batch = Batch.create();
      const flat = multi || screen.selectedIndex >= 4;
      const palette =
          multi || custom.value
            ? picks.map((p) => library[p.selectedIndex])
            : flat
              ? spots[spot.selectedIndex]
              : sets[colors.selectedIndex],
        paper = stock.selectedIndex;
      const maps = [];
      if (match?.value)
        codes.forEach((f, i) => {
          const value = f.text.trim().replace(/^#/, '');
          if (!value) return;
          if (!/^[a-f0-9]{6}$/i.test(value)) throw Error('Use six hex digits for ink ' + (i + 1));
          maps.push({
            i,
            r: parseInt(value.slice(0, 2), 16),
            g: parseInt(value.slice(2, 4), 16),
            b: parseInt(value.slice(4), 16),
          });
        });
      const exportData = [];
      const newBuilder = () => {
        const add = Add.create();
        add.setInsertionTarget(node);
        add.setInsertionMode(InsertionMode.Behind);
        return add;
      };
      function layer(add, buf, name, dx = 0, dy = 0) {
        const def = ImageNodeDefinition.create(RasterFormat.RGBA8);
        def.bitmap = buf.createCompatibleBitmap(true);
        def.transform = Transform.createTranslate(box.x + dx, box.y + dy).multiply(
          Transform.createScale(box.width / w, box.height / h),
        );
        def.userDescription = name;
        add.addImageNode(def);
      }
      let state = Math.round(seed.value) + 1;
      function rnd() {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      }
      const noise = grain.value / 100,
        amount = density.value / 100,
        slope = contrast.value / 100,
        pattern = screen.selectedIndex;
      const clamp = (t) => Math.max(0, Math.min(1, t));
      for (const n of nodes) batch.addCommand(C.createSetVisibility(n.selfSelection, false));
      if (paper !== 2) {
        const add = newBuilder(),
          buf = PixelBuffer.create(w, h, RasterFormat.RGBA8),
          p = new Uint8Array(buf.buffer);
        for (let j = 0; j < p.length; j += 4) {
          const row = Math.floor(j / 4 / w),
            col = (j / 4) % w;
          const n = Math.round(
            noise * 19 * rnd() + fibers.value * 0.22 * paperTooth(col / scale, row / scale, seed.value),
          );
          p[j] = 255 - n;
          p[j + 1] = (paper ? 255 : 248) - n;
          p[j + 2] = (paper ? 255 : 230) - n;
          p[j + 3] = 255;
        }
        layer(add, buf, 'Riso · Paper');
        batch.addCommand(add.createCommand(true));
      }
      // A shared plate map keeps narrow details aligned before registration offsets.
      const keys = flat ? new Uint8Array(w * h) : null;
      const tones = flat ? palette.map(() => new Uint8Array(w * h)) : null;
      const pressureGain = pressureAmount.value / 100,
        scars = defects.value / 100;
      const dry = wear.value / 100;
      if (flat) {
        // Anchor texture in print coordinates, independent of resolution and paper choice.
        state = Math.round(seed.value) + 1973;
        const field = new Float32Array(512 * 512);
        for (let i = 0; i < field.length; i++) field[i] = rnd() - 0.5;
        function tooth(x, y) {
          const ix = Math.floor(x),
            iy = Math.floor(y);
          let u = x - ix,
            v = y - iy;
          u = u * u * (3 - 2 * u);
          v = v * v * (3 - 2 * v);
          const l = ix & 511,
            r = (ix + 1) & 511,
            t = (iy & 511) * 512,
            b = ((iy + 1) & 511) * 512;
          return (
            (field[t + l] * (1 - u) + field[t + r] * u) * (1 - v) +
            (field[b + l] * (1 - u) + field[b + r] * u) * v
          );
        }
        for (let y = 0, i = 0; y < h; y++)
          for (let x = 0; x < w; x++, i++) {
            const j = i * 4;
            if (!multi && !src[j + 3]) continue;
            const r = src[j] / 255,
              g = src[j + 1] / 255,
              b = src[j + 2] / 255;
            const hi = Math.max(r, g, b),
              lo = Math.min(r, g, b),
              sat = hi - lo;
            const light = 0.213 * r + 0.715 * g + 0.072 * b;
            const warm = r > Math.max(g, b);
            const accent = palette.length === 3 ? (warm ? 2 : 1) : warm ? 1 : 0;
            const chroma = clamp((sat - 0.05) * 4) * clamp((hi - 0.22) * 3.5);
            const shade = clamp((0.9 - light) * 1.45);
            const key = shade * (1 - chroma);
            // Keep highlights distinct even when adjacent hues map to one ink.
            let coverage = chroma > key ? chroma * (1 - 0.78 * clamp((light - 0.38) / 0.52)) : key;
            keys[i] = chroma > key ? accent : 0;
            coverage = clamp(((coverage - 0.5) * slope + 0.5) * amount);
            let mapped = false,
              nearest = (tolerance?.value || 0) ** 2;
            for (const rule of maps) {
              const d = (src[j] - rule.r) ** 2 + (src[j + 1] - rule.g) ** 2 + (src[j + 2] - rule.b) ** 2;
              if (d <= nearest) {
                keys[i] = rule.i;
                coverage = clamp(amount);
                mapped = true;
                nearest = d;
              }
            }
            if (!multi && !mapped && (!coverage || (hi === 1 && !sat))) continue;
            // Combine broad pressure differences, short fibres and fine paper grain.
            const px = x / scale,
              py = y / scale;
            const pressure = tooth(0.023 * px + 0.018 * py, 0.024 * py - 0.017 * px);
            const fibre = tooth(0.19 * px - 0.064 * py + 103, 0.43 * py + 0.145 * px);
            const fine = tooth(0.85 * px + 0.71 * py, 0.85 * py - 0.71 * px + 231);
            const grainValue = 0.72 * fine + 0.28 * fibre;
            const relief = 0.36 * pressure + 0.38 * fibre + 0.62 * fine;
            const loss = dry ? clamp((relief - 0.45 + 0.19 * dry) * 6) * dry : 0;

            const scratch = scars && Math.abs(fibre + 0.6 * pressure) < scars * 0.045 && fine > 0.1;
            const roller = scars * Math.max(0, Math.cos(py * 0.066 + seed.value) - 0.92) * 2.5;
            const texture =
              clamp(
                1 +
                  noise * (grainValue * 0.55 - 0.044) -
                  dry * 0.03 +
                  pressureGain * (pressure - 0.16) * 0.54 -
                  roller,
              ) *
              (1 - loss) *
              (scratch ? 1 - scars : 1);
            if (multi) {
              for (let k = 0; k < palette.length; k++) {
                const data = cache.samples[k],
                  alpha = data[j + 3];
                if (!alpha) continue;
                const ink = byAlpha.value
                  ? 1
                  : 1 - (0.213 * data[j] + 0.715 * data[j + 1] + 0.072 * data[j + 2]) / 255;
                tones[k][i] = Math.round(alpha * texture * clamp(((ink - 0.5) * slope + 0.5) * amount));
                if (!over.value && tones[k][i]) break;
              }
            } else {
              tones[keys[i]][i] = Math.round(texture * coverage * src[j + 3]);
              if (over.value && !mapped && keys[i] !== 0)
                tones[0][i] = Math.round(
                  (texture * src[j + 3] * clamp((0.36 - light) * 2.6) * amount) / Math.max(1, amount),
                );
            }
          }
      }
      // Trap only toward another ink, leaving paper edges and halftone holes intact.
      const occupied = flat && trap.value ? new Uint8Array(w * h) : null;
      if (occupied)
        for (const tone of tones) for (let i = 0; i < tone.length; i++) if (tone[i]) occupied[i] = 1;
      const add = newBuilder();
      for (let k = 0; k < palette.length; k++) {
        const name = palette[k],
          rgb = inks[name],
          buf = PixelBuffer.create(w, h, RasterFormat.RGBA8),
          dst = new Uint8Array(buf.buffer);
        dst.fill(0);
        const angle = ([15, 75, 0][k] * Math.PI) / 180,
          co = Math.cos(angle) / (size.value * scale),
          si = Math.sin(angle) / (size.value * scale);
        const dark = palette.length === 1;
        for (let y = 0, j = 0; y < h; y++)
          for (let x = 0; x < w; x++, j += 4) {
            if (flat) {
              let value = tones[k][j / 4] / 255;
              if (value > 0 && value < 0.85) {
                const u = x * co + y * si,
                  v = y * co - x * si;
                const dot = clamp(
                  (value - Math.PI * ((u - Math.round(u)) ** 2 + (v - Math.round(v)) ** 2)) * 9 + 0.5,
                );
                if (pattern === 0) value = dot;
                if (pattern === 1) value = clamp((value - 2 * Math.abs(u - Math.round(u))) * 8 + 0.5);
                if (pattern === 2) value = value > rnd() ? 1 : 0;
                if (pattern === 5) {
                  const mix = clamp((0.85 - value) * 4);
                  value += mix * (dot * 0.7 + (rnd() < value ? 0.3 : 0) - value);
                }
              }
              dst[j] = rgb[0];
              dst[j + 1] = rgb[1];
              dst[j + 2] = rgb[2];
              dst[j + 3] = Math.round(value * 255);
              continue;
            }
            const a = src[j + 3] / 255;
            if (!a) continue;
            // Estimate ink coverage from subtractive channels, then screen each separation independently.
            const c = 1 - src[j] / 255,
              m = 1 - src[j + 1] / 255,
              v = 1 - src[j + 2] / 255;
            const lum = 0.213 * c + 0.715 * m + 0.072 * v;
            let t = dark ? lum : k === 0 ? c : k === 1 ? m : v;
            if (palette.length === 2) t = k === 0 ? 0.85 * c + 0.15 * lum : 0.65 * m + 0.35 * v;
            if (palette.length === 3 && k === 1) t = m - 0.56 * Math.max(0, c - v);
            if (palette.length === 3 && k === 2) t = v - 0.52 * Math.max(0, c - m);
            t = clamp((t - 0.5) * slope + 0.5) * amount;
            if (t <= 0) continue;
            const dust = rnd(),
              u = x * co + y * si,
              f = y * co - x * si;
            if (pattern === 0) {
              const dx = u - Math.round(u),
                dy = f - Math.round(f);
              const d = dx * dx + dy * dy;
              const threshold = d < 0.25 ? Math.PI * d : 0.7854 + (d - 0.25) * 0.8584;
              t = clamp((t - threshold + noise * (dust - 0.5) * 0.24) * 8 + 0.5);
            } else if (pattern === 1) t = clamp((t - 2 * Math.abs(u - Math.round(u))) * 8 + 0.5);
            else if (pattern === 2) t = t > dust ? 1 : 0;
            else t = clamp(t);
            const alpha = Math.round(255 * a * t * (1 - noise * (0.06 + 0.55 * rnd() ** 3)));
            dst[j] = rgb[0];
            dst[j + 1] = rgb[1];
            dst[j + 2] = rgb[2];
            dst[j + 3] = alpha;
          }
        finishPlate(
          dst,
          w,
          h,
          scale,
          rough.value,
          occupied ? trap.value : 0,
          bleed.value,
          seed.value + k,
          occupied,
        );
        if (!preview && save.value) {
          const mask = new Uint8Array(w * h);
          for (let i = 0; i < mask.length; i++) mask[i] = dst[i * 4 + 3];
          exportData.push({ name, mask });
        }
        const shift = (offset.value * longest) / 800,
          phi = (k * 2 * Math.PI) / palette.length + seed.value * 0.73;
        layer(
          add,
          buf,
          'Riso · ' + name,
          dark ? 0 : shift * Math.cos(phi),
          dark ? 0 : shift * Math.sin(phi),
        );
      }
      batch.addCommand(add.createCommand(true));
      batch.addCommand(C.createSetBlendMode(null, BlendMode.Multiply));
      note.text =
        palette.length +
        (palette.length === 1 ? ' ink layer · ' : ' ink layers · ') +
        (preview ? 'preview' : 'output') +
        ' ' +
        w +
        ' × ' +
        h;
      const result = batch.createCommand();
      if (exportData.length) exportPlates(exportData, w, h);
      return result;
    }
    let busy = false,
      active = false;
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
        const flat = multi || screen.selectedIndex >= 4;
        if (multi || match?.value) custom.value = true;
        custom.isEnabled = !multi && !match?.value;
        colors.isVisible = !flat && !custom.value;
        spot.isVisible = flat && !custom.value;
        wear.isVisible = flat;
        for (const p of picks) p.isVisible = custom.value;
        if (match) {
          match.isVisible = flat;
          if (!flat) match.value = false;
          tolerance.isVisible = match.value;
          codes.forEach((f) => (f.isVisible = match.value));
        }
        for (const v of [over, pressureAmount, defects, trap]) v.isEnabled = flat;
        size.isEnabled = screen.selectedIndex < 2 || screen.selectedIndex === 5;
        offset.isEnabled = custom.value || flat || sets[colors.selectedIndex].length > 1;
        if (live.value) {
          const cmd = build(true);
          active = true;
          doc.executeCommand(cmd, true);
        } else note.text = 'Original · OK keeps the source hidden.';
      } catch (e) {
        clear();
        note.text = String(e);
      } finally {
        busy = false;
      }
    }
    for (const f of [
      custom,
      ...picks,
      ...codes,
      match,
      tolerance,
      byAlpha,
      over,
      rough,
      bleed,
      trap,
      pressureAmount,
      defects,
      fibers,
      colors,
      spot,
      wear,
      screen,
      size,
      offset,
      grain,
      density,
      contrast,
      seed,
      stock,
      live,
    ])
      if (f) f.onValueChangedHandler = refresh;
    try {
      refresh();
      if (dlg.runModal().value !== DialogResult.Ok.value) return;
    } finally {
      busy = true;
      clear();
    }
    doc.executeCommand(build(false));
  }
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), 'Risograph');
  }
})();
