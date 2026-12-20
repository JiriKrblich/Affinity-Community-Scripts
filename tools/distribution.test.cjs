const test = require('node:test');
const assert = require('node:assert/strict');
const {catalog} = require('./catalog.cjs');
const {plan,summarize} = require('./distribution.cjs');
const scripts = catalog();
test('duplicate sources and ids fail', () => {
  const item = require('../registry.json').scripts[0];
  assert.throws(()=>catalog([item,item]));
});
test('all scripts round-trip without republishing', () => {
  const history = scripts.map(s=>({...s,tag:'test',count:0}));
  const state = summarize(scripts,history,[]);
  assert.equal(state.entries.length,scripts.length);
  assert.deepEqual(plan(scripts,history),[]);
  assert.throws(()=>plan([{...scripts[0],sha256:'changed'}],history));
  assert.throws(()=>plan([{...scripts[0],version:'0'}],history));
  assert.equal(plan([{...scripts[0],version:'9999'}],history).length,1);
});
test('rolling counts across releases survive day boundaries', () => {
  const s = scripts[0], day=86400000;
  const old = {...s,version:'old',count:5};
  const first = summarize([s],[old,{...s,count:0}],[],0);
  const second = summarize([s],[old,{...s,count:9}],first.snapshots,23*day);
  const last = summarize([s],[old,{...s,count:12}],second.snapshots,30*day);
  const {downloads,week,month} = last.entries[0];
  assert.deepEqual([downloads,week,month],[17,3,12]);
});
