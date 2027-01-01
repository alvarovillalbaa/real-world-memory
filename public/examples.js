// Shared, fictional records for the read-only demo and the evidence diagram.
(function(root) {
'use strict';
const sample=[
 {id:'e1',occurredAt:'2026-03-07T10:00:00Z',text:'El pasaporte está dentro de la mochila roja.',tags:'Sri Lanka',place:'Casa'},
 {id:'e2',occurredAt:'2026-03-15T10:00:00Z',text:'He movido el pasaporte al segundo cajón del escritorio.',place:'Casa',replaces:'e1'},
 {id:'e3',occurredAt:'2026-03-19T13:00:00Z',text:'La cafetería con los azulejos azules se llama O Sol. Quiero volver.',place:'Lisboa',tags:'desayuno'},
 {id:'e4',occurredAt:'2027-01-19T13:00:00Z',text:'El adaptador USB blanco del ordenador está en la caja junto al robot.',place:'Taller'},
 {id:'e5',occurredAt:'2027-01-22T13:00:00Z',text:'Dejé el adaptador USB blanco del ordenador en el bolsillo de la mochila.',place:'Colombo',replaces:'e4'},
 {id:'e6',occurredAt:'2027-01-20T12:00:00Z',text:'El adaptador de enchufe negro se quedó en el cajón.',place:'Casa'}
].map(e=>({...e,source:'Ejemplo ficticio'}));
if(typeof module!=='undefined')module.exports=sample;
else root.MemoryExamples=sample;
})(globalThis);
