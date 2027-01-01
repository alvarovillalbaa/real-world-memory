/* Sparse concept search is always local. Native sentence embeddings are optional. */
(function(root){
  const words = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/\b(?:boarding pass|tarjeta de embarque|cartao de embarque)\b/g,'boardingpass')
    .match(/[a-z]+-\d+[a-z0-9]*|[a-z0-9]+/g) || [];
  const ignore = new Set(words(`
    el la lo les al los las a y o de del con mi un una mis son hay estaba se donde cual que
    recuerdo guardado guarda creo sobre para como sitio esta estan estuvieron deje dejar he habia tengo puse vimos
    cosas fue en encontras encontre compramos hace exactamente por era algo encuentro guardaste guarde iba lugar
    the my our a an where did do does i it what was were which in is are of to for have put left leave keep kept
    da das dos do meu minha onde ficou estava fica guardei deixei uma um o os as em ao para com naquela
    busco se llamaba equipo llevé utilizo use aquel cuando aun siguen
    unos aquel aquella llama cuando visto ultimo vez ese eso esa hasta quiero han busca buscar ingles es podeis
    entre ahora antes tenia hacer pasa esto dice dia dias llegue mas tus aqui ahi quien sea quedo quedaron meti
  `));
  // These qualifiers can distinguish two otherwise identical objects. Require
  // them even when the remaining words or a sentence vector match strongly.
  const qualifiers=[
    "blanco blanca blancos blancas white branco branca", "negro negra negros negras black preto preta",
    "colorado rojo roja rojos rojas red vermelho vermelha", "azul azules blue",
    "amarillo amarilla yellow amarelo amarela", "verde verdes green", "naranja orange laranja",
    "gris grey gray cinza", "morado morada purple roxo roxa", "marron brown castanho castanha",
    "corto corta short curta curto", "largo larga long comprido comprida",
    "pequeno pequena diminuto small", "mediano mediana medium medio media", "grande large big",
  ];
  // Symmetric concepts with separate exact-word evidence.
  const concepts = [
    ...qualifiers,
    "gafas lentes anteojos glasses oculos", "billete billetes pasaje pasajes tiquet boleto boletos ticket bilhete passagem pase",
    "noche nocturno nocturna night noite", "tripode tripe tripod", "gorro sombrero gorra hat cap chapeu",
    "enchufe toma socket plug tomada", "funda estuche pouch case estojo",
    "pasaporte dni identificacion identificativa identificativo documento documentacion identidad visado passport",
    "vehiculo coche automovil carro auto car turismo", "aparcamiento aparque aparcar parking estacione estacionamiento garaje park parque estacionamento",
    "movil telefono iphone smartphone celular android phone telefone", "ordenador portatil macbook laptop computadora computer computador",
    "alimentador cargador adaptador transformador carga charger carregador adapter adaptor", "pila pilas bateria baterias energia powerbank battery",
    "tarjeta memoria sd microsd almacenamiento memory", "reloj pulsera smartwatch watch", "cascos auriculares airpods audifonos headphones",
    "equipaje mochila bolsa maleta maletas backpack luggage", "llave llaves key keys chave chaves", "cartera billetera monedero wallet carteira",
    "bar restaurante cenar comer comida cena almorzar tapeo cenamos comedor restaurant", "cafe cafeterias cafeteria desayunar desayuno desayune desayunamos brunch coffee",
    "alojamiento hospedaje hospedarse dormir hotel apartamento hostal pension albergue alojamiento dormir hostel",
    "avion vuelo aviones aeronave aeropuerto volar plane flight", "ferrocarril tren trenes estacion ferroviaria railway train trem comboio",
    "mar playa costa litoral orilla oceano beach ocean", "fotografia fotografias camara fotos fotografiar fotografico fotografica foto camera",
    "libro lectura novela leer libreria book", "escritorio mesa despacho escritorio pupitre desk", "estanteria repisa balda estante librero",
    "cajon cajonera gaveta drawer",
    "robot biped bipedo automata robotica", "placa pcb circuito electronica", "arandela arandelas washer",
    "bici bicicleta ciclismo bike", "senderismo caminar ruta excursion paseo hiking", "entrenamiento gimnasio pesas entrenar gym",
    "reparar arreglar repare arreglo arregle solucion solucione reparar reparacion", "perdido olvide olvido falta desaparecio perdi extravie",
    "abuelita abuela yaya grandmother", "regalo obsequio regalar regalo present", "atuendo ropa camisa camiseta prenda vestir",
    "tornillo tornillos tornilleria screw", "asiento silla butaca sillon", "piano teclado pianoforte", "acorde acordes armonia armonico",
    "autobus bus autocar onibus autocarro", "cable cables cordon fio cabo cord wire", "cerradura candado cerrojo", "idioma idiomas lengua lenguaje language"
  ].map(c=>new Set(words(c)));
  const groups = new Map();
  concepts.forEach((v,i)=>v.forEach(w=>groups.set(w,i)));
  const required=word=>/\d/.test(word)||groups.get(word)<qualifiers.length;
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
      if(['sin','no','excepto','menos','not','without','except','sem','nao'].includes(token)){negate=true;continue}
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
    // A clock correction can put an intermediate revision after the cutoff.
    // Follow every replacement link, but never surface the excluded evidence.
    const parents=new Map(records.map(r=>[r.id,r.replaces]));
    const old=new Set(), hits=[];
    for(const r of valid){
      for(let id=r.replaces;id&&!old.has(id);id=parents.get(id))old.add(id);
    }
    const subjects=positive.filter(word=>!required(word));
    for(const r of valid){
      if(!options.history && old.has(r.id))continue;
      if(!qs){hits.push({entry:r,old:old.has(r.id),score:0,why:[],semantic:false});continue}
      const doc=features(searchable(r)), why=[];
      if(excluded.some(w=>match(w,doc)))continue;
      const weights=positive.map(w=>match(w,doc));
      if(positive.some((word,i)=>required(word)&&!weights[i]))continue;
      if(subjects.length&&subjects.length<positive.length&&!subjects.some(word=>match(word,doc)))continue;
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
    const prior=/\b(?:antes\s+del\s+viaje|before\s+the\s+trip|antes\s+da\s+viagem)\b/i;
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
