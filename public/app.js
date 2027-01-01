'use strict';
const $=id=>document.getElementById(id), modal=$('modal'), section=$('detail');
const stamp = t=>new Date(t).toLocaleString('es-ES',{dateStyle:'medium',timeStyle:'short'});
const sample=window.MemoryExamples;
const isolatedDemo=location.hash==='#demo';
window.addEventListener('hashchange',()=>{
  if((location.hash==='#demo')!==isolatedDemo)location.reload();
});
const bridge=window.WearablesBridge.create('memory');
let db,rows=[],drafts=[],generation=0,example=false,version=0,editorId=0,cancelEditor;
let modelName='',previous='',selected='';
const el=(tag,s,cls)=>{let x=document.createElement(tag);if(s!==undefined)x.textContent=s;if(cls)x.className=cls;return x};
function button(s,fn,cls='secondary'){let b=el('button',s,cls);b.type='button';b.onclick=fn;return b}
function info(s){$('notice').textContent=s}
function show(tag,title){
  reset();section.replaceChildren();$('eyebrow').textContent=tag;
  if(title)section.append(el('h2',title));
  if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function reset(){
  editorId++;
  cancelEditor?.();
  cancelEditor=null;
  window.speechSynthesis?.cancel();
}
$('close').onclick=()=>modal.close();
modal.onclose=()=>{if(!modal.open)reset()};
async function refresh(){
  ({rows,drafts,generation}=await db.view());
}
function switchDemo(){
  if(isolatedDemo){
    location.hash='';
    location.reload();
    return;
  }
  example=!example;
  $('departure').value=example?'2027-01-22':'';
  $('clear').click();
}
$('demo').onclick=switchDemo;
async function detectEngine(){
  if(!document.documentElement.dataset.standalone&&!bridge.available&&location.protocol==='http:'&&location.hostname==='127.0.0.1'){
    try{
      const meta=await (await fetch('./engine',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1800)})).json();
      if(meta.enabled&&typeof meta.model==='string')modelName=meta.model;
    }catch{}
  }
}
async function embed(s){
  if(!s)return {};
  try{
    if(bridge.available)return Recall.embedding(await bridge.embed(s));
    if(modelName){
      const res=await fetch('./embed',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12500),
        headers:{'Content-Type':'application/json'},body:JSON.stringify({text:s})});
      if(res.ok){
        const {vector,model}=await res.json();
        if(model===modelName)return Recall.embedding({provider:'ollama',vector,model,dimensions:vector?.length});
      }
    }
  }catch{}
  return {};
}
function resumeList(){
  const box=$('drafts');box.replaceChildren();
  if(example||!drafts.length)return;
  box.append(el('h2','Sin guardar'));
  for(const draft of drafts){
    const prev=rows.find(r=>r.id===draft.replaces);
    box.append(button('Retomar · '+stamp(draft.changedAt)+' · '+(draft.text.slice(0,55)||'Adjunto'),()=>edit(prev,draft),'link'));
  }
}
function chain(entries,id){
  const keep=new Set();
  for(let row=entries.find(r=>r.id===id);row&&!keep.has(row.id);row=entries.find(r=>r.id===row.replaces))keep.add(row.id);
  return entries.filter(r=>keep.has(r.id));
}
async function render(){
  const v=++version;
  const entries=example?sample:rows, raw=$('q').value.trim(), day=$('day').value;
  // Clearing the search input on a phone is often the first step of a
  // follow-up. Only a new subject or the explicit reset drops the selection.
  const subject=previous||entries.find(r=>r.id===selected)?.text||'';
  const question=Recall.resolveQuestion(raw,subject,day,$('departure').value);
  const q=question.text||'';
  const follow=question.before&&selected&&q===subject;
  if(q&&q!==subject){selected='';previous=q}
  $('add').disabled=example||!db;
  $('local').textContent=example?'Demostración · Datos ficticios':'Cuaderno local';
  $('demo').textContent=isolatedDemo?'Abrir mi cuaderno local':example?'Volver a mis recuerdos':'Probar con ejemplos';
  resumeList();
  $('feed').replaceChildren();$('scope').textContent='';
  if(question.error){$('count').textContent='Falta contexto';$('scope').textContent=question.error;return}
  $('count').textContent='Buscando…';
  let opts={history:$('history').checked,asOf:question.asOf};
  // Imported and legacy entries may have no compatible model. In that case
  // encoding the question adds latency without a single comparable vector.
  const comparable=entries.some(r=>r.indexVersion===1&&r.vector?.length===r.dimensions&&
    (bridge.available||(r.provider==='ollama'&&r.model===modelName)));
  const askModel=(bridge.available||modelName)&&q&&!example&&!follow&&comparable;
  if(askModel)Object.assign(opts,await embed(q));
  if(v!==version)return;
  if(askModel&&!opts.model)info('El motor local no respondió. Sigue disponible la búsqueda por conceptos.');
  $('engine').textContent=opts.model?'Similitud de frases + conceptos · '+opts.model:modelName?'Motor local activo · '+modelName:'Conceptos locales · ES / EN / PT';
  const hits=Recall.search(follow?chain(entries,selected):entries,follow?'':q,opts);
  if(follow)hits.forEach(h=>h.why=['Historial de la ficha seleccionada']);
  const scope=[];
  if(question.before)scope.push((follow?'Historial seleccionado':'Consulta · '+q)+' hasta '+stamp(question.asOf));
  if(q&&hits.length>1)scope.push('Hay varias anotaciones. Compara los objetos y las fechas.');
  if(q&&hits.length)scope.push('Último registro disponible, sin confirmar la ubicación actual.');
  $('scope').textContent=scope.join(' ');
  $('count').textContent=hits.length+(q?' coincidencia'+(hits.length===1?'':'s'):' registro'+(hits.length===1?'':'s'));
  if(!hits.length){
    const none=el('div',undefined,'empty');
    if(q||day){
      none.append(el('h2','Sin evidencia suficiente'),el('p','No encuentro una anotación que lo respalde. Prueba con otro detalle o consulta también el historial.'));
    }else{
      none.append(el('h2','Tu primer recuerdo'),el('p','Anota dónde dejas algo antes de viajar. Añade una foto o una nota de voz para consultar la evidencia cuando la necesites.'),button('Ver una búsqueda de ejemplo',()=>{switchDemo();$('q').value='documentación'; render()},'link'));
    }
    $('feed').append(none);
  }
  const superseded=new Set(entries.map(r=>r.replaces));
  hits.forEach(hit=>{
    const r=hit.entry, b=button('',()=>{selected=r.id;detail(hit)},'card');
    const replaced=superseded.has(r.id);
    b.append(el('span',stamp(r.occurredAt)+(replaced?' · Histórico':r.replaces?' · Actualizado':''),'eyebrow'));
    if(r.photo){const i=el('img');i.alt='Foto adjunta';i.src=r.photo;b.append(i)}
    b.append(el('p',r.text),el('small',[r.place,r.audio?'Audio':null,/\b(no|nunca|sin)\b/i.test(r.text)?'Revisa la negación':null,...hit.why].filter(Boolean).join(' · ') || 'Ver evidencia →'));
    $('feed').append(b)
  })
}
function files(box,rec){
  if(rec.photo){const i=el('img');i.alt='Fotografía capturada';i.src=rec.photo;box.append(i)}
  if(rec.audio){const a=el('audio');a.controls=true;a.src=rec.audio;box.append(a)}
}
async function download(file,snapshot,id){
  const local=editorId;
  let data;
  try{data=await db.exportCopy(snapshot,id)}
  catch(e){
    if(local===editorId&&modal.open)section.append(el('p',e.name==='Error'?e.message:'No se pudo exportar. Recarga el cuaderno.'));
    return;
  }
  if(local!==editorId||!modal.open)return;
  const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
  if(blob.size>MemoryBook.LIMIT){section.append(el('p','Copia demasiado grande. Exporta las fichas por separado.'));return}
  const a=el('a');a.download=file;a.href=URL.createObjectURL(blob);
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
function detail(hit){
  const r=hit.entry, entries=example?sample:rows;
  // The card may have stayed visible while an editor refreshed the draft
  // list. Bind confirmation to the actual observation shown to the user.
  const snapshot={rows:rows.map(row=>row.id===r.id?r:row),drafts,generation};
  const newer=entries.find(x=>x.replaces===r.id);
  show(newer?'Histórico · Sustituido':'Última versión registrada',r.place||'Recuerdo');
  section.append(el('p',r.text,'evidence'),el('p',stamp(r.occurredAt)+' · '+r.source,'meta'));
  if(hit.why?.length)section.append(el('p','Coincidencia · '+hit.why.join(' · '),'meta'));
  if(/\b(no|nunca|sin)\b/i.test(r.text))section.append(el('p','La anotación contiene una negación. Comprueba qué se descarta.','meta'));
  if(r.capturedAt)section.append(el('p','Foto recibida el '+stamp(r.capturedAt)+' · '+(r.captureSource||r.source),'meta'));
  if(r.tags)section.append(el('p',r.tags,'meta'));
  files(section,r);
  const old=entries.find(x=>x.id===r.replaces);
  if(old)section.append(button('Ver versión anterior',()=>detail({entry:old,old:true}),'link'));
  if(newer){
    const successors=new Map(entries.map(r=>[r.replaces,r]));
    let latest=newer;
    while(successors.has(latest.id))latest=successors.get(latest.id);
    section.append(button('Ver última versión',()=>detail({entry:latest}),'link'));
  }
  const actions=el('div',undefined,'actions');
  if(window.speechSynthesis)actions.append(button('Escuchar',()=>{
    speechSynthesis.cancel();
    const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith('es'));
    if(!voice){if(!$('speechNote')){const note=el('p','No hay una voz española local disponible en este dispositivo.','fine');note.id='speechNote';section.append(note)}return}
    const u=new SpeechSynthesisUtterance(r.text);u.lang=voice.lang;u.voice=voice;speechSynthesis.speak(u)
  }));
  if(!example){
    if(!hit.old&&!rows.some(x=>x.replaces===r.id))actions.append(button('Actualizar',()=>edit(r)));
    actions.append(button('Exportar',()=>download('recuerdo-'+r.id+'.json',snapshot,r.id),'link'),button('Borrar',()=>{
      show('Privacidad','¿Borrar este recuerdo?');
      section.append(el('p','Se borrarán la nota, la foto, el audio y su índice. Las otras versiones permanecerán y la anterior podría volver a estar vigente.'),
        button('Cancelar',()=>detail(hit)),button('Sí, borrar',async()=>{
          try{await db.remove(r.id,snapshot);await refresh();selected='';modal.close();render()}
          catch{section.append(el('p','No se pudo borrar. Recarga el cuaderno antes de volver a intentarlo.'))}
        },'danger'))
    },'danger'));
  }
  section.append(actions,el('p','Esta es la anotación original de esa fecha. La ubicación actual podría haber cambiado.','fine'))
}
const dataURL=b=>new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(b)});
async function reducePhoto(file){
  if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)||file.size>12*1024*1024)throw Error();
  const im=new Image();im.src=await dataURL(file);await im.decode();
  if(!im.naturalWidth||im.naturalHeight*im.naturalWidth>48000000)throw Error();
  const canvas=document.createElement('canvas'),s=Math.min(1,1440/Math.max(im.naturalHeight,im.naturalWidth));
  canvas.width=Math.max(1,Math.round(s*im.naturalWidth));canvas.height=Math.max(1,Math.round(s*im.naturalHeight));
  canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.84)
}
function edit(prev,draft){
  if(!db||example)return;
  show(draft?'Retomar borrador':prev?'Nueva versión · Conserva la anterior':'Nueva captura');
  section.append($('editor').content.cloneNode(true));
  const starting=draft||prev;
  if(starting){$('memo').value=starting.text;$('place').value=starting.place||'';$('tags').value=starting.tags||''}
  const local=editorId, id=draft?.id||crypto.randomUUID(), epoch=draft?.generation??generation;
  let photo=draft?.photo,audio=draft?.audio,input=draft?.source||'Manual',capturedAt=draft?.capturedAt;
  let captureId=draft?.captureId,captureSource=draft?.captureSource;
  let stream,recorder,pending=false,writing=false,reading=false,asking=false;
  let revision=draft?.revision||0, queue=Promise.resolve(), imageTurn=0, editTurn=0;
  const active=()=>local===editorId&&modal.open;
  const warn=m=>{if(active())$('warning').textContent=m};
  function locks(){
    if(!active())return;
    const busy=pending||!!recorder||writing||reading||asking;
    $('save').disabled=busy;
    $('record').disabled=asking||writing||reading||pending;
    $('shoot').disabled=$('camera').disabled=$('choose').disabled=$('file').disabled=busy;
    $('glasses').disabled=busy&&!pending;
    $('discard').disabled=writing;
    for(const key of ['memo','place','tags'])$(key).disabled=writing;
    for(const b of $('preview').querySelectorAll('button'))b.disabled=busy;
  }
  function snapshot(){
    return {id,generation:epoch,text:$('memo').value,place:$('place').value,tags:$('tags').value,
      changedAt:new Date().toISOString(),replaces:prev?.id,photo,audio,source:input,capturedAt,captureId,captureSource};
  }
  function persist(){
    if(!active()||writing)return;
    const copy=snapshot(),turn=++editTurn;
    $('draftStatus').textContent='Guardando borrador…';
    // Snapshot input immediately. Serialize writes so delayed completions cannot
    // replace newer edits or write after a successful save/discard.
    const save=async()=>{
      if(turn!==editTurn)return;
      try{
        revision=await db.writeDraft(copy,revision);
        if(active()&&turn===editTurn)$('draftStatus').textContent='Borrador guardado en este dispositivo.';
      }catch{
        if(active()&&turn===editTurn)$('draftStatus').textContent='No se guardó el borrador. Revisa el espacio o si otra pestaña lo modificó.';
      }
    };
    queue=queue.then(save);
  }
  for(const field of ['memo','place','tags'])$(field).oninput=persist;
  function preview(){
    if(!active())return;
    const box=$('preview');box.replaceChildren();files(box,{photo,audio});
    if(photo)box.append(button('Quitar foto',()=>{
      photo=capturedAt=captureId=captureSource=null;input='Manual';preview();persist()
    },'link'));
    if(audio)box.append(button('Quitar audio',()=>{audio=null;preview();persist()},'link'));
  }
  async function setImage(file,origin,detail){
    if(!active()||writing)return;
    const turn=++imageTurn;
    reading=true;locks();warn('');
    try{
      const jpg=await reducePhoto(file);
      if(!active()||turn!==imageTurn)return;
      if(detail&&(detail.id.length>256||detail.source.length>80))throw Error('Procedencia no válida.');
      photo=jpg;input=origin;capturedAt=detail?new Date(detail.occurredAt).toISOString():undefined;captureId=detail?.id;captureSource=detail?.source;
      preview();persist();
    }catch{if(turn===imageTurn)warn('Usa un JPEG, PNG o WebP válido de hasta 12 MB.')}
    finally{if(turn===imageTurn){reading=false;locks()}}
  }
  $('choose').onclick=()=>$('file').click();
  $('shoot').hidden=!window.matchMedia?.('(pointer: coarse)').matches;
  $('shoot').onclick=()=>$('camera').click();
  $('camera').onchange=$('file').onchange=e=>{
    const f=e.target.files[0];e.target.value='';
    if(f&&!pending)setImage(f,e.target.id==='camera'?'Cámara del teléfono':'Foto adjunta');
  };
  $('glasses').hidden=!bridge.available;
  $('glasses').onclick=async()=>{
    if(pending){bridge.cancel();return}
    pending=true;locks();$('glasses').textContent='Cancelar foto';warn('Esperando confirmación en el teléfono…');
    try{
      const d=await bridge.photo(id);
      if(!active()||document.hidden)return;
      if(d.id===captureId&&d.source===captureSource){warn('Foto ya recibida.');return}
      const data=atob(d.asset.split(',')[1]),bytes=Uint8Array.from(data,c=>c.charCodeAt(0));
      pending=false;$('glasses').textContent='Foto con gafas';
      await setImage(new Blob([bytes],{type:'image/jpeg'}),'Gafas',d);
    }catch(e){warn(e.code==='cancelled'?'Foto cancelada.':'No se recibió una foto válida. Vuelve a intentarlo.')}
    finally{pending=false;if(active())$('glasses').textContent='Foto con gafas';locks()}
  };
  let limit,audioTurn=0;
  const stop=()=>{
    clearTimeout(limit);
    try{if(recorder?.state==='recording')recorder.stop()}
    finally{stream?.getTracks().forEach(t=>t.stop());stream=null}
  };
  function interrupt(){
    audioTurn++;imageTurn++;
    if(recorder||stream||asking)warn('Grabación interrumpida. Puedes volver a grabar la nota.');
    asking=reading=false;
    bridge.cancel();stop();locks();
  }
  const visibility=()=>{if(document.hidden)interrupt()};
  window.addEventListener('pagehide',interrupt);
  document.addEventListener('visibilitychange',visibility);
  cancelEditor=()=>{
    interrupt();
    window.removeEventListener('pagehide',interrupt);
    document.removeEventListener('visibilitychange',visibility);
    queue.then(refresh).then(resumeList).catch(()=>info('No se pudo actualizar la lista de borradores.'));
  };
  $('record').hidden=!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia;
  $('record').onclick=async()=>{
    if(recorder){stop();return}
    if(document.hidden||!active())return;
    const turn=++audioTurn;
    const rb=$('record');asking=true;locks();warn('Esperando permiso del micrófono…');
    try{
      const granted=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!active()||turn!==audioTurn||document.hidden){granted.getTracks().forEach(t=>t.stop());return}
      stream=granted;warn('');
      const chunks=[];recorder=new MediaRecorder(stream);
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onerror=()=>{interrupt();warn('Grabación interrumpida. Revisa los permisos.')};
      recorder.onstop=async()=>{
        stop();
        try{
          if(active()&&turn===audioTurn&&chunks.length){
            const clip=await dataURL(new Blob(chunks,{type:recorder.mimeType}));
            if(clip.length>16000000)throw Error('Audio demasiado largo');
            if(active()&&turn===audioTurn){audio=clip;preview();persist()}
          }
        }catch{warn('No se ha podido conservar el audio.')}
        finally{recorder=null;rb.textContent='Grabar audio';locks()}
      };
      recorder.start();rb.textContent='Parar · máx. 60 s';limit=setTimeout(stop,60000);
    }catch{
      if(turn===audioTurn){recorder=null;stop();warn('Micrófono no disponible. Puedes escribir la nota.')}
    }finally{if(turn===audioTurn){asking=false;locks()}}
  };
  $('discard').onclick=async()=>{
    if(!active()||writing)return;
    const copy=snapshot();writing=true;interrupt();
    try{await queue;await db.discard(copy,revision);if(active())modal.close()}
    catch{writing=false;locks();warn('No se pudo descartar. Recarga para comprobar el borrador.')}
  };
  $('compose').onsubmit=async e=>{
    e.preventDefault();if(!active()||pending||recorder||writing||asking||reading)return;
    const text=$('memo').value.trim();if(!text){warn('Escribe una descripción para poder encontrarla.');return}
    const copy=snapshot(),r={id:crypto.randomUUID(),text,occurredAt:new Date().toISOString(),source:input,
      place:copy.place.trim(),tags:copy.tags.trim(),photo,audio,capturedAt,captureId,captureSource,replaces:prev?.id};
    writing=true;locks();warn('Guardando…');
    try{
      const embedding=await embed(Recall.searchable(r));
      await queue;
      if(!active())return;
      Object.assign(r,embedding);
      await db.commit(copy,revision,r);
    }catch(e){
      warn(e.name==='Error'?e.message:'No se guardó. Comprueba el espacio disponible y conserva el borrador.');
      writing=false;locks();return;
    }
    if(active())modal.close();
    try{
      await refresh();$('clear').click();
      info(modelName&&!r.vector?'Guardado con búsqueda por conceptos. No se pudo obtener el vector.':'Recuerdo guardado en este dispositivo.');
    }catch{info('Guardado. Recarga para actualizar la lista.')}
  };
  preview();locks();$('memo').focus();
}
function reviewBackup(file){
  show('Importar','Revisar copia local');
  const local=editorId,active=()=>local===editorId&&modal.open;
  const status=el('p','Leyendo…');status.setAttribute('role','status');section.append(status);
  if(file.size>MemoryBook.LIMIT){status.textContent='El archivo supera 64 MiB.';return}
  file.text().then(raw=>{
    if(!active())return;
    const payload=JSON.parse(raw);
    const plan=MemoryBook.plan(payload,rows),epoch=generation;
    const {additions,duplicates,detached}=plan;
    const media=additions.filter(r=>r.audio||r.photo).length;
    status.textContent=additions.length+' versiones nuevas, '+media+' con adjuntos y '+duplicates+' repetidas que se omitirán.';
    if(detached)section.append(el('p','Falta la versión anterior. Esta ficha se incorporará como independiente.'));
    for(const r of additions.slice(0,3))section.append(el('p',stamp(r.occurredAt)+' · '+r.text.slice(0,100),'meta'));
    if(!additions.length)return;
    const confirm=button('Importar versiones',async()=>{
      confirm.disabled=true;
      try{await db.restore(payload,plan,epoch)}
      catch{status.textContent='No se importó nada. Revisa la copia, el espacio y los cambios de otras ventanas.';return}
      if(active())modal.close();await refresh();$('clear').click();info('Copia importada sin sobrescribir recuerdos.');
    },'primary');
    section.append(confirm);
  }).catch(()=>{if(active())status.textContent='Copia no válida o en conflicto. El cuaderno sigue intacto.'});
}
function indexView(){
  show('Modelo local','Actualizar índice');
  const local=editorId, active=()=>local===editorId&&modal.open;
  const progress=el('p','Se procesarán textos, lugares y pistas de todas las versiones, sin fotos ni audios. Cerrar detiene el proceso.');
  progress.setAttribute('role','status');
  const start=button('Iniciar o reanudar',async()=>{
    start.disabled=true;progress.textContent='Comprobando el motor local…';
    try{
      await refresh();
      await MemoryBook.reindex(rows,embed,db.updateIndex,active,(n,profile)=>{
        if(active())progress.textContent=n+' / '+rows.length+' · '+profile.provider+' · '+profile.model+' · '+profile.dimensions+' dimensiones';
      });
      if(active())progress.textContent+=' · Completado';
    }catch(e){if(active())progress.textContent=e.name==='Error'?e.message:'No se pudo continuar. Revisa el almacenamiento y reanuda.'}
    finally{start.disabled=false;await refresh();render()}
  },'primary');
  section.append(progress,start);
}
$('info').onclick=()=>{
  show('Datos locales','Tú decides qué guardar');
  section.append(el('p','Fotos, audios, notas y borradores se conservan en IndexedDB, en este perfil y origen. No hay sincronización ni cifrado propio. Si el navegador borra los datos, puedes perder el cuaderno.'),
    el('p','El buscador combina palabras y conceptos. Si activas un modelo local, procesa el texto, el lugar, las pistas y las consultas. Comprueba cada coincidencia en la evidencia.'),
    el('p','La copia incluye las versiones guardadas y sus adjuntos en claro. Excluye borradores y vectores. Conserva los archivos fuera del navegador y protégelos.'));
  if(!db||example)return;
  const actions=el('div',undefined,'actions');
  const snapshot={rows,drafts,generation};
  if(rows.length)actions.append(button('Exportar cuaderno',()=>download('cuaderno.json',snapshot)));
  const picker=el('input');picker.type='file';picker.accept='.json,application/json';picker.hidden=true;picker.id='restore';
  picker.onchange=()=>{if(picker.files[0])reviewBackup(picker.files[0])};
  actions.append(button('Restaurar copia',()=>picker.click()),picker);
  if(rows.length&&(bridge.available||modelName))actions.append(button('Reindexar recuerdos',indexView));
  section.append(actions);
  if(rows.length||drafts.length)section.append(button('Borrar todo el cuaderno',()=>{
    show('Acción irreversible','¿Eliminar todos los datos?');
    section.append(el('p','Se borrarán todas las versiones, borradores, vectores, imágenes y audios de este origen. Las copias externas seguirán existiendo.'),button('Cancelar',()=>modal.close()),button('Borrar todo',async()=>{
      try{await db.clear(snapshot);await refresh();modal.close();$('departure').value='';$('clear').click()}
      catch{section.append(el('p','No se pudo completar el borrado. Recarga el cuaderno antes de volver a intentarlo.'))}
    },'danger'))
  },'danger'))
};
$('add').onclick=()=>edit();
$('clear').onclick=()=>{$('q').value=$('day').value='';$('history').checked=false;previous=selected='';info('');render()};
$('day').onchange=$('history').onchange=$('departure').onchange=render;
$('lookup').onsubmit=e=>{e.preventDefault();info('');render()};
$('q').oninput=()=>{if(!$('q').value)render()};
$('add').disabled=true;
if(isolatedDemo){
  // A shareable demo URL must never open the user's database or model.
  example=true;
  $('departure').value='2027-01-22';
  $('q').value='¿Dónde dejé el adaptador?';
  render();
}else Promise.all([Promise.resolve().then(()=>MemoryBook.open(indexedDB)),detectEngine()]).then(async([book])=>{
  db=book;await refresh();render();
}).catch(e=>{db=null;render();info(e.name==='Error'?e.message:'No hay almacenamiento persistente. Abre la app desde localhost en un perfil normal.')});
if(!document.documentElement.dataset.standalone&&'serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
if(location.origin==='http://127.0.0.1:8872'&&document.documentElement.dataset.standalone&&'serviceWorker' in navigator)navigator.serviceWorker.register('/offline.js').catch(()=>info('No se pudo preparar la copia sin conexión.'));
