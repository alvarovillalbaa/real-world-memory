const test=require('node:test'), assert=require('node:assert/strict');
const {search,cosine}=require('../public/retrieve.js');
const entries=[
  {id:'a',text:'El pasaporte está en el escritorio',occurredAt:'2026-03-04T10:00:00Z'},
  {id:'b',text:'Guardé el pasaporte dentro de la bolsa',occurredAt:'2026-03-05T16:30:00Z',replaces:'a'},
  {id:'c',text:'La cafetería con la puerta azul',place:'Lisboa',occurredAt:'2026-03-06T09:00:00Z'},
  {id:'d',text:'Teléfono',occurredAt:'2026-03-07T10:00:00Z',model:'local:es-v1',vector:[0,1,1]}
];
test('retrieves a related concept without keyword overlap',()=>assert.deepEqual(search(entries,'documentación de identidad').map(h=>h.entry.id),['b']));
test('historical results are marked and shown only on request',()=>{
  const past=search(entries,'pasaporte',{history:true});
  assert.equal(past[0].entry.id,'b');assert.equal(past[1].old,true);
  assert.equal(search(entries,'pasaporte',{asOf:Date.parse('2026-03-05T00:00:00Z')})[0].entry.id,'a');
});
test('abstains for unseen words and empty semantic query',()=>{
  assert.equal(search(entries,'¿dónde está la gramola?').length,0);
  assert.equal(search(entries,'¿qué?').length,0)
});
test('place, accents, regional synonyms and evidence',()=>{
  assert.equal(search(entries,'cafe Lisboa')[0].entry,entries[2]);
  assert.equal(search(entries,'movil')[0].entry,entries[3]);
  assert.equal(search(entries,'equipaje')[0].entry,entries[1]);
});
test('dense similarity requires same encoder, dimensions and score',()=>{
  assert.equal(cosine([],[]),0);assert.equal(cosine([1],[1,1]),0);assert.equal(cosine([0,0],[1,1]),0);
  assert.equal(search(entries,'puente',{model:'different',vector:[0,1,1]}).length,0);
  assert.equal(search(entries,'puente',{model:'local:es-v1',vector:[1,0,0]}).length,0);
  assert.equal(search(entries,'puente',{model:'local:es-v1',vector:[0,1,1]})[0].semantic,true);
});
const {resolveQuestion,embedding,sameEncoder}=require('../public/retrieve.js');
const {records,queries}=require('./queries.es.v1.json');
test('synthetic Spanish queries distinguish objects and require evidence',()=>{
  for (const [q,expected,before] of queries) {
    const ids=search(records,q,{asOf:before?Date.parse(before)-1:Infinity}).map(row=>row.entry.id);
    if(expected.length){
      assert.ok(expected.includes(ids[0]),q);
      for(const wanted of expected)assert.ok(ids.slice(0,5).includes(wanted),q);
    }else assert.deepEqual(ids,[],q);
  }
  assert.ok(!search(records,'adaptador no negro').some(h=>h.entry.id==='b1'));
  assert.ok(!search(records,'cámara que no sea la grande').some(h=>h.entry.id==='s2'));
});
test('resolve a follow-up against the last subject before local departure',()=>{
  const question='¿Dónde estaba antes del viaje?';
  assert.ok(resolveQuestion(question,'','','').error);
  assert.ok(resolveQuestion(question,'','','2027-01-22').error);
  const scope=resolveQuestion(question,'¿Dónde dejé el adaptador?','','2027-01-22');
  assert.equal(scope.asOf,new Date(2027,0,22).getTime()-1);
  assert.equal(search(records,scope.text,scope)[0].entry.id,'b1');
  const specific=resolveQuestion('adaptador USB antes del viaje','pasaporte','','2027-01-22');
  assert.equal(search(records,specific.text,specific)[0].entry.id,'a1');
  const limited=resolveQuestion('adaptador antes del viaje','','2027-01-19','2027-01-22');
  assert.equal(limited.asOf,new Date(2027,0,20).getTime()-1);
});
test('provider, version, dimensions and finite vectors are checked before scoring',()=>{
  const options=embedding({provider:'demo',model:'test:v1',vector:[0,1],dimensions:2});
  const data=[{...entries[0],...options}];
  for(const incompatible of [{provider:'apple'},{model:'test:v2'},{indexVersion:2},{dimensions:4},{vector:[0]}]){
    assert.equal(sameEncoder(data[0],{...options,...incompatible}),false);
    assert.deepEqual(search(data,'ventanal',{...options,...incompatible}),[]);
  }
  for(const invalid of [[0,0],[1,NaN],[Infinity,0],[1]])assert.deepEqual(embedding({...options,vector:invalid}),{});
  assert.equal(search(data,'ventanal',options)[0].semantic,true);
  assert.equal(search(data,'pasaporte',options)[0].why.length,2);
});
test('do not use generic vectors to fill gaps in a specific query',()=>{
  const options=embedding({provider:'demo',model:'test:v1',vector:[0,1],dimensions:2});
  assert.equal(search([{...entries[0],...options}],'pasaporte verde',options).length,0);
  assert.equal(search([{...entries[0],...options}],'¿Qué?',options).length,0);
});
test('a size, a colour or a serial is mandatory even with identical vectors',()=>{
  const profile=embedding({provider:'demo',model:'test:v2',dimensions:2,vector:[1,0]});
  const data=[{...entries[0],...profile,text:'Cable USB rojo corto',tags:'B-18'}];
  for(const name of ['cable USB negro','cable USB largo','cable USB B-19','A-18','cable USB de 40 mm']){
    assert.deepEqual(search(data,name,profile),[],name);
  }
  assert.equal(search(data,'USB B-18',profile)[0].entry.id,'a');
});
test('mixed-language terms, exceptions and follow-ups keep the dated evidence',()=>{
  const data=[{...entries[0],text:'Llaves negras del automóvil'},{...entries[2],text:'Llaves blancas del coche'}];
  for(const q of ['Where are my black car keys?', 'chaves do carro sem branco','keys except white']){
    assert.deepEqual(search(data,q).map(x=>x.entry.id),['a']);
  }
  for(const text of ['Where was it before the trip?','Onde estava antes da viagem?']){
    const scope=resolveQuestion(text,'llaves','','2026-03-05');
    assert.equal(scope.text,'llaves');
    assert.equal(search(data,scope.text,scope)[0].entry.id,'a');
  }
});
test('matching only size and colour is not evidence for a different object',()=>{
  const profile=embedding({provider:'demo',model:'test:v2',dimensions:2,vector:[1,0]});
  const data=[{...entries[0],...profile,text:'Bolsa verde pequeña'}];
  assert.deepEqual(search(data,'cámara verde pequeña',profile),[]);
  assert.equal(search(data,'mochila verde pequeña',profile).length,1);
  assert.equal(search(data,'verde pequeña',profile).length,1);
});
test('a clock rollback does not leave two current observations in one chain',()=>{
  const data=[...entries.slice(0,2),
    {...entries[1],id:'c',replaces:'b',text:'Pasaporte en caja',occurredAt:'2026-03-04T20:00:00Z'}];
  const asOf=Date.parse('2026-03-04T23:59:59Z');
  assert.deepEqual(search(data,'pasaporte',{asOf}).map(h=>h.entry.id),['c']);
  assert.deepEqual(search(data,'pasaporte',{asOf,history:true}).map(h=>[h.entry.id,h.old]),[['c',false],['a',true]]);
});
