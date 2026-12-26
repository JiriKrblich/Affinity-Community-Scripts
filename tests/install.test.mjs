import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { messageURL, published, verifiedSource, saveScript } from '../docs/install.js';

const script = {
    id: 'my-script', name: 'My Script', version: '1.0', description: 'Example',
    download_url: 'https://raw.githubusercontent.com/JiriKrblich/Affinity-Community-Scripts/main/scripts/my-script.js'
};
const code = '// Test script';
const entry = { ...script, url: script.download_url, sha256: createHash('sha256').update(code).digest('hex') };

test('only install the published revision and exact bytes from the official repository', async t => {
    assert.equal(published(script, undefined), false);
    for (const change of [{version: '2'}, {id: 'different'}, {url: 'https://example.com/other.js'}]) {
        assert.equal(published(script, {...entry,...change}), false);
    }
    const url = 'https://raw.githubusercontent.com/foo/bar/main/scripts/my-script.js';
    assert.equal(published({...script,download_url:url}, {...entry,url}),false);
    t.mock.method(globalThis, 'fetch', async () => new Response(code));
    assert.equal(await verifiedSource(script,entry), code);
    await assert.rejects(verifiedSource(script,{...entry,sha256:'0'.repeat(64)}), /differs/);
});

test('the session address stays on the loopback server and uses its message endpoint', () => {
    const base = 'http://[::1]:6767/sse';
    const path = '/message?session_id=test';
    assert.equal(messageURL(base,path),'http://[::1]:6767'+path);
    for (const bad of ['https://example.org'+path,'http://[::1]:1234'+path,'/other?session_id=x','/message']) {
        assert.throws(() => messageURL(base,bad));
    }
});

function mockSession(replies = {}) {
    const calls = [];
    return {
        calls,
        async post(body) { assert.equal(body.method, 'notifications/initialized'); },
        async request(method, params) {
            if (method === 'initialize') return {};
            assert.equal(method,'tools/call');
            calls.push(params);
            if (replies[params.name]) return replies[params.name](params.arguments);
            if (params.name === 'read_library_script') return {isError:true,content:[{text:'Script not found'}]};
            return {content:[]};
        }
    };
}

test('install saves once and never executes code', async () => {
    const session = mockSession();
    assert.equal(await saveScript(session,script,code),'saved');
    assert.deepEqual(session.calls.filter(c=>!c.name.startsWith('read_') && !c.name.startsWith('list_')), [
        {name:'save_script_to_library', arguments:{title:script.name,description:script.description,code}}
    ]);
});

test('a visible or hidden duplicate blocks installation', async () => {
    for (const replies of [
        {list_library_scripts:()=>({content:[{text:'Another, My Script'}]})},
        {read_library_script:({title})=>title==='my-script.js' ? {content:[{text:code}]} : {isError:true,content:[{text:'Script not found'}]}}
    ]) {
        const session=mockSession(replies);
        assert.equal(await saveScript(session,script,code),'existing');
        assert(!session.calls.some(c=>c.name==='save_script_to_library'));
    }
});

test('permission failures stop installation and lost save replies never trigger a retry', async () => {
    const denied=mockSession({read_library_script:()=>({isError:true,content:[{text:'Denied'}]})});
    await assert.rejects(saveScript(denied,script,code),/duplicates/);
    assert(!denied.calls.some(c=>c.name==='save_script_to_library'));
    const lost=mockSession({save_script_to_library:()=>{throw Error('offline')}});
    await assert.rejects(saveScript(lost,script,code),/not confirmed/);
    assert.equal(lost.calls.filter(c=>c.name==='save_script_to_library').length,1);
});
