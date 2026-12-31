// Emit a self-contained native Affinity regression script. Run on disposable documents only.
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../scripts/vectorize-effects.js', import.meta.url), 'utf8')
  .replace(/dialog\.runModal\(\)\.value\s*!==\s*DialogResult\.Ok\.value/g, 'false')
  .replace(/require\(['"]\/application['"]\)\.app\.alert\([^;]+;/, 'throw e;');
if (source.includes('dialog.runModal') || source.includes('.alert('))
  throw Error('Check dialog substitution');
const types =
  'BlackAndWhite BrightnessContrast ColourBalance Curves Exposure HSLShift Invert Levels Normals Posterise Recolour SelectiveColour ShadowsHighlights SplitToning Threshold ToneCompression ToneStretch Vibrance WhiteBalance'.split(
    ' ',
  );
types.push('mixed', 'nested', 'stroke', 'gradient', 'gradientExposure', 'multi');
types.push('Twirl', 'PinchPunch', 'Spherical', 'Ripple', 'clipped', 'warpGroup', 'stacked');
types.push('fxoutline', 'fxshadow', 'fxblur', 'fxhalf', 'fxstroke', 'fxgradient', 'fxtext');
const names = process.argv.slice(2);
if (names.some((name) => !types.includes(name))) throw Error('Unknown adjustment');
console.log(`function runConversion() {
  ${source}
}
for (const k of ${JSON.stringify(names.length ? names : types)}) {
  (function () {
    const { Document, NewDocumentOptions } = require('/document'),
      opt = NewDocumentOptions.createDefault();
    opt.units = require('/units').UnitType.Pixel;
    opt.dpi = 72;
    const geometry =
      k.startsWith('fx') ||
      ['Twirl', 'PinchPunch', 'Spherical', 'Ripple', 'clipped', 'warpGroup', 'stacked'].includes(k);
    opt.width = geometry ? 192 : 64;
    opt.height = opt.width;
    const d = Document.create(opt);
    try {
      const N = require('/nodes'),
        { DocumentCommand: C, AddChildNodesCommandBuilder: Add } = require('/commands');
      const { PixelBuffer, RasterFormat } = require('/rasterobject');
      function add(def, target = d.currentSpread) {
        const b = Add.create();
        b.setInsertionTarget(target);
        b.addNode(def);
        const c = b.createCommand(true);
        d.executeCommand(c);
        return c.newNodes[0];
      }

      const { Colour } = require('/colours'),
        { FillDescriptor } = require('/fills'),
        { Rectangle } = require('/geometry');
      const color = Colour.createRGBA8({ r: 48, g: 102, b: 201, alpha: 255 });
      function shape(x = 0, target = d.currentSpread, desc = FillDescriptor.createSolid(color)) {
        return add(
          N.ShapeNodeDefinition.create(
            require('/shapes').ShapeRectangle.create(),
            new Rectangle(x, 0, 20, 20),
            desc,
          ),
          target,
        );
      }
      if (geometry) {
        function box(x, y, w, h, c = color) {
          return add(
            N.ShapeNodeDefinition.create(
              require('/shapes').ShapeRectangle.create(),
              new Rectangle(x, y, w, h),
              FillDescriptor.createSolid(c),
            ),
          );
        }
        function filter(k, v, where = d.currentSpread) {
          const f = N[k + 'FilterRasterNodeDefinition'].createDefault(d),
            p = f.parameters;
          if (k !== 'Ripple') p.radius = 78;
          if (k === 'Twirl') p.angle = v;
          else p.intensity = v;
          f.parameters = p;
          return add(f, where);
        }
        function sample() {
          const cmd = C.createMergeVisible();
          d.executeCommand(cmd);
          const z = cmd.newNodes[0];
          const buf = z.rasterInterface.createCompatibleBuffer(true);
          const pixels = Array.from(new Uint8Array(buf.buffer));
          d.undo();
          return pixels;
        }

        if (k.startsWith('fx')) {
          let target;
          switch (k) {
            case 'fxoutline': {
              const a = box(45, 40, 80, 101);
              d.executeCommand(C.createSetOutlineLayerEffectRadius(a.selfSelection, 5, 0, true));
              target = a;
              break;
            }
            case 'fxshadow': {
              const a = box(45, 40, 80, 101);
              d.executeCommand(C.createSetOuterShadowLayerEffectRadius(a.selfSelection, 6, 0, true));
              d.executeCommand(
                C.createSetOuterShadowLayerEffectOffsetAngle(a.selfSelection, 18, Math.PI / 4, 0, true),
              );
              target = a;
              break;
            }
            case 'fxblur': {
              const a = box(45, 40, 80, 101);
              d.executeCommand(C.createSetGaussianBlurLayerEffectRadius(a.selfSelection, 8, true));
              target = a;
              break;
            }
            case 'fxhalf': {
              const a = box(45, 40, 80, 101);
              const f = N.HalftoneFilterRasterNodeDefinition.createDefault(d),
                p = f.parameters;
              p.cellSize = 10;
              p.screenAngle = 0;
              f.parameters = p;
              add(f);
              target = a;
              break;
            }
            case 'fxstroke': {
              const a = box(45, 40, 80, 101);
              a.penFillDescriptor = FillDescriptor.createSolid(
                Colour.createRGBA8({ r: 255, g: 20, b: 30, alpha: 255 }),
              );
              a.lineWeight = 6;
              filter('Twirl', 1.9);
              target = a;
              break;
            }
            case 'fxgradient': {
              const a = box(45, 40, 80, 101);
              const ff = require('/fills'),
                tr = require('/geometry').Transform.createIdentity();
              tr.data[0] = 80;
              tr.data[4] = 80;
              tr.data[2] = 45;
              const gr = require('/colours').Gradient.create(
                [color, Colour.createRGBA8({ r: 245, g: 210, b: 5, alpha: 255 })].map((colour, i) => ({
                  position: i,
                  midpoint: 0.5,
                  smoothness: 0,
                  colour,
                })),
              );
              a.brushFillDescriptor = FillDescriptor.create(
                ff.GradientFill.create(gr, ff.GradientFillType.Linear),
                false,
                tr,
                a.brushFillDescriptor.blendMode,
                false,
              );
              filter('Twirl', 1.9);
              target = a;
              break;
            }
            case 'fxtext': {
              const sb = require('/storybuilder').StoryBuilder.create();
              sb.setToArtisticTextDefaultStyle(d.dpi, d.format);
              const ga = sb.glyphAtts.clone();
              ga.height = 35;
              sb.setGlyphAtts(ga);
              sb.addText('Hello');
              const a = add(N.ArtTextNodeDefinition.createFromStoryBuilder({ x: 52, y: 92 }, sb));
              filter('Twirl', 1.5);
              target = a;
              break;
            }
          }
          const ref = sample();
          d.selection = [target];
          runConversion();
          const result = sample();
          let delta = 0,
            area = 0,
            rgb = 0;
          for (let i = 3; i < ref.length; i += 4) {
            delta += Math.abs(ref[i] - result[i]);
            area += ref[i];
            for (let j = 1; j <= 3; j++)
              rgb += Math.abs(ref[i - j] * ref[i] - result[i - j] * result[i]) / 765;
          }
          const output = Array.from({ length: d.selection.length }, (_, i) => d.selection.at(i).node);
          function native(n) {
            return n.isGroupNode
              ? n.children.length && Array.from(n.children).every(native)
              : n.isPolyCurveNode && !n.layerEffectsInterface.hasAnyVisibleEffects;
          }
          if (
            !area ||
            !output.length ||
            !output.every(native) ||
            target.isVisible ||
            delta / area > (k === 'fxtext' ? 0.25 : 0.04) ||
            rgb / area > (k === 'fxhalf' ? 0.12 : 0.04)
          )
            throw Error(k + ' mismatch ' + delta / area + ' / ' + rgb / area);
          console.log(k, 'alpha', delta / area, 'premultiplied RGB', rgb / area, 'PASS');
          return;
        }
        let a;
        if (k === 'warpGroup') {
          const b = box(56, 44, 47, 105),
            c = box(113, 64, 18, 72, Colour.createRGBA8({ r: 250, g: 50, b: 60, alpha: 255 }));
          d.selection = [b, c];
          d.executeCommand(C.createGroupNodes(d.selection));
          a = d.selection.at(0).node;
          filter('Twirl', 1.5);
          add(N.InvertAdjustmentRasterNodeDefinition.create());
        } else {
          a = box(56, 44, 47, 105);
          if (k === 'clipped') filter('Twirl', 2, a);
          else if (k === 'stacked') {
            filter('Spherical', 0.6);
            filter('Twirl', 1.1);
          } else filter(k, { Twirl: 2, PinchPunch: 70, Spherical: 0.85, Ripple: 50 }[k]);
        }
        const expected = sample();
        d.selection = [a];
        runConversion();
        const z = d.selection.at(0).node,
          actual = sample();
        let diff = 0,
          area = 0;
        for (let i = 3; i < actual.length; i += 4) {
          diff += Math.abs(expected[i] - actual[i]);
          area += expected[i];
        }
        const paths = z.isGroupNode ? Array.from(z.children) : [z];
        if (
          !area ||
          diff / area > 0.03 ||
          a.isVisible ||
          paths.length !== (k === 'warpGroup' ? 2 : 1) ||
          paths.some((n) => !n.isPolyCurveNode || n.children.length)
        )
          throw Error(k + ' failed ' + diff / area);
        console.log(k, 'relative alpha error', diff / area, 'PASS');
        return;
      }
      if (['mixed', 'nested', 'stroke', 'gradient', 'gradientExposure', 'multi'].includes(k)) {
        const rgb = (r, g, b) => Colour.createRGBA8({ r, g, b, alpha: 255 }),
          red = rgb(231, 31, 45),
          green = rgb(29, 190, 88),
          blue = rgb(33, 62, 220),
          yellow = rgb(255, 215, 22);
        const root = d.currentSpread;
        function box(x, c, parent = root) {
          return shape(x, parent, FillDescriptor.createSolid(c));
        }
        function inv(p = root) {
          return add(N.InvertAdjustmentRasterNodeDefinition.create(), p);
        }
        function exposure(p = root) {
          const def = N.ExposureAdjustmentRasterNodeDefinition.createDefault(d),
            params = def.parameters;
          params.exposure = 0.5;
          def.parameters = params;
          add(def, p);
        }
        function sample() {
          const cmd = C.createMergeVisible();
          d.executeCommand(cmd);
          const z = cmd.newNodes[0];
          const buf = z.rasterInterface.createCompatibleBuffer(true);
          const bytes = new Uint8Array(buf.buffer);
          const row = Array.from({ length: 64 }, (_, i) =>
            Array.from(bytes.slice(4 * (640 + i), 4 * (641 + i))),
          );
          d.undo();
          return row;
        }
        function tree(n) {
          return [
            String(n),
            n.brushFillDescriptor?.fill?.colour?.rgba8.r,
            ...Array.from(n.children).map(tree),
          ];
        }
        function group(nodes) {
          d.selection = nodes;
          d.executeCommand(C.createGroupNodes(d.selection));
          return d.selection.at(0).node;
        }
        function rainbow() {
          const grad = require('/colours').Gradient.create(
            [red, green, blue, yellow].map((colour, i) => ({
              position: i / 3,
              midpoint: 0.5,
              smoothness: 0,
              colour,
            })),
          );
          const ff = require('/fills'),
            tr = require('/geometry').Transform.createIdentity();
          tr.data[0] = tr.data[4] = 60;
          const fd = FillDescriptor.create(
            ff.GradientFill.create(grad, ff.GradientFillType.Linear),
            false,
            tr,
            FillDescriptor.createSolid(red).blendMode,
            false,
          );
          return add(
            N.ShapeNodeDefinition.create(
              require('/shapes').ShapeRectangle.create(),
              new Rectangle(0, 0, 60, 20),
              fd,
            ),
          );
        }
        function build() {
          switch (k) {
            case 'mixed': {
              const a = rainbow(),
                b = box(19, red);
              b.penFillDescriptor = FillDescriptor.createSolid(blue);
              b.lineWeight = 4;
              const inner = group([a, b]);
              inv(inner);
              const outer = group([inner, box(42, green)]);
              exposure();
              const target = [outer];
              return target;
            }
            case 'nested': {
              const a = box(0, red),
                b = box(21, green),
                c = box(42, blue);
              const inner = group([a, b]);
              inv(inner);
              const outer = group([inner, c]);
              exposure();
              const target = [outer];
              return target;
            }
            case 'stroke': {
              const a = box(4, red);
              a.penFillDescriptor = FillDescriptor.createSolid(green);
              a.lineWeight = 6;
              inv();
              const target = [a];
              return target;
            }
            case 'gradient': {
              const a = rainbow();
              inv();
              const target = [a];
              return target;
            }
            case 'gradientExposure': {
              const a = rainbow();
              exposure();
              const target = [a];
              return target;
            }
            case 'multi': {
              const a = box(0, red),
                b = box(21, green),
                c = box(42, blue);
              inv(b);
              inv();
              exposure();
              const target = [a, b, c];
              return target;
            }
          }
        }
        const target = build(),
          old = JSON.stringify(target.map(tree)),
          expected = sample();
        d.selection = target;
        runConversion();
        const copies = Array.from({ length: d.selection.length }, (_, i) => d.selection.at(i).node);
        const actual = sample();
        const errors = expected.map((v, i) => Math.max(...v.map((q, j) => Math.abs(q - actual[i][j]))));
        const pick = (x) => [2, 10, 22, 31, 51].map((i) => x[i].join(',')).join(' / ');
        const limit = k.startsWith('gradient') || k === 'mixed' ? 3 : 0;
        if (
          Math.max(...errors) > limit ||
          copies.length !== target.length ||
          target.some((n) => n.isVisible) ||
          old !== JSON.stringify(target.map(tree)) ||
          JSON.stringify(copies.map(tree)).includes('AdjustmentRasterNode')
        )
          throw Error(k + ' failed, max error ' + Math.max(...errors));
        console.log(k, 'max channel error', Math.max(...errors), 'PASS');
        return;
      }
      const a = shape();
      const changes = {
        BrightnessContrast: { brightness: 0.22, contrast: 0.35 },
        BlackAndWhite: { blue: 0.75 },
        Exposure: { exposure: 1 },
        Normals: { flipX: true },
        Posterise: { levels: 4 },
        Recolour: { hue: 0.15, saturation: 0.65 },
        ShadowsHighlights: { shadows: 0.3 },
        SplitToning: { highlightsSaturation: 0.6, highlightsHue: 0.18, shadowsSaturation: 0.4 },
        Threshold: { threshold: 0.6 },
        ToneCompression: { exposure: 1 },
        ToneStretch: { gamma: 1.6 },
        Vibrance: { vibrance: 0.7 },
        WhiteBalance: { whiteBalance: 0.6 },
      };
      const Def = N[k + 'AdjustmentRasterNodeDefinition'];
      const def = Def.createDefault ? Def.createDefault(d) : Def.create();
      if (def.parameters) {
        const p = def.parameters;
        Object.assign(p, changes[k] || {});
        if (k === 'Levels') p.masterParameters.gamma = 1.6;
        if (k === 'Curves')
          p.masterSpline = require('/geometry').Spline.createFromPoints([
            { x: 0, y: 0 },
            { x: 0.5, y: 0.8 },
            { x: 1, y: 1 },
          ]);
        if (k === 'ColourBalance') p.values[1].cyanRed = 0.5;
        if (k === 'SelectiveColour') p.weights[4].cyanWeight = 0.8;
        if (k === 'HSLShift') p.masterParameters = { ...p.masterParameters, hueShift: 0.4 };
        def.parameters = p;
      }
      const inv = add(def);
      function sample() {
        const cmd = C.createMergeVisible();
        d.executeCommand(cmd);
        const z = cmd.newNodes[0];
        const buf = z.rasterInterface.createCompatibleBuffer(true);
        const data = Array.from(new Uint8Array(buf.buffer).slice(4 * 650, 4 * 650 + 4));
        d.undo();
        return data;
      }
      const expected = sample();
      d.selection = [inv];

      runConversion();
      const z = d.selection.at(0).node,
        actual = sample();
      if (
        !z.isShapeNode ||
        z.isSameNode(a) ||
        z.children.length ||
        a.isVisible ||
        a.brushFillDescriptor.fill.colour.rgba8.r !== 48 ||
        expected.some((v, i) => actual[i] !== v)
      )
        throw Error(k + ' mismatch ' + expected + ' vs ' + actual);
      console.log(k, expected, actual, 'PASS');
    } finally {
      d.close();
    }
  })();
}
`);
