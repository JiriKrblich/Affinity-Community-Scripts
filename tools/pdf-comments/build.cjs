// Build with pdf-lib@1.17.1 and esbuild@0.28.2 installed in the build environment.
const fs = require('node:fs'),
  path = require('node:path');
const root = path.dirname(require.resolve('pdf-lib/package.json'));
const read = (p) => fs.readFileSync(p, 'utf8');
if (require(path.join(root, 'package.json')).version !== '1.17.1') throw Error('Use pdf-lib 1.17.1');
require('esbuild')
  .build({
    stdin: {
      contents:
        "export {default as Parser} from 'src/core/parser/PDFParser';export {default as Name} from 'src/core/objects/PDFName';",
      resolveDir: root,
    },
    alias: { src: path.join(root, 'src') },
    bundle: true,
    format: 'iife',
    globalName: 'pdfCore',
    target: 'es2020',
    minify: true,
    write: false,
    metafile: true,
    plugins: [
      {
        name: 'read-only-sync',
        setup(b) {
          b.onLoad({ filter: /\.ts$/ }, ({ path: p }) => {
            let contents = read(p);
            if (p.endsWith('utils/objects.ts'))
              contents = contents.replace(
                "import { FontNames } from '@pdf-lib/standard-fonts';",
                'const FontNames={};',
              );
            // No event loop in Affinity. Parsing is synchronous with the default infinite tick interval.
            if (/PDF(ObjectStream)?Parser\.ts$/.test(p)) contents = contents.replace(/\b(async|await) /g, '');
            if (p.endsWith('PDFContext.ts') || p.endsWith('PDFFlateStream.ts'))
              contents = contents.replace(
                "import pako from 'pako';",
                "const pako={deflate(){throw Error('Read only')}};",
              );
            if (p.endsWith('DecodeStream.ts'))
              contents = contents.replace(
                'ensureBuffer(requested: number) {',
                "$& if(requested>33554432) throw Error('Object stream too large');",
              );
            return { loader: 'ts', contents };
          });
        },
      },
    ],
  })
  .then((r) => {
    const extra = Object.keys(Object.values(r.metafile.outputs)[0].inputs).filter(
      (k) => !k.includes('pdf-lib/src/') && k !== '<stdin>',
    );
    if (extra.length) throw Error('Unexpected dependencies ' + extra);
    const main = read(path.join(__dirname, 'import.js'));
    const license = [
      'pdf-lib 1.17.1, modified for synchronous read-only parsing and bounded stream buffers.',
      read(root + '/LICENSE.md'),
      'Includes stream decoders adapted from PDF.js, copyright 2012 Mozilla Foundation, and XPDF, copyright 1996-2003 Glyph & Cog, LLC.',
      read(__dirname + '/Apache-2.0.txt'),
    ].join('\n');
    fs.writeFileSync(
      path.join(__dirname, '../../scripts/pdf-review-import.js'),
      main.replace('// PDF_CORE', () => r.outputFiles[0].text) + '\n/*\n' + license + '\n*/\n',
    );
  });
