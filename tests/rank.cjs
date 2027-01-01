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
