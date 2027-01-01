'use strict';
const {execFileSync} = require('node:child_process');
const {runInNewContext} = require('node:vm');
const os = require('node:os');
const {records,queries,schema} = require('./queries.es.v1.json');
const commit = '2468cfdcf4fedf617b000da95c58cfc4c0093c0c';
const path = require('node:path');
const source = execFileSync('git',['show',commit+':public/retrieve.js'],{cwd:__dirname, encoding:'utf8'});
// Load both versions with the same VM setup and data for fair timing.
function load(code) {
  const box = {module:{}};
  runInNewContext(code,box);
  return box.module.exports;
}
function measure(engine) {
  const latencies = [];
  let recall=0, mrr=0, positive=0, falsePositives=0;
  for(let i=0;i<60;i++) for (const [q,expected,before] of queries) {
    const options = before ? {asOf:Date.parse(before)-1} : {};
    const start = performance.now();
    const results = engine.search(records,q,options);
    if(i>=10)latencies.push(performance.now()-start);
    if(i!==0)continue;
    const ids = results.map(row=>row.entry.id);
    if(expected.length){
      positive++;
      recall += expected.filter(id=>ids.slice(0,5).includes(id)).length/expected.length;
      const first=ids.findIndex(id=>expected.includes(id));
      if(first!==-1)mrr += 1/(first+1);
    }else if(ids.length)falsePositives++;
  }
  latencies.sort((x,y)=>x-y);
  const pct=p=>+latencies[Math.ceil(p*latencies.length)-1].toFixed(4);
  return {positive,negative:queries.length-positive,recallAt5:+(recall/positive).toFixed(4),
    mrr:+(mrr/positive).toFixed(4),falsePositives,p50_ms:pct(.50),p95_ms:pct(.95)};
}
console.log(JSON.stringify({schema,records:records.length,queries:queries.length,
  node:process.version,platform:process.platform,arch:os.arch(),commit,
  initial:measure(load(source)),current:measure(load(require('node:fs').readFileSync(path.join(__dirname,'../public/retrieve.js'),'utf8')))},null,2));
