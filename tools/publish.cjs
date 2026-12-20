const assert = require('node:assert/strict');
const fs = require('node:fs');
const {setTimeout: wait} = require('node:timers/promises');
const {catalog,repo} = require('./catalog.cjs');
const {plan,summarize} = require('./distribution.cjs');
const sha = process.env.GITHUB_SHA;
const branch = 'distribution';
const file = '/contents/distribution.json';
const name = s => s.id+'-v'+s.version+'.js';

async function api(path, method='GET', body, optional=false) {
  const upload = Buffer.isBuffer(body);
  const base = upload ? 'https://uploads.github.com' : 'https://api.github.com';
  const response = await fetch(base+'/repos/'+repo+path,{
    method, redirect:'error', signal:AbortSignal.timeout(60000),
    headers:{Authorization:'Bearer '+process.env.GH_TOKEN,
      'Content-Type':upload?'application/octet-stream':'application/json'},
    body:upload ? body : JSON.stringify(body)
  });
  if (optional && response.status===404) return null;
  if (!response.ok) throw Error(path+' '+response.status+' '+(await response.text()).slice(0,300));
  return response.json();
}

async function assets(id) {
  const result = new Map();
  for(let page=1;;page++){
    const batch = await api('/releases/'+id+'/assets?per_page=100&page='+page);
    for(const asset of batch) result.set(asset.name,asset);
    if(batch.length<100) return result;
  }
}

async function publish(changes,history,pause) {
  const tag = 'scripts-'+sha;
  let release = await api('/releases/tags/'+tag,'GET',undefined,true);
  if (!release) {
    // Draft tags are not always returned by the public tag endpoint.
    release = (await api('/releases?per_page=100')).find(r => r.draft && r.tag_name === tag);
  }
  if (!release) {
    release = await api('/releases','POST',{tag_name:tag,target_commitish:sha,
      name:'Community scripts · '+sha.slice(0,8),draft:true});
  }
  const existing = await assets(release.id);
  for (const [i,s] of changes.entries()) {
    let asset = existing.get(name(s));
    if (!asset) {
      assert(release.draft);
      asset = await api('/releases/'+release.id+'/assets?name='+encodeURIComponent(name(s)),
        'POST',fs.readFileSync(s.path));
      await pause(1000);
    }
    assert.equal(asset.digest,'sha256:'+s.sha256,name(s));
    history.push({id:s.id,version:s.version,sha256:s.sha256,tag,release:release.id,count:0});
    if (i%10===0) console.log(i+1,'of',changes.length);
  }
  if(release.draft) await api('/releases/'+release.id,'PATCH',{draft:false,make_latest:'false'});
}

async function main(pause = wait){
  assert.equal(process.env.GITHUB_REPOSITORY,repo);
  assert.equal(process.env.GITHUB_REF,'refs/heads/main');
  const scripts = catalog();
  if ((await api('/git/ref/heads/main')).object.sha !== sha) throw Error('Stale checkout');
  if (!await api('/git/ref/heads/'+branch,'GET',undefined,true)) {
    await api('/git/refs','POST',{ref:'refs/heads/'+branch,sha});
  }
  const prior = await api(file+'?ref='+branch,'GET',undefined,true);
  const state = prior ? JSON.parse(Buffer.from(prior.content,'base64')) : {history:[],snapshots:[]};
  const changes = plan(scripts,state.history);
  if(changes.length) await publish(changes,state.history,pause);
  const releases = new Map();
  for(const item of state.history) {
    if(!releases.has(item.release)) releases.set(item.release,await assets(item.release));
    const asset = releases.get(item.release).get(name(item));
    assert.equal(asset.digest,'sha256:'+item.sha256);
    assert(asset.download_count>=item.count);
    item.count = asset.download_count;
  }
  const next = summarize(scripts,state.history,state.snapshots);
  if ((await api('/git/ref/heads/main')).object.sha !== sha) throw Error('Newer catalog pending');
  const content = Buffer.from(JSON.stringify(next)).toString('base64');
  await api(file,'PUT',{branch,sha:prior?.sha,content,message:'Refresh community script downloads'});
  console.log(next.entries.length,'scripts indexed');
}
module.exports = main;
if(require.main === module) main().catch(error=>{console.error(error);process.exitCode=1;});
