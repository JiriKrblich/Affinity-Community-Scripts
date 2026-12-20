const fs = require('node:fs');
const { compileFunction } = require('node:vm');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

const repo = 'JiriKrblich/Affinity-Community-Scripts';
const raw = 'https://raw.githubusercontent.com/' + repo + '/main/scripts/';
// Only these exact, already broken revisions can be skipped.
const excluded = new Map([
  ['hangingcharsandprepositions', '049da7f7be03b77b9518d5b0d931a6b271a97d95e5591593e12b257e50554f75'],
  ['betterfilltext', '40297bee01b769385d1299104b5a1be07a8fee7d3f8127b39e437de269f36ac1'],
]);

function catalog(scripts = require('../registry.json').scripts) {
  const files = new Set(fs.readdirSync('scripts'));
  const ids = new Set(), urls = new Set(), result = [];
  for (const {id, version, download_url: url} of scripts) {
    for (const value of [id, version]) {
      assert(typeof value === 'string' && /^[a-zA-Z0-9_][\w.-]*$/.test(value), String(value));
    }
    assert(/^\d+(\.\d+)*$/.test(version),version);
    const filename = url.slice(raw.length);
    assert(url.startsWith(raw) && files.has(filename) && filename.endsWith('.js'), url);
    assert(!ids.has(id) && !urls.has(url), 'Duplicate ' + id);
    ids.add(id);
    urls.add(url);
    const path = 'scripts/' + filename;
    assert(fs.lstatSync(path).isFile(), path);
    const data = fs.readFileSync(path);
    const sha256 = createHash('sha256').update(data).digest('hex');
    if (excluded.get(id) === sha256) {
      console.warn('Skipped invalid syntax:', id);
      continue;
    }
    compileFunction(data.toString(), [], {filename});
    result.push({id, version, url, sha256, path});
  }
  return result;
}

module.exports = {repo, catalog};
if (require.main === module) console.log(catalog().length, 'eligible scripts');
