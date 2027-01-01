'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {IDBFactory,IDBObjectStore}=require('fake-indexeddb');
const Book=require('../public/book.js');
const {embedding}=require('../public/retrieve.js');
const vector=embedding({provider:'fixture',model:'contraste:v1',dimensions:2,vector:[1,0]});
const base={id:'a',text:'Funda en el cajón',occurredAt:'2027-01-19T13:00:00Z',source:'Manual'};
const draft={...base,generation:0,id:'draft'};
const updated={...base,id:'b',text:'Funda en la mochila',replaces:'a',occurredAt:'2027-01-21T13:00:00Z'};
const media={photo:'data:image/jpeg;base64,/9j/2Q==',audio:'data:audio/webm;codecs=opus;base64,YQ=='};

test('migrates the previous events store without rebuilding or discarding history',async()=>{
  const factory=new IDBFactory();
  await new Promise((ok,no)=>{
    const req=factory.open('real-world-memory-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('events',{keyPath:'id'}).add({...base,...media});
    req.onerror=()=>no(req.error);
    req.onsuccess=()=>{req.result.close();ok()};
  });
  const db=await Book.open(factory);
  assert.deepEqual(await db.view(),{rows:[{...base,...media}],drafts:[],generation:0});
  db.close();
});
test('recover media drafts after restart and never overwrite another tab',async()=>{
  const factory=new IDBFactory(), first=await Book.open(factory);
  const local={...draft,...media};
  await first.writeDraft(local,0);first.close();
  const recovered=await Book.open(factory), tab=await Book.open(factory);
  const stored=(await recovered.view()).drafts[0];
  assert.deepEqual(stored,{...local,revision:1});
  await tab.writeDraft({...stored,text:'nueva edición'},1);
  await assert.rejects(recovered.writeDraft(local,1),/pestaña/);
  await assert.rejects(recovered.commit(local,1,base),/pestaña/);
  await tab.commit(stored,2,{...base,...media});
  assert.deepEqual((await recovered.view()).drafts,[]);
  await assert.rejects(recovered.writeDraft(local,1),/pestaña/);
  recovered.close();tab.close();
});
test('clear and removal invalidate stale drafts and late model replies',async()=>{
  const db=await Book.open(new IDBFactory());
  await db.commit(draft,0,{...base,...media,...vector});
  await db.writeDraft({...draft,replaces:'a'},0);
  await db.remove('a');
  await assert.rejects(db.updateIndex(base,vector),/cambiado/);
  await assert.rejects(db.writeDraft({...draft,replaces:'a'},0),/borrado/);
  assert.deepEqual(await db.view(),{rows:[],drafts:[],generation:0});
  await db.commit(draft,0,{...base,...media,...vector});
  await db.writeDraft({...draft,...media},0);
  await db.clear();
  await assert.rejects(db.commit(draft,0,base),/pestaña/);
  await assert.rejects(db.writeDraft(draft,0),/pestaña/);
  assert.deepEqual(await db.view(),{rows:[],drafts:[],generation:1});
  db.close();
});
test('removing a middle revision reconnects the chain and protects the rest',async()=>{
  const db=await Book.open(new IDBFactory());
  const last={...updated,id:'c',replaces:'b',text:'En el equipaje'};
  await db.commit(draft,0,base);
  await db.commit(draft,0,{...updated,...vector,...media});
  await assert.rejects(db.commit(draft,0,{...updated,id:'x'}),/versión/);
  await db.commit(draft,0,last);
  await db.remove('b');
  assert.deepEqual((await db.view()).rows,[base,{...last,replaces:'a'}]);
  db.close();
});
test('resume reindexing all versions without generating new history',async()=>{
  const db=await Book.open(new IDBFactory());
  await db.commit(draft,0,base);
  await db.commit(draft,0,updated);
  const calls=[];
  const encode=async text=>{calls.push(text);return vector};
  let completed=0;
  const run=async active=>Book.reindex((await db.view()).rows,encode,db.updateIndex,active,n=>{completed=n});
  await run(()=>completed<1);
  assert.deepEqual((await db.view()).rows,[{...base,...vector},updated]);
  await run(()=>true);
  assert.deepEqual(calls,['índice local',base.text,'índice local',updated.text]);
  assert.deepEqual((await db.view()).rows,[{...base,...vector},{...updated,...vector}]);
  await run(()=>true);
  assert.equal(calls.length,5);
  db.close();
});
test('abort indexing on mismatched profiles and keep records intact',async()=>{
  await assert.rejects(Book.reindex([base],async text=>text===base.text?{...vector,provider:'other'}:vector,
    ()=>assert.fail(),()=>true,()=>{}),/modificado/);
  await assert.rejects(Book.reindex([base],async()=>({}),()=>assert.fail(),()=>true,()=>{}),/no disponible/);
});
test('round trip a full notebook without embeddings or extra fields',async()=>{
  const payload=Book.backup([{...base,...media,...vector,secret:'omit'},updated]);
  const expected=[{...base,...media},updated];
  assert.deepEqual(payload.records,expected);
  assert.deepEqual(Book.card({...updated,...vector}),{schema:'memory/v1',record:updated});
  const db=await Book.open(new IDBFactory());
  const preview=Book.plan(payload,[]);
  await db.restore(payload,preview);
  const restored=(await db.view()).rows;
  assert.deepEqual(restored,expected);
  const repeated=Book.plan(payload,restored);
  assert.equal(repeated.duplicates,2);
  await db.restore(payload,repeated);
  assert.deepEqual((await db.view()).rows,expected);
  assert.equal(Book.plan(Book.card(updated),[]).detached,1);
  db.close();
});
test('reject malformed media, vectors, version forks, cycles and ID collisions',()=>{
  const payload=Book.backup([base,updated]);
  for(const extra of [{photo:'https://remote.invalid'},{audio:'data:text/html;base64,YQ=='},
    {photo:'data:image/jpeg;base64,NA=='},{replaces:'missing'},{id:'a'},{vector:[1]},{text:''},
    {occurredAt:'2027-02-31T12:00:00Z'}]){
    assert.throws(()=>Book.plan({...payload,records:[base,{...updated,...extra}]},[]));
  }
  assert.throws(()=>Book.plan({...payload,schema:'future/v5'},[]));
  assert.throws(()=>Book.plan({...payload,records:[{...base,replaces:'b'},updated]},[]),/ciclo/);
  assert.throws(()=>Book.plan(payload,[{...updated,id:'c'}]),/bifurcado/);
  assert.throws(()=>Book.plan(payload,[{...base,text:'conflicto'}]),/identificador/);
});
test('quota error on final insert rolls back every record, stale preview also fails',async()=>{
  const db=await Book.open(new IDBFactory());
  const payload=Book.backup([base,updated]), preview=Book.plan(payload,[]);
  const add=IDBObjectStore.prototype.add;
  try{
    IDBObjectStore.prototype.add=function(value){
      if(value.id==='b')throw new DOMException('Cuota','QuotaExceededError');
      return add.call(this,value);
    };
    await assert.rejects(db.restore(payload,preview),e=>e.name==='QuotaExceededError');
    assert.deepEqual((await db.view()).rows,[]);
  }finally{IDBObjectStore.prototype.add=add}
  await db.commit(draft,0,base);
  await assert.rejects(db.restore(payload,preview),/cambiado/);
  assert.deepEqual((await db.view()).rows,[base]);
  db.close();
});
test('one capture ID cannot be saved twice from the same source',async()=>{
  const db=await Book.open(new IDBFactory());
  const rec={...base,...media,captureId:'demo-1',captureSource:'synthetic'};
  await db.commit(draft,0,rec);
  await assert.rejects(db.commit(draft,0,{...rec,id:'b'}),/foto/);
  assert.deepEqual((await db.view()).rows,[rec]);
  db.close();
});
test('two interruptions across restarts preserve evidence, reset indexes after restore and change encoder safely',async()=>{
  const factory=new IDBFactory(), fresh=new IDBFactory();
  let db=await Book.open(factory);
  const originals=[{...base,...media},updated,{...base,id:'c',text:'Funda corregida',replaces:'b'}];
  for(const r of originals)await db.commit(draft,0,r);
  const original=Book.backup((await db.view()).rows);
  const calls=[];
  for(const stop of [1,2,3]){
    let count=0;
    await Book.reindex((await db.view()).rows,async text=>{if(text!=='índice local')calls.push(text);return vector},
      db.updateIndex,()=>count<stop,n=>{count=n});
    db.close();db=await Book.open(factory);
    const {rows}=await db.view();
    assert.equal(rows.filter(r=>r.vector).length,stop);
    assert.deepEqual(Book.backup(rows),original);
  }
  assert.deepEqual(calls,originals.map(r=>r.text));
  const recipient=await Book.open(fresh);
  await recipient.restore(original,Book.plan(original,[]));
  assert.deepEqual((await recipient.view()).rows,originals);
  const replacement=embedding({provider:'alternate',model:vector.model,vector:[1,1,1],dimensions:3});
  await Book.reindex((await db.view()).rows,async()=>replacement,db.updateIndex,()=>true,()=>{});
  assert.deepEqual((await db.view()).rows,originals.map(r=>({...r,...replacement})));
  await db.remove('b');
  assert.equal((await db.view()).rows.find(r=>r.id==='c').replaces,'a');
  await db.clear();
  assert.deepEqual((await db.view()).rows,[]);
  assert.deepEqual((await recipient.view()).rows,originals);
  db.close();recipient.close();
});
test('a restore checks capture identity across both the file and existing records',async()=>{
  const db=await Book.open(new IDBFactory());
  const record={...base,...media,captureId:'1',captureSource:'glasses'};
  const alias={...record,id:'another'};
  assert.throws(()=>Book.plan(Book.backup([record,alias]),[]),/foto/);
  const payload=Book.card(alias), preview=Book.plan(payload,[]);
  await db.commit(draft,0,record);
  await assert.rejects(db.restore(payload,preview),/foto/);
  assert.deepEqual((await db.view()).rows,[record]);
  assert.equal(Book.plan(Book.card(record),[record]).duplicates,1);
  assert.equal(Book.plan(Book.card({...alias,captureSource:'other'}),[record]).additions.length,1);
  db.close();
});
test('a full backup must not exceed the import record limit',()=>{
  assert.throws(()=>Book.backup(Array(10001).fill(base)),/10.000/);
});
test('a concurrent clear invalidates an import preview even if all rows were new',async()=>{
  const factory=new IDBFactory(), first=await Book.open(factory), other=await Book.open(factory);
  const snapshot=await first.view(), payload=Book.card(base), plan=Book.plan(payload,snapshot.rows);
  await other.clear();
  await assert.rejects(first.restore(payload,plan,snapshot.generation),/Recarga/);
  assert.deepEqual((await first.view()).rows,[]);
  first.close();other.close();
});
test('reindexing preserves export validity and a changed draft blocks stale deletion',async()=>{
  const db=await Book.open(new IDBFactory());
  await db.commit(draft,0,base);
  const snapshot=await db.view();
  await db.updateIndex(base,vector);
  assert.deepEqual(await db.exportCopy(snapshot),Book.backup([base]));
  await db.writeDraft({...draft,replaces:base.id},0);
  await assert.rejects(db.remove(base.id,snapshot),/Recarga/);
  assert.equal((await db.view()).drafts.length,1);
  db.close();
});
