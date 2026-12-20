const assert = require('node:assert/strict');

function newer(a,b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i=0;i<Math.max(x.length,y.length);i++) {
    const diff = (x[i] || 0) - (y[i] || 0);
    if (diff) return diff > 0;
  }
  return false;
}

function plan(scripts, history) {
  const versions = new Map(history.map(item => [item.id+'@'+item.version,item]));
  return scripts.filter(script => {
    const known = versions.get(script.id+'@'+script.version);
    if (!known) {
      assert(history.every(old => old.id !== script.id || newer(script.version,old.version)),
        'Expected a higher version for '+script.id);
      return true;
    }
    assert.equal(known.sha256,script.sha256,'Bump version for '+script.id);
    return false;
  });
}

// Keep the first sample of each UTC day. Totals include older versions.
function summarize(scripts, history, previous, now = Date.now()) {
  const day = Math.floor(now / 86400000);
  const totals = new Map();
  for (const {id,count} of history) {
    assert(Number.isSafeInteger(count) && count >= 0);
    totals.set(id,(totals.get(id) || 0)+count);
  }
  const snapshots = previous.filter(sample => sample.day >= day-31);
  if (snapshots.at(-1)?.day !== day) snapshots.push({day, counts:Object.fromEntries(totals)});
  const entries = scripts.map(({id,version,url,sha256}) => {
    const asset = history.find(a => a.id === id && a.version === version);
    assert(asset && asset.sha256 === sha256);
    const downloads = totals.get(id);
    const recent = days => {
      const sample = snapshots.findLast(s => s.day <= day-days);
      return downloads - (sample?.counts[id] ?? 0);
    };
    return {id,version,url,sha256,tag:asset.tag,downloads,week:recent(7),month:recent(30)};
  });
  return {schema:1,updated:new Date(now).toISOString(),entries,history,snapshots};
}
module.exports = {plan,summarize};
