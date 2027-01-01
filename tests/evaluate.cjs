'use strict';
// Synthetic inputs only. Never read a notebook, downloaded model, or user profile.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {runInNewContext}=require('node:vm');
const {serialize}=require('node:v8');
const corpus=require('./evidence.v2.json');
const {schema,records}=corpus;
const baseline='1002668010ac8f42fca8cce53f85e8f12a42b378';
const flags=new Set(process.argv.slice(2));
for(const flag of flags)assert.ok(['--development','--apple','--details'].includes(flag),'Unknown flag');
const partitions=flags.has('--development')?['development']:['development','reserved'];
const questions=partitions.flatMap(p=>corpus[p]);
assert.equal(corpus.synthetic,true);
for(const [group,text,expected,cut] of questions){
  assert.ok(group&&text&&(!cut||Number.isFinite(Date.parse(cut))));
  for(const id of expected)assert.ok(records.some(r=>r.id===id&&(!cut||r.occurredAt<cut)));
}
function load(source){
  const box={module:{}};
  runInNewContext(source,box);
  return box.module.exports;
}
const old=load(execFileSync('git',['show',baseline+':public/retrieve.js'],{cwd:__dirname,encoding:'utf8'}));
const current=load(fs.readFileSync(path.join(__dirname,'../public/retrieve.js'),'utf8'));
const round=v=>+v.toFixed(4);
function percentile(values){
  const data=values.slice().sort((a,b)=>a-b);
  const pct=p=>round(data[Math.ceil(p*data.length)-1]);
  return {p50:pct(.50),p95:pct(.95)};
}
function models(){
  if(!flags.has('--apple'))return [];
  if(process.platform!=='darwin')throw Error('Use --apple on macOS with Swift and installed Natural Language models.');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'memory embedding test '));
  try{
    const exe=path.join(dir,'sentences');
    execFileSync('swiftc',['-O','-module-cache-path',process.env.CLANG_MODULE_CACHE_PATH||path.join(dir,'cache'),
      path.join(__dirname,'sentences.swift'),'-o',exe],{timeout:120000});
    const input=JSON.stringify({records:records.map(r=>current.searchable(r)),queries:questions.map(q=>q[1])});
    const result=JSON.parse(execFileSync(exe,[],{input,maxBuffer:40*1024*1024,timeout:120000}));
    assert.ok(result.length,'No complete local sentence embedding profile. No data reported for Apple.');
    return result;
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
function totals(cases){
  const positive=cases.filter(x=>x.relevant);
  const avg=key=>positive.length?round(positive.reduce((sum,c)=>sum+c[key],0)/positive.length):null;
  return {positive:positive.length,negative:cases.length-positive.length,recallAt5:avg('recall'),
    mrr:avg('rank'),falsePositives:cases.filter(x=>!x.relevant&&x.ids.length).length};
}
function run(engine,rows,opts,partition,offset){
  const times=[],samples=[],cases=[],queries=corpus[partition];
  for(let pass=0;pass<15;pass++)for(let i=0;i<queries.length;i++){
    const [group,text,expected,cut]=queries[i], opt=opts[offset+i]||{};
    const config=cut?{...opt,asOf:Date.parse(cut)-1}:opt;
    const start=performance.now();
    const results=engine.search(rows,text,config);
    const ms=performance.now()-start;
    if(pass>=5){times.push(ms);if(pass<10)samples.push(ms)}
    if(pass)continue;
    const ids=results.slice(0,5).map(hit=>hit.entry.id);
    const index=results.findIndex(hit=>expected.includes(hit.entry.id));
    cases.push({group,text,ids,relevant:expected.length,rank:index<0?0:1/(index+1),
      recall:expected.length?expected.filter(id=>ids.includes(id)).length/expected.length:0});
  }
  const byGroup=Object.fromEntries([...new Set(cases.map(c=>c.group))].map(group=>
    [group,totals(cases.filter(c=>c.group===group))]));
  return {...totals(cases),rankingMs:percentile(times),byGroup,...(flags.has('--details')?{cases}:{}),samples};
}
const profiles={};
for(const model of [null,...models()]){
  const meta=model?{provider:model.provider,model:model.model,dimensions:model.dimensions}:{};
  const vectors=model?model.vectors.map(vector=>{
    const v=current.embedding({...meta,vector});
    assert.ok(v.vector);return v;
  }):[];
  if(model)assert.equal(vectors.length,records.length+questions.length);
  const rows=records.map((r,i)=>({...r,...vectors[i]}));
  const options=vectors.slice(records.length);
  const profile=profiles[model?.model||'local-text']={
    ...meta,additionalV8Bytes:serialize(rows).length-serialize(records.map(r=>({...r}))).length,
    additionalJsonBytes:Buffer.byteLength(JSON.stringify(rows))-Buffer.byteLength(JSON.stringify(records)),
    ...(model?{indexMs:round(model.buildMs)}:{})};
  let offset=0;
  for(const part of partitions){
    const queries=corpus[part],size=queries.length;
    const before=run(old,rows,options,part,offset),after=run(current,rows,options,part,offset);
    const timed=profile[part]={before,after};
    if(model){
      const latencies=model.queryMs.flatMap(pass=>pass.slice(offset,offset+size));
      timed.inferenceMs=percentile(latencies);
      for(const report of [before,after]){
        assert.equal(report.samples.length,latencies.length);
        report.estimatedCombinedMs=percentile(report.samples.map((v,i)=>v+latencies[i]));
      }
    }
    delete before.samples;delete after.samples;
    offset+=size;
  }
}
console.log(JSON.stringify({schema,baseline,records:records.length,questions:questions.length,
  node:process.version,platform:process.platform,arch:os.arch(),profiles},null,2));
