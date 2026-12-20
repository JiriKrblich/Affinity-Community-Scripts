const {catalog, repo} = require('./catalog.cjs');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const {setTimeout: wait} = require('node:timers/promises');
const gh = (...args) => execFileSync('gh', args, {encoding:'utf8'});
const tag = process.env.PILOT_TAG || 'pilot-' + process.env.GITHUB_RUN_ID + '-' + process.env.GITHUB_RUN_ATTEMPT;
const scripts = catalog().slice(0,5);
assert.equal(scripts.length, 5);
if (!process.env.PILOT_TAG) gh('release','create',tag,'--target',process.env.GITHUB_SHA,'--prerelease',
   '--title','Download counter test (ignore)','--notes','Excluded from catalog statistics.',
   ...scripts.map(s => s.path));

function counts() {
  const assets = JSON.parse(gh('api','repos/'+repo+'/releases/tags/'+tag)).assets;
  assert.equal(assets.length, 5);
  return scripts.map(s => assets.find(a => a.name === s.path.slice(8)).download_count);
}

async function pilot() {
  console.log('Baseline', counts());
  if (!process.env.PILOT_TAG) for (const [i,s] of scripts.entries()) {
    const url = 'https://github.com/'+repo+'/releases/download/'+tag+'/'+s.path.slice(8);
    const method = i === 0 ? 'HEAD' : 'GET';
    for (let j=0; j < (i===2 ? 2 : 1); j++) {
      const response = await fetch(url,{method,signal:AbortSignal.timeout(30000)});
      assert(response.ok && response.redirected);
      if (method === 'GET') {
        assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'),s.sha256);
      }
    }
  }
  for (let i=0; i<60; i++) {
    await wait(20000);
    const values = counts();
    console.log('HEAD, GET, two GETs, GET, GET:',values);
    if (values.slice(1).every(n => n>0)) return;
  }
  throw Error('Missing GitHub download counts');
}
pilot().catch(error => { console.error(error); process.exitCode = 1; });
