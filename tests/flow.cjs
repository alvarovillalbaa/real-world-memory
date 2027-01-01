/* Integration using the packaged HTML and real controls with simulated browser
   storage, permissions and native transport. Layout is covered by browser.py. */
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {JSDOM,VirtualConsole}=require('jsdom');
const {IDBFactory}=require('fake-indexeddb');
const html=fs.readFileSync(require('node:path').join(__dirname,'../dist/memory.html'),'utf8');
const wait=async ready=>{
  for(let i=0;i<100;i++){
    if(ready())return;
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.fail('Timed out waiting for '+ready);
};
async function open(factory=new IDBFactory(),hardware=false,demo=false){
  const events=[],errors=[],downloads=[];
  const log=new VirtualConsole();
  log.on('jsdomError',e=>errors.push(e.message));
  const {window:w}=new JSDOM(html,{
    url:'http://127.0.0.1:8872/'+(demo?'#demo':''),runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:log,
    beforeParse(w){
      w.indexedDB=factory;
      if(!w.crypto)w.crypto={};
      w.crypto.randomUUID=randomUUID;
      const dialog=w.HTMLDialogElement.prototype;
      dialog.showModal=function(){this.open=true};
      dialog.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
      w.HTMLAnchorElement.prototype.click=()=>{};
      w.URL.createObjectURL=blob=>{
        const reader=new w.FileReader();
        reader.onload=()=>downloads.push(JSON.parse(reader.result));
        reader.readAsText(blob);return 'blob:demo';
      };
      w.URL.revokeObjectURL=()=>{};
      if(hardware){
        w.webkit={messageHandlers:{wearables:{postMessage(msg){
          events.push(msg);
          if(msg.action==='embed')w.dispatchEvent(new w.CustomEvent('wearables:embedding',{
            detail:{...msg,provider:'fixture',model:'test-v1',dimensions:2,vector:[1,0]}
          }));
        }}}};
        w.MediaRecorder=class{};
        w.navigator.mediaDevices={getUserMedia:()=>Promise.reject(Error('Denied'))};
      }
    },
  });
  const $=selector=>w.document.querySelector(selector);
  const click=selector=>{
    const button=$(selector);
    assert.ok(button&&!button.disabled,selector);
    button.click();
  };
  const button=text=>{
    const b=[...w.document.querySelectorAll('button')].find(b=>b.textContent===text);
    assert.ok(b&&!b.disabled,text);b.click();
  };
  const fill=(selector,text)=>{
    $(selector).value=text;
    $(selector).dispatchEvent(new w.Event('input'));
  };
  await wait(()=>demo?$('.card'):!$('#add').disabled);
  const close=()=>{w.close();assert.deepEqual(errors,[])};
  return {w,$,click,button,fill,close,events,downloads};
}

test('demo follows the selected adapter back to its own earlier evidence',async()=>{
  const {w,$,click,fill,close}=await open();
  click('#demo');
  fill('#q','¿Dónde dejé el adaptador?');click('#lookup button');
  assert.match($('.card').textContent,/mochila/);
  click('.card');click('#close');
  fill('#q',''); // mobile clear button, then a new question
  fill('#q','¿Dónde estaba antes del viaje?');click('#lookup button');
  assert.equal(w.document.querySelectorAll('.card').length,1);
  assert.match($('.card').textContent,/robot/);
  click('.card');
  assert.match($('#detail').textContent,/Historial de la ficha/);
  assert.match($('#detail').textContent,/última versión/);
  click('#close');click('#clear');
  fill('#q','¿Dónde estaba antes del viaje?');click('#lookup button');
  assert.match($('#scope').textContent,/Indica el objeto/);
  click('#clear');click('.card');click('#close');
  fill('#q','¿Dónde estaba antes del viaje?');click('#lookup button');
  assert.match($('.card').textContent,/robot/);
  click('#demo');
  fill('#q','¿Dónde estaba antes del viaje?');click('#lookup button');
  assert.match($('#scope').textContent,/fecha de salida/);
  assert.equal($('.card'),null);close();
});

test('restart, resume draft, export full notebook and restore in a fresh profile',async()=>{
  const factory=new IDBFactory(),first=await open(factory);
  first.click('#add');first.fill('#memo','Adaptador de la maqueta');
  await wait(()=>first.$('#draftStatus').textContent.includes('Borrador guardado'));
  first.close();
  const next=await open(factory);
  next.click('#drafts button');
  assert.equal(next.$('#memo').value,'Adaptador de la maqueta');
  next.click('#save');await wait(()=>next.$('.card'));
  assert.equal(next.$('#drafts button'),null);
  next.click('#info');next.button('Exportar cuaderno');
  await wait(()=>next.downloads.length===1);
  const [backup]=next.downloads;
  assert.equal(backup.schema,'memory/backup-v1');
  next.close();
  const fresh=await open();
  const importCopy=async copy=>{
    fresh.click('#info');
    const picker=fresh.$('#restore');
    Object.defineProperty(picker,'files',{value:[{size:100,text:async()=>JSON.stringify(copy)}]});
    picker.dispatchEvent(new fresh.w.Event('change'));
    await wait(()=>!fresh.$('#detail').textContent.includes('Leyendo'));
  };
  await importCopy(backup);
  fresh.button('Importar versiones');
  await wait(()=>fresh.$('.card'));
  assert.match(fresh.$('.card').textContent,/Adaptador de la maqueta/);
  await importCopy(backup);
  assert.match(fresh.$('#detail').textContent,/1 repetidas/);
  fresh.click('#close');
  await importCopy({...backup,records:[...backup.records,{text:'Sin fecha'}]});
  assert.match(fresh.$('#detail').textContent,/intacto/);
  fresh.click('#close');fresh.click('#info');fresh.button('Borrar todo el cuaderno');fresh.button('Borrar todo');
  await wait(()=>!fresh.$('.card'));fresh.close();
});

test('late microphone grants stop immediately, wrong capture cannot edit or unlock the draft',async()=>{
  const {w,$,click,fill,close,events}=await open(new IDBFactory(),true);
  click('#add');fill('#memo','Solo esta observación');
  click('#record');
  await wait(()=>$('#warning').textContent.includes('Micrófono no disponible'));
  let grant,stopped=false;
  w.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{grant=resolve});
  click('#record');
  assert.equal($('#save').disabled,true);
  w.dispatchEvent(new w.Event('pagehide'));
  grant({getTracks:()=>[{stop(){stopped=true}}]});
  await wait(()=>stopped);
  assert.equal($('#save').disabled,false);
  click('#glasses');
  const msg=events.at(-1);
  const emit=(type,detail)=>w.dispatchEvent(new w.CustomEvent('wearables:'+type,{detail}));
  emit('capture',{...msg,kind:'note',app:'travel',text:'ajeno'});
  emit('error',{...msg,context:'otro'});
  assert.equal($('#memo').value,'Solo esta observación');
  assert.equal($('#save').disabled,true);
  click('#glasses');await wait(()=>!$('#save').disabled);
  assert.equal(events.at(-1).action,'cancel');
  click('#glasses');emit('error',msg);
  assert.equal($('#save').disabled,true);
  emit('error',events.at(-1));await wait(()=>!$('#save').disabled);
  click('#save');await wait(()=>$('.card'));
  assert.match($('.card').textContent,/Solo esta observación/);
  close();
});

test('do not encode queries until reindexing has created compatible entries',async()=>{
  const factory=new IDBFactory(), first=await open(factory);
  first.click('#add');first.fill('#memo','Observación de cámara');
  first.click('#save');await wait(()=>first.$('.card'));first.close();
  const next=await open(factory,true);
  next.fill('#q','cámara');next.click('#lookup button');
  await wait(()=>next.$('.card'));
  assert.equal(next.events.length,0);
  next.click('#info');next.button('Reindexar recuerdos');next.button('Iniciar o reanudar');
  await wait(()=>next.$('#detail').textContent.includes('Completado'));
  await wait(()=>next.events.length>=3); // probe, entry and active search
  const n=next.events.length;
  next.click('#close');next.fill('#q','objeto');next.click('#lookup button');
  await wait(()=>next.$('.card')?.textContent.includes('Frase similar'));
  assert.equal(next.events.length,n+1);
  next.close();
});

test('the direct demo works without opening storage or requesting any model',async()=>{
  let reads=0;
  const demo=await open({open(){reads++;throw Error('Storage disabled')}},true,true);
  assert.equal(demo.$('#add').disabled,true);
  assert.match(demo.$('.card').textContent,/mochila/);
  demo.click('.card');demo.click('#close');
  demo.fill('#q','Where was it before the trip?');demo.click('#lookup button');
  assert.match(demo.$('.card').textContent,/robot/);
  assert.equal(reads,0);
  assert.deepEqual(demo.events,[]);
  demo.close();
});

test('another tab cannot export or delete a replaced record using an old view',async()=>{
  const factory=new IDBFactory(), first=await open(factory);
  first.click('#add');first.fill('#memo','Primera evidencia');
  first.click('#save');await wait(()=>first.$('.card'));
  const other=await first.w.MemoryBook.open(factory);
  const [record]=(await other.view()).rows;
  await other.remove(record.id);
  const next={...record,text:'Segunda evidencia'};
  const copy=first.w.MemoryBook.card(next);
  await other.restore(copy,first.w.MemoryBook.plan(copy,[]));
  const refused=async()=>{
    await wait(()=>first.downloads.length||/Recarga/.test(first.$('#detail').textContent));
    assert.deepEqual(first.downloads,[]);
  };
  first.click('#info');first.button('Exportar cuaderno');await refused();first.click('#close');
  first.click('.card');first.button('Exportar');await refused();
  first.button('Borrar');first.button('Sí, borrar');
  await wait(()=>!first.$('#modal').open||/Recarga/.test(first.$('#detail').textContent));
  assert.deepEqual((await other.view()).rows.map(r=>r.text),[next.text]);
  first.close();other.close();
});
test('stale clear cannot wipe a new observation added by another tab',async()=>{
  const factory=new IDBFactory(), first=await open(factory);
  first.click('#add');first.fill('#memo','Copia original');first.click('#save');
  await wait(()=>first.$('.card'));
  first.click('#info');first.button('Borrar todo el cuaderno');
  const second=await open(factory);
  second.click('#add');second.fill('#memo','Anotación posterior');second.click('#save');
  await wait(()=>second.w.document.querySelectorAll('.card').length===2);
  first.button('Borrar todo');
  await wait(()=>!first.$('#modal').open||/Recarga/.test(first.$('#detail').textContent));
  const db=await first.w.MemoryBook.open(factory);
  assert.equal((await db.view()).rows.length,2);
  db.close();first.close();second.close();
});
