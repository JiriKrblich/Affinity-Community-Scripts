const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {catalog,repo} = require('./catalog.cjs');

test('publish all assets, paginate GitHub responses, refresh counts without re-upload',async t=>{
  const sha = 'a'.repeat(40);
  Object.assign(process.env,{GITHUB_SHA:sha,GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main'});
  let ref, file, published = false;
  const assets = [];
  const json = Response.json.bind(Response);
  const missing = () => new Response(null,{status:404});
  t.mock.method(global,'fetch',async (url,{method,body})=>{
    const route = new URL(url).pathname.slice(('/repos/'+repo).length);
    if(route==='/git/ref/heads/main') return json({object:{sha}});
    if(route==='/git/ref/heads/distribution') return ref ? json(ref) : missing();
    if(route==='/git/refs') return json(ref=JSON.parse(body));
    if(route==='/contents/distribution.json'){
      if(method==='GET') return file ? json(file) : missing();
      const request = JSON.parse(body);
      assert.equal(request.sha,file?.sha);
      assert.equal(request.branch,'distribution');
      file = {content:request.content,sha:'snapshot'};
      return json({});
    }
    if(route.startsWith('/releases/tags/')) return missing();
    if(route==='/releases') return json(method==='GET'?[]:{id:42,draft:true});
    if(route==='/releases/42/assets'){
      const params = new URL(url).searchParams;
      if(method==='GET'){
        const start = (Number(params.get('page'))-1)*100;
        return json(assets.slice(start,start+100));
      }
      assert(!published);
      const asset = {name:params.get('name'),download_count:0,
        digest:'sha256:'+createHash('sha256').update(body).digest('hex')};
      assets.push(asset);
      return json(asset);
    }
    assert.equal(route,'/releases/42');
    assert.equal(method,'PATCH');
    published = true;
    return json({});
  });
  const main = require('./publish.cjs');
  await main(async()=>{});
  assert(published);
  assert.equal(assets.length,catalog().length);
  assets.at(-1).download_count=7;
  await main(async()=>{});
  const state = JSON.parse(Buffer.from(file.content,'base64'));
  assert.equal(state.entries.at(-1).downloads,7);
  assert.equal(state.snapshots.length,1);
});
