/* IndexedDB v2 keeps evidence and drafts separate. All checks and dependent
   writes run in the same transaction, including duplicate checks on restore. */
(function(root){
  'use strict';
  const recall=typeof module==='undefined'?root.Recall:require('./retrieve.js');
  const LIMIT=64*1024*1024,MAX_RECORDS=10000;
  const fields=['id','occurredAt','text','source','place','tags','photo','audio','capturedAt','replaces','captureId','captureSource'];
  const portable=r=>Object.fromEntries(fields.filter(k=>r[k]!=null).map(k=>[k,r[k]]));
  const card=r=>({schema:'memory/v1',record:portable(r)});
  function backup(rows){
    valid(rows.length<=MAX_RECORDS,'Más de 10.000 versiones. Exporta las fichas por separado.');
    return {schema:'memory/backup-v1',records:rows.map(portable)};
  }
  const valid=(condition,message='El archivo contiene un registro no válido.')=>{
    if(!condition)throw Error(message);
  };
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
  function date(s){
    if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(s))return false;
    const time=Date.parse(s);
    return Number.isFinite(time)&&new Date(time).toISOString().slice(0,19)===s.slice(0,19);
  }
  function clean(r){
    valid(r&&typeof r==='object'&&Object.keys(r).every(k=>fields.includes(k)));
    valid(id(r.id)&&date(r.occurredAt)&&typeof r.text==='string'&&r.text.trim()&&r.text.length<=2500);
    valid(typeof r.source==='string'&&r.source.length<=80&&r.source.trim());
    for(const [key,max] of [['place',160],['tags',300],['captureId',256],['captureSource',80]]){
      if(r[key]!=null)valid(typeof r[key]==='string'&&r[key].length<=max);
    }
    if(r.replaces!=null)valid(id(r.replaces)&&r.replaces!==r.id);
    if(r.capturedAt!=null)valid(date(r.capturedAt));
    for(const [key,mime] of [['photo',/^data:image\/jpeg;base64,\/9j\//],
      ['audio',/^data:audio\/(?:webm|mp4|ogg|wav|x-m4a|aac)(?:;codecs=[a-zA-Z0-9.,"-]+)?;base64,/]]){
      if(r[key]==null)continue;
      const data=r[key];
      valid(typeof data==='string'&&data.length<=16_000_000&&mime.test(data));
      const b64=data.slice(data.indexOf(',')+1);
      valid(b64.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(b64));
      valid(atob(b64.slice(-4)).length>0);
    }
    return portable(r);
  }
  const captureKey=r=>JSON.stringify([r.captureSource??null,r.captureId]);
  function plan(payload,current){
    const single=payload?.schema==='memory/v1';
    const imported=single?[payload.record]:payload?.schema==='memory/backup-v1'?payload.records:null;
    valid(Array.isArray(imported)&&imported.length>0&&imported.length<=MAX_RECORDS,'Formato o tamaño de copia no admitido.');
    const known=new Map(current.map(r=>[r.id,r]));
    const captures=new Set(current.filter(r=>r.captureId).map(captureKey));
    const additions=[];
    let detached=0;
    for(const raw of imported){
      const r=clean(raw);
      if(single&&r.replaces&&!known.has(r.replaces)){delete r.replaces;detached++}
      if(known.has(r.id)){
        valid(JSON.stringify(portable(known.get(r.id)))===JSON.stringify(r),'El mismo identificador contiene datos distintos.');
      }else{
        if(r.captureId){
          const key=captureKey(r);
          valid(!captures.has(key),'La misma foto de origen figura en dos registros.');
          captures.add(key);
        }
        additions.push(r);known.set(r.id,r);
      }
    }
    const parents=new Set(),visited=new Set();
    for(const r of known.values()){
      if(r.replaces){
        valid(known.has(r.replaces)&&!parents.has(r.replaces),'Historial incompleto o bifurcado.');
        parents.add(r.replaces);
      }
    }
    for(const r of known.values()){
      const path=new Set();
      for(let node=r;node&&!visited.has(node.id);node=known.get(node.replaces)){
        valid(!path.has(node.id),'El historial contiene un ciclo.');
        path.add(node.id);
      }
      for(const key of path)visited.add(key);
    }
    return {additions,duplicates:imported.length-additions.length,detached};
  }
  async function reindex(rows,embed,write,active,progress){
    if(!active())return;
    const profile=await embed('índice local');
    valid(profile.vector,'Motor no disponible. Reintenta con el modelo local activado.');
    let count=0;
    for(const row of rows){
      if(!active())return;
      if(!recall.sameEncoder(row,profile)){
        const vector=await embed(recall.searchable(row));
        if(!active())return;
        valid(recall.sameEncoder(vector,profile),'Motor interrumpido o modificado. Puedes reanudar.');
        await write(row,vector);
      }
      progress(++count,profile);
    }
  }
  function open(factory){
    return new Promise((ok,no)=>{
      const req=factory.open('real-world-memory-v1',2);
      req.onupgradeneeded=event=>{
        if(event.oldVersion===0)req.result.createObjectStore('events',{keyPath:'id'});
        req.result.createObjectStore('drafts',{keyPath:'id'});
        req.result.createObjectStore('meta');
      };
      let blocked=false;
      req.onblocked=()=>{blocked=true;no(Error('Cierra las otras pestañas del cuaderno y recarga.'))};
      req.onerror=()=>no(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        if(blocked){db.close();return}
        db.onversionchange=()=>db.close();
        ok(session(db));
      };
    });
  }
  function session(db){
    function atomic(reads,fn,mode='readwrite'){
      return new Promise((ok,no)=>{
        const targets=Object.keys(reads);
        const tx=db.transaction(targets,mode);
        let pending=targets.length, failure, result;
        const data={},stores={};
        tx.oncomplete=()=>ok(result);
        tx.onabort=()=>no(failure||tx.error||Error('Cambio interrumpido.'));
        for(const target of targets){
          const store=stores[target]=tx.objectStore(target);
          const req=reads[target]===true?store.getAll():store.get(reads[target]);
          req.onsuccess=()=>{
            data[target]=req.result;
            if(!--pending){
              try{result=fn(data,stores)}catch(e){failure=e;tx.abort()}
            }
          };
        }
      });
    }
    function check(data,draft,rev){
      valid((data.meta??0)===draft.generation&&(data.drafts?.revision??0)===rev,
        'Otra pestaña cambió el borrador. Recarga para revisar los datos.');
    }
    const view=()=>atomic({events:true,drafts:true,meta:0},({events,drafts,meta})=>
      ({rows:events,drafts,generation:meta??0}),'readonly');
    const writeDraft=(draft,rev)=>atomic({drafts:draft.id,meta:0,events:draft.replaces||''},(data,stores)=>{
      check(data,draft,rev);
      valid(!draft.replaces||data.events,'La versión anterior se ha borrado.');
      stores.drafts.put({...draft,revision:rev+1});
      return rev+1;
    });
    const discard=(draft,rev)=>atomic({drafts:draft.id,meta:0},(data,stores)=>{
      check(data,draft,rev);stores.drafts.delete(draft.id);
    });
    const commit=(draft,rev,record)=>atomic({events:true,drafts:draft.id,meta:0},(data,stores)=>{
      check(data,draft,rev);
      if(record.replaces)valid(data.events.some(r=>r.id===record.replaces)&&!data.events.some(r=>r.replaces===record.replaces),
        'La versión anterior ha cambiado. Revisa el historial antes de guardar.');
      if(record.captureId)valid(!data.events.some(r=>r.captureId&&captureKey(r)===captureKey(record)),
        'Esa foto ya está guardada. Quita la foto o vuelve a capturar.');
      stores.events.add(record);
      stores.drafts.delete(draft.id);
    });
    // getAll() returns the same primary-key order for both snapshots. Compare
    // portable evidence rather than vectors, which can be rebuilt in parallel.
    const stale='El cuaderno ha cambiado. Recarga antes de continuar.';
    function checkView({events,drafts,meta},expected){
      valid((meta??0)===expected.generation&&events.length===expected.rows.length&&
        events.every((row,i)=>fields.every(k=>(row[k]??null)===(expected.rows[i][k]??null))),stale);
      if(drafts)valid(drafts.length===expected.drafts.length&&drafts.every((d,i)=>
        d.id===expected.drafts[i].id&&d.revision===expected.drafts[i].revision),stale);
    }
    const exportCopy=(expected,id)=>atomic({events:true,meta:0},data=>{
      checkView(data,expected);
      if(!id)return backup(data.events);
      const row=data.events.find(r=>r.id===id);
      valid(row,stale);
      return card(row);
    },'readonly');
    const remove=(id,expected)=>atomic({events:true,drafts:true,meta:0},(data,stores)=>{
      if(expected)checkView(data,expected);
      const {events,drafts}=data;
      const old=events.find(e=>e.id===id);
      valid(old,'Ese recuerdo ya se ha borrado.');
      for(const row of events)if(row.replaces===id)stores.events.put({...row,replaces:old.replaces});
      for(const draft of drafts)if(draft.replaces===id)stores.drafts.delete(draft.id);
      stores.events.delete(id);
    });
    const clear=expected=>atomic({events:true,drafts:true,meta:0},(data,stores)=>{
      if(expected)checkView(data,expected);
      stores.events.clear();stores.drafts.clear();stores.meta.put((data.meta??0)+1,0);
    });
    const updateIndex=(snapshot,embedding)=>atomic({events:snapshot.id},({events:row},stores)=>{
      valid(row&&row.occurredAt===snapshot.occurredAt&&recall.searchable(row)===recall.searchable(snapshot),
        'El cuaderno ha cambiado. Recarga y reanuda.');
      stores.events.put({...row,...embedding});
    });
    const restore=(payload,preview,generation)=>atomic({events:true,meta:0},({events,meta},stores)=>{
      if(generation!==undefined)valid(generation===(meta??0),stale);
      const next=plan(payload,events);
      valid(JSON.stringify(next.additions)===JSON.stringify(preview.additions),
        'El cuaderno ha cambiado. Revisa el archivo otra vez.');
      for(const r of next.additions)stores.events.add(r);
    });
    return {view,writeDraft,discard,commit,remove,clear,updateIndex,restore,exportCopy,close:()=>db.close()};
  }
  const api={open,backup,card,plan,reindex,LIMIT};
  if(typeof module!=='undefined')module.exports=api;
  else root.MemoryBook=api;
})(globalThis);
