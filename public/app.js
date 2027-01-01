'use strict';
const $=id=>document.getElementById(id), modal=$('modal'), section=$('detail');
const stamp = t=>new Date(t).toLocaleString('es-ES',{dateStyle:'medium',timeStyle:'short'});
const sample=[
 {id:'e1',occurredAt:'2026-03-07T10:00:00Z',text:'El pasaporte está dentro de la mochila roja.',tags:'Sri Lanka',place:'Casa'},
 {id:'e2',occurredAt:'2026-03-15T10:00:00Z',text:'He movido el pasaporte al segundo cajón del escritorio.',place:'Casa',replaces:'e1'},
 {id:'e3',occurredAt:'2026-03-19T13:00:00Z',text:'La cafetería con los azulejos azules se llama O Sol. Quiero volver.',place:'Lisboa',tags:'desayuno'},
 {id:'e4',occurredAt:'2026-03-20T13:00:00Z',text:'El adaptador del ordenador está en la caja junto al robot.',place:'Taller'}
].map(e=>({...e,source:'Ejemplo ficticio'}));
let db, rows=[], example=false, version=0, editorId=0, cancelAudio, host=window.webkit?.messageHandlers?.wearables;
const el=(tag,s,cls)=>{let x=document.createElement(tag);if(s!==undefined)x.textContent=s;if(cls)x.className=cls;return x};
function button(s,fn,cls='secondary'){let b=el('button',s,cls);b.type='button';b.onclick=fn;return b}
function info(s){$('notice').textContent=s}
function show(tag,title){
  reset();section.replaceChildren();$('eyebrow').textContent=tag;
  if(title)section.append(el('h2',title));
  if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function reset(){editorId++;cancelAudio?.();cancelAudio=null;window.speechSynthesis?.cancel()}
$('close').onclick=()=>modal.close();
modal.onclose=reset;
async function openDB(){
  return new Promise((ok,no)=>{
    let a=indexedDB.open('real-world-memory-v1',1);
    a.onupgradeneeded=()=>a.result.createObjectStore('events',{keyPath:'id'});
    a.onsuccess=()=>{db=a.result;db.onversionchange=()=>db.close();ok()};
    a.onerror=()=>no(a.error);a.onblocked=()=>no(Error('storage blocked'));
  })
}
// The transaction sees the latest records, even across two browser tabs.
function change(id, successor) {
  return new Promise((ok,no)=>{
    const tx=db.transaction('events','readwrite'), store=tx.objectStore('events');
    const req=store.getAll();
    req.onsuccess=()=>{
      const current=req.result.find(e=>e.id===id);
      const next=req.result.filter(e=>e.replaces===id);
      if(!current || (successor && next.length)) {tx.abort();return}
      if(successor)store.add(successor);
      else {
        for(const entry of next)store.put({...entry,replaces:current.replaces});
        store.delete(id)
      }
    };
    tx.onabort=()=>no(Error('Registro modificado en otra ventana.'));
    tx.oncomplete=()=>ok()
  })
}
async function store(method,...args){
  if(!db)throw Error('Storage unavailable');
  return new Promise((ok,no)=>{
    const tx=db.transaction('events',method==='getAll'?'readonly':'readwrite');
    const req=tx.objectStore('events')[method](...args);
    tx.oncomplete=()=>ok(req.result);tx.onabort=()=>no(tx.error)
  })
}
function switchDemo(){
  example=!example;info('');$('clear').click();
}
$('demo').onclick=switchDemo;
const inferences=new Map();
let modelName='';
async function detectEngine(){
  if(!document.documentElement.dataset.standalone&&!host&&location.protocol==='http:'&&location.hostname==='127.0.0.1'){
    try{
      const meta=await (await fetch('./engine',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1800)})).json();
      if(meta.enabled&&typeof meta.model==='string')modelName=meta.model;
    }catch{}
  }
}
window.addEventListener('wearables:embedding',e=>{
  let d=e.detail,fn=inferences.get(d?.request);
  if(fn&&d.unavailable){fn({});return}
  if(fn&&Array.isArray(d.vector)&&d.vector.length>0&&d.vector.length<=4096&&d.vector.every(Number.isFinite))fn(d)
});
async function embed(s){
  if(host&&s){
    const request=crypto.randomUUID();
    return new Promise(ok=>{
      const done=res=>{clearTimeout(timer);inferences.delete(request);ok(res)};
      const timer=setTimeout(()=>done({}),1800);
      inferences.set(request,done);
      try{host.postMessage({action:'embed',request,text:s.slice(0,3200)})}catch{done({})}
    })
  }
  if(modelName&&s){
    try{
      const res=await fetch('./embed',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12500),
        headers:{'Content-Type':'application/json'},body:JSON.stringify({text:s})});
      if(res.ok){
        const {vector,model}=await res.json();
        if(typeof model==='string'&&Array.isArray(vector)&&vector.length>0&&vector.length<=8192&&vector.every(Number.isFinite))return {vector,model};
      }
    }catch{}
    info('El motor local no respondió. Sigue disponible la búsqueda por conceptos.');
  }
  return {}
}
async function render(){
  const v=++version;
  const entries=example?sample:rows, q=$('q').value.trim(), day=$('day').value;
  $('add').disabled=example||!db;
  $('local').textContent=example?'Demostración · Datos ficticios':'Cuaderno local';
  $('demo').textContent=example?'Volver a mis recuerdos':'Probar con ejemplos';
  $('feed').replaceChildren();$('count').textContent='Buscando…';
  let opts={history:$('history').checked,asOf:day?Date.parse(day+'T23:59:59.999'):Infinity};
  if((host||modelName)&&q&&!example) Object.assign(opts,await embed(q));
  if(v!==version)return;
  $('engine').textContent=opts.model?'Similitud de frases + conceptos · '+opts.model:modelName?'Motor local activo · '+modelName:'Conceptos locales · ES / EN';
  const hits=Recall.search(entries,q,opts);
  $('count').textContent=hits.length+(q?' coincidencia'+(hits.length===1?'':'s'):' registro'+(hits.length===1?'':'s'));
  if(!hits.length){
    const none=el('div',undefined,'empty');
    if(q||day){
      none.append(el('h2','Sin evidencia suficiente'),el('p','No encuentro una anotación que lo respalde. Prueba con otro detalle o consulta también el historial.'));
    } else{
      none.append(el('h2','Tu primer recuerdo'),el('p','Anota dónde dejas algo antes de viajar. Añade una foto o una nota de voz para consultar la evidencia cuando la necesites.'),button('Ver una búsqueda de ejemplo',()=>{switchDemo();$('q').value='documentación'; render()},'link'));
    }
    $('feed').append(none);
  }
  hits.forEach(hit=>{
    const r=hit.entry, b=button('',()=>detail(hit),'card');
    b.append(el('span',stamp(r.occurredAt)+(hit.old?' · Histórico':r.replaces?' · Actualizado':''),'eyebrow'));
    if(r.photo){const i=el('img');i.alt='Foto adjunta';i.src=r.photo;b.append(i)}
    b.append(el('p',r.text),el('small',[r.place,r.audio?'Audio':null,hit.semantic?'Frase similar':q?hit.why.join(' · '):null].filter(Boolean).join(' · ') || 'Ver evidencia →'));
    $('feed').append(b)
  })
}
function files(box,rec){
  if(rec.photo){const i=el('img');i.alt='Fotografía capturada';i.src=rec.photo;box.append(i)}
  if(rec.audio){const a=el('audio');a.controls=true;a.src=rec.audio;box.append(a)}
}
function saveAs(r){
  const copy={...r};delete copy.vector;delete copy.model;
  const a=el('a');a.download='recuerdo-'+r.id+'.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'memory/v1',record:copy})],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function detail(hit){
  const r=hit.entry;
  show(hit.old?'Histórico · Sustituido':'Evidencia guardada',r.place||'Recuerdo');
  section.append(el('p',r.text,'evidence'),el('p',stamp(r.occurredAt)+' · '+r.source,'meta'));
  if(r.capturedAt)section.append(el('p','Foto recibida el '+stamp(r.capturedAt),'meta'));
  if(r.tags)section.append(el('p',r.tags,'meta'));
  files(section,r);
  const old=(example?sample:rows).find(x=>x.id===r.replaces);
  if(old)section.append(button('Ver versión anterior',()=>detail({entry:old,old:true}),'link'));
  const actions=el('div',undefined,'actions');
  if(window.speechSynthesis)actions.append(button('Escuchar',()=>{
    speechSynthesis.cancel();
    const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith('es'));
    if(!voice){if(!$('speechNote')){const note=el('p','No hay una voz española local disponible en este dispositivo.','fine');note.id='speechNote';section.append(note)}return}
    const u=new SpeechSynthesisUtterance(r.text);u.lang=voice.lang;u.voice=voice;speechSynthesis.speak(u)
  }));
  if(!example){
    if(!hit.old&&!rows.some(x=>x.replaces===r.id))actions.append(button('Actualizar',()=>edit(r)));
    actions.append(button('Exportar',()=>saveAs(r),'link'),button('Borrar',()=>{
      show('Privacidad','¿Borrar este recuerdo?');
      section.append(el('p','Se borrarán la nota, la foto, el audio y su índice. Las otras versiones permanecerán y la anterior podría volver a estar vigente.'),
        button('Cancelar',()=>detail(hit)),button('Sí, borrar',async()=>{
          try{await change(r.id);rows=await store('getAll');modal.close();render()}
          catch{section.append(el('p','No se pudo borrar.'))}
        },'danger'))
    },'danger'));
  }
  section.append(actions,el('p','Esta es la anotación original de esa fecha. La ubicación actual podría haber cambiado.','fine'))
}
const dataURL=b=>new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(b)});
async function reducePhoto(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024)throw Error();
  const im=new Image();im.src=await dataURL(file);await im.decode();
  if(!im.naturalWidth||im.naturalHeight*im.naturalWidth>48000000)throw Error();
  const canvas=document.createElement('canvas'),s=Math.min(1,1440/Math.max(im.naturalHeight,im.naturalWidth));
  canvas.width=Math.max(1,Math.round(s*im.naturalWidth));canvas.height=Math.max(1,Math.round(s*im.naturalHeight));
  canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.84)
}
function edit(prev){
  if(!db||example)return;
  show(prev?'Nueva versión · Conserva la anterior':'Nueva captura');section.append($('editor').content.cloneNode(true));
  if(prev){$('memo').value=prev.text;$('place').value=prev.place||'';$('tags').value=prev.tags||''}
  let local=editorId, photo, audio, input='Manual', capturedAt, stream, recorder, timer, pending=false, media=0, writing=false;
  const active=()=>local===editorId&&modal.open;
  const warn=m=>{if(active())$('warning').textContent=m};
  function locks(){if(active())$('save').disabled=pending||!!recorder||writing||media>0}
  function preview(){
    if(!active())return;
    const a=$('preview');a.replaceChildren();files(a,{photo,audio});
    if(photo)a.append(button('Quitar foto',()=>{photo=null;input='Manual';capturedAt=null;preview()},'link'));
    if(audio)a.append(button('Quitar audio',()=>{audio=null;preview()},'link'));
  }
  async function setImage(file,origin,at){
    if(!active())return;
    media++;locks();warn('');
    try{const jpg=await reducePhoto(file);if(active()){photo=jpg;input=origin;capturedAt=at;preview()}}
    catch{warn('Usa un JPEG, PNG o WebP válido de hasta 12 MB.')}
    finally{media--;locks()}
  }
  $('file').onchange=e=>{if(e.target.files[0])setImage(e.target.files[0],'Foto adjunta')};
  function release(){pending=false;clearTimeout(timer);if(active())$('glasses').disabled=false;locks()}
  const receive=async e=>{
    if(!active())return;
    const d=e.detail;
    if(d?.kind==='note'&&typeof d.text==='string'){$('memo').value=d.text.slice(0,2500);return}
    if(!pending||d?.kind!=='photo')return;
    if(!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(d.asset)||d.asset.length>16000000||!Number.isFinite(Date.parse(d.occurredAt))){
      release();warn('Formato de captura no válido.');return
    }
    try{
      const data=atob(d.asset.split(',')[1]),bytes=Uint8Array.from(data,c=>c.charCodeAt(0));
      await setImage(new Blob([bytes],{type:'image/jpeg'}),'Gafas',d.occurredAt)
    }catch{warn('No se pudo leer la foto.')}finally{release()}
  };
  const failed=e=>{if(pending){release();warn(e.detail?.message||'Captura interrumpida.')}};
  window.addEventListener('wearables:capture',receive);window.addEventListener('wearables:error',failed);
  $('glasses').hidden=!host;
  $('glasses').onclick=()=>{
    pending=true;locks();$('glasses').disabled=true;warn('Esperando confirmación en el teléfono…');
    timer=setTimeout(()=>{release();warn('Sin respuesta. Vuelve a intentarlo.')},74000);
    try{host.postMessage({action:'photo'})}catch{release();warn('Gafas no disponibles.')}
  };
  let limit, audioTurn=0;
  const stop=()=>{
    clearTimeout(limit);
    try { if(recorder?.state==='recording') recorder.stop() }
    finally { stream?.getTracks().forEach(t=>t.stop()); stream=null }
  };
  // A permissions dialog may return after the page was hidden and restored.
  function interrupt(){
    audioTurn++;
    if(recorder || stream)warn('Grabación interrumpida. Puedes volver a grabar la nota.');
    stop();
  }
  const visibility=()=>{if(document.hidden)interrupt()};
  window.addEventListener('pagehide',interrupt);
  document.addEventListener('visibilitychange',visibility);
  cancelAudio=()=>{
    clearTimeout(timer);
    interrupt();
    window.removeEventListener('pagehide',interrupt);
    document.removeEventListener('visibilitychange',visibility);
    window.removeEventListener('wearables:capture',receive);
    window.removeEventListener('wearables:error',failed);
  };
  $('record').hidden=!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia;
  $('record').onclick=async()=>{
    if(recorder){stop();return}
    if(document.hidden||!active())return;
    const turn=++audioTurn;
    const rb=$('record');rb.disabled=true;media++;locks();warn('');
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!active()||turn!==audioTurn||document.hidden){stop();return}
      let chunks=[];recorder=new MediaRecorder(stream);
      recorder.ondataavailable=e=>chunks.push(e.data);
      recorder.onstop=async()=>{
        stop();
        try{
          if(active()&&turn===audioTurn&&chunks.length){
            const clip=await dataURL(new Blob(chunks,{type:recorder.mimeType}));
            if(active()&&turn===audioTurn){audio=clip;preview()}
          }
        }
        catch{warn('No se ha podido conservar el audio.')}
        finally{recorder=null;rb.textContent='Grabar audio';locks()}
      };
      recorder.start();rb.textContent='Parar · máx. 60 s';limit=setTimeout(stop,60000);
    }catch{recorder=null;stop();warn('Micrófono no disponible. Puedes escribir la nota.')}
    finally{media--;rb.disabled=false;locks()}
  };
  $('compose').onsubmit=async e=>{
    e.preventDefault();if(!active()||pending||recorder||writing||media)return;
    const text=$('memo').value.trim();if(!text){warn('Escribe una descripción para poder encontrarla.');return}
    const r={id:crypto.randomUUID(),text,occurredAt:new Date().toISOString(),source:input,place:$('place').value.trim(),tags:$('tags').value.trim(),photo,audio,capturedAt,replaces:prev?.id};
    writing=true;locks();
    try{
      const embedding=await embed(Recall.searchable(r));
      if(!active())return;
      if(embedding.vector){r.model=embedding.model;r.vector=embedding.vector}
      if(prev)await change(prev.id,r);else await store('add',r);rows=await store('getAll');
      if(active())modal.close();$('clear').click();info(modelName&&!r.vector?'Guardado con búsqueda por conceptos. No se pudo obtener el vector.':'Recuerdo guardado en este dispositivo.');
    }catch{warn('No se guardó. Comprueba el espacio disponible y si otra ventana cambió la nota.');writing=false;locks()}
  };
  $('memo').focus();
}
$('info').onclick=()=>{
  show('Datos locales','Tú decides qué guardar');
  section.append(el('p','Las capturas requieren tu intervención. Fotos, audios y notas se guardan en IndexedDB, en este perfil y origen. No hay sincronización ni copia en un servidor. No es una caja fuerte cifrada. Si borras los datos del navegador, puedes perder el cuaderno.'),
    el('p','La búsqueda compara las palabras y conceptos de tus descripciones. Si activas Ollama en el servidor local, el texto, el lugar, las pistas y las consultas se procesan en ese equipo. La aplicación nativa también puede comparar frases si dispone del modelo local. Una coincidencia es una pista. Abre la evidencia para verificarla.'),
    el('p','Exporta cada recuerdo desde su ficha. El archivo incluye adjuntos. Con el historial desactivado se ocultan versiones sustituidas. Una fecha anterior recupera lo que habías guardado hasta entonces.'));
  if(db&&!example&&rows.length)section.append(button('Borrar todo el cuaderno',()=>{
    show('Acción irreversible','¿Eliminar todos los datos?');
    section.append(el('p','Se borrarán todos los registros de este origen, incluidas versiones, imágenes y audios.'),button('Cancelar',()=>modal.close()),button('Borrar todo',async()=>{
      await store('clear');rows=[];modal.close();render()
    },'danger'))
  },'danger'))
};
$('add').onclick=()=>edit();
$('clear').onclick=()=>{$('q').value=$('day').value='';$('history').checked=false;info('');render()};
$('day').onchange=$('history').onchange=render;
$('lookup').onsubmit=e=>{e.preventDefault();info('');render()};
$('q').oninput=()=>{if(!$('q').value)render()};
$('add').disabled=true;
Promise.all([openDB(),detectEngine()]).then(async()=>{rows=await store('getAll');render()}).catch(()=>{db=null;render();info('No hay almacenamiento persistente. Abre la app desde localhost en un perfil normal.')});
if(!document.documentElement.dataset.standalone&&'serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
