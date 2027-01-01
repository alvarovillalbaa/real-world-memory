/* Sparse concept search is always local. Native sentence embeddings are optional. */
(function(root){
  const words = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").match(/[a-z0-9]+/g) || [];
  const ignore = new Set(words(`
    el la lo les al los las a y o de del con mi un una mis son hay estaba se donde cual que
    recuerdo guardado guarda creo sobre para como sitio esta estan estuvieron deje dejar he habia tengo puse vimos
    cosas fue en encontras encontre compramos hace exactamente por era algo encuentro guardaste guarde iba lugar
    unos aquel aquella llama cuando visto ultimo vez ese eso esa hasta quiero han busca buscar ingles es podeis
    entre ahora antes tenia hacer pasa esto dice dia dias llegue mas tus aqui ahi quien sea quedo quedaron meti
  `));
  // Symmetric concepts, not free-text generation. Terms map to multiple concepts only
  // when ambiguous. Rare words keep separate lexical weight (e.g. serial numbers).
  const concepts = [
    "gafas lentes anteojos", "billete billetes pasaje pasajes tiquet boleto boletos",
    "blanco blanca blancos blancas", "pequeno pequena diminuto",
    "pasaporte dni identificacion identificativa identificativo documento documentacion identidad visado passport",
    "vehiculo coche automovil carro auto car turismo", "aparcamiento aparque aparcar parking estacione estacionamiento garaje parking",
    "movil telefono iphone smartphone celular android phone", "ordenador portatil macbook laptop computadora computer",
    "alimentador cargador adaptador transformador carga charger", "pila pilas bateria baterias energia powerbank battery",
    "tarjeta memoria sd microsd almacenamiento memory", "reloj pulsera smartwatch watch", "cascos auriculares airpods audifonos headphones",
    "equipaje mochila bolsa maleta maletas backpack luggage", "llave llaves key keys", "cartera billetera monedero wallet",
    "bar restaurante cenar comer comida cena almorzar tapeo cenamos comedor restaurant", "cafe cafeterias cafeteria desayunar desayuno brunch coffee",
    "alojamiento hospedaje hospedarse dormir hotel apartamento hostal pension albergue alojamiento dormir hostel",
    "avion vuelo aviones aeronave aeropuerto volar plane flight", "ferrocarril tren trenes estacion ferroviaria railway train",
    "mar playa costa litoral orilla oceano beach ocean", "fotografia fotografias camara fotos fotografiar foto camera",
    "libro lectura novela leer libreria book", "escritorio mesa despacho escritorio pupitre desk", "estanteria repisa balda estante librero",
    "cajon cajonera gaveta drawer", "colorado rojo roja rojos rojas red", "azul azules blue", "negro negra negros negras black",
    "robot biped bipedo automata robotica", "placa pcb circuito electronica", "arandela arandelas washer",
    "bici bicicleta ciclismo bike", "senderismo caminar ruta excursion paseo hiking", "entrenamiento gimnasio pesas entrenar gym",
    "reparar arreglar repare arreglo arregle solucion solucione reparar reparacion", "perdido olvide olvido falta desaparecio perdi extravie",
    "abuelita abuela yaya grandmother", "regalo obsequio regalar regalo present", "atuendo ropa camisa camiseta prenda vestir",
    "tornillo tornillos tornilleria screw", "asiento silla butaca sillon", "piano teclado pianoforte", "acorde acordes armonia armonico",
    "autobus bus autocar", "cable cables cordon", "cerradura candado cerrojo", "idioma idiomas lengua lenguaje language"
  ].map(c=>new Set(words(c)));
  const groups = new Map();
  concepts.forEach((v,i)=>v.forEach(w=>groups.set(w,i)));
  function tokens(text) {
    return words(text).filter(w=>!ignore.has(w)&&(w.length>1||/\d/.test(w)));
  }
  function features(text){
    const t = new Map();
    for(const word of tokens(text)){
      t.set(word,1);
      if(word.length>4&&word.endsWith('s'))t.set(word.slice(0,-1),1);
      if(groups.has(word))t.set('@'+groups.get(word),1);
    }
    return t;
  }
  function terms(text) {
    const positive=new Set(), excluded=new Set();
    let negate=false;
    for(const token of tokens(text)){
      if(['sin','no','excepto','menos'].includes(token)){negate=true;continue}
      (negate?excluded:positive).add(token);
      negate=false;
    }
    return {positive:[...positive],excluded:[...excluded]};
  }
  function cosine(a,b){
    if (!Array.isArray(a)||!Array.isArray(b)||!a.length||a.length!==b.length) return 0;
    let x=0,y=0,z=0;
    for(let i=0;i<a.length;i++){
      if(!Number.isFinite(a[i])||!Number.isFinite(b[i]))return 0;
      x+=a[i]*b[i];y+=a[i]**2;z+=b[i]**2
    }
    const ratio=x/Math.sqrt(y*z);
    return Number.isFinite(ratio)?Math.min(1,ratio):0;
  }
  function searchable(r){return [r.text,r.place,r.tags].filter(Boolean).join(' ')}
  function sameEncoder(a,b){
    return !!a.model && a.model===b.model && a.provider===b.provider &&
      a.indexVersion===b.indexVersion && a.dimensions===b.dimensions &&
      (a.dimensions===undefined || (a.dimensions===a.vector?.length && b.dimensions===b.vector?.length));
  }
  function embedding({model,provider,dimensions,vector}){
    if(!model || typeof model!=='string'||!provider||typeof provider!=='string'||
      !Array.isArray(vector)||!vector.length||vector.length>8192||dimensions!==vector.length||
      !vector.every(Number.isFinite)||!vector.some(Boolean))return {};
    return {indexVersion:1,provider,model,dimensions,vector};
  }
  function match(word,doc){
    if(doc.has(word))return 1;
    if(word.length>4&&word.endsWith('s')&&doc.has(word.slice(0,-1)))return .95;
    return groups.has(word)&&doc.has('@'+groups.get(word)) ? .72 : 0;
  }
  function search(records,query,options={}){
    const {positive,excluded}=terms(query), qs=query.trim(), until=options.asOf??Infinity;
    if(qs&&!positive.length)return [];
    const valid=records.filter(r=>Date.parse(r.occurredAt)<=until);
    const old=new Set(valid.flatMap(r=>r.replaces?[r.replaces]:[])), hits=[];
    for(const r of valid){
      if(!options.history && old.has(r.id))continue;
      if(!qs){hits.push({entry:r,old:old.has(r.id),score:0,why:[],semantic:false});continue}
      const doc=features(searchable(r)), why=[];
      if(excluded.some(w=>match(w,doc)))continue;
      const weights=positive.map(w=>match(w,doc));
      const matched=weights.filter(Boolean).length;
      // Preserve discriminators. A shared place or colour cannot stand in for
      // the object in a multi-term query, even with a high sentence cosine.
      const coverage=matched/positive.length;
      if(coverage<2/3 && (positive.length>1 || excluded.length))continue;
      for(let i=0;i<weights.length;i++){
        if(weights[i])why.push((weights[i]<.9?'Concepto · ':'Texto · ')+positive[i]);
      }
      const sparse=weights.reduce((sum,n)=>sum+n,0)/positive.length;
      const raw=sameEncoder(options,r)?cosine(options.vector,r.vector):0;
      const dense=raw>=(options.threshold??.75)?raw:0;
      if(!sparse&&!dense)continue;
      if(dense)why.push('Frase similar · coseno '+dense.toFixed(2));
      const score=Math.max(sparse,.65*dense)+.2*Math.min(sparse,dense);
      hits.push({entry:r,old:old.has(r.id),score,why,semantic:!!dense});
    }
    return hits.sort((a,b)=>b.score-a.score || Date.parse(b.entry.occurredAt)-Date.parse(a.entry.occurredAt))
  }
  function resolveQuestion(query,previous,day,departure){
    const prior=/\bantes\s+del\s+viaje\b/i;
    const before=prior.test(query), cleaned=query.replace(prior,'').trim();
    const text=before&&!terms(cleaned).positive.length?previous:cleaned;
    if(before&&!departure)return {error:'Elige la fecha de salida para buscar antes del viaje.'};
    if(before&&!text)return {error:'Indica el objeto, por ejemplo «adaptador antes del viaje».'};
    const dayEnd=day?Date.parse(day+'T23:59:59.999'):Infinity;
    const asOf=before?Math.min(dayEnd,Date.parse(departure+'T00:00:00')-1):dayEnd;
    return {text,asOf,before};
  }
  const api={search,cosine,searchable,features,resolveQuestion,sameEncoder,embedding};
  if(typeof module!=='undefined')module.exports=api;
  else root.Recall=api;
})(globalThis);
