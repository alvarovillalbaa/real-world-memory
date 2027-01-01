/* Sparse concept search is always local. Native sentence embeddings are optional. */
(function(root){
  const words = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").match(/[a-z0-9]+/g) || [];
  const ignore = new Set(words("el la lo les al los las a y o de del con mi un una mis son hay estaba se donde cual que recuerdo guardado guarda creo sobre para como sitio sitio estaba esta estuvieron deje dejar he habia tengo puse vimos estaba cosas de fue en encontras encontre compramos hace exactamente mis del mis por tengo del era algo con encuentro guardaste guarde iba lugar estaba esta los las una unos por aquel aquella las hace esta como se llama cuando visto ultimo vez que un una ese eso esa hasta quiero mi han para busca buscar ingles que es con podeis entre ahora al antes tenia hacer pasa esto dice dia dias llegue mas habia ese tus mis hace aqui ahi quien"));
  // Symmetric concepts, not free-text generation. Terms map to multiple concepts only
  // when ambiguous. Rare words keep separate lexical weight (e.g. serial numbers).
  const concepts = [
    "pasaporte dni identificacion documento documentacion identidad visado passport",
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
    "abuelita abuela yaya grandmother", "regalo obsequio regalar regalo present", "bicicleta bici", "atuendo ropa camisa camiseta prenda vestir",
    "tornillo tornillos tornilleria screw", "asiento silla butaca sillon", "piano teclado pianoforte", "acorde acordes armonia armonico",
    "autobus bus autocar", "cable cables cordon", "cerradura candado cerrojo", "idioma idiomas lengua lenguaje language"
  ].map(c=>new Set(words(c)));
  function features(text){
    const t = new Map(), add=(x,v)=>t.set(x,Math.max(v,t.get(x)||0));
    for (const w of words(text)) {
      if(ignore.has(w)|| (w.length===1 && !/\d/.test(w)))continue;
      add(w,1);
      if(w.length>4&&w.endsWith('s'))add(w.slice(0,-1),.83);
      concepts.forEach((v,i)=>{if(v.has(w))add('@'+i,1.35)});
    }
    return t;
  }
  function cosine(a,b){
    if (!Array.isArray(a)||!Array.isArray(b)||!a.length||a.length!==b.length) return 0;
    let x=0,y=0,z=0;
    for(let i=0;i<a.length;i++){x+=a[i]*b[i];y+=a[i]**2;z+=b[i]**2}
    return (x/Math.sqrt(y*z))||0;
  }
  function searchable(r){return [r.text,r.place,r.tags].filter(Boolean).join(' ')}
  function score(q,d){
    let matched=0, size=0, why=[];
    for(const [w,k] of q){
      size+=k;
      if(d.has(w)){
        matched+=Math.min(k,d.get(w));
        if(w.startsWith('@'))why.push([...concepts[Number(w.slice(1))]][0]);
        else why.push(w)
      }
    }
    return {similarity:matched/Math.max(1,size),why:[...new Set(why)].slice(0,4)};
  }
  function search(records,query,options={}){
    const q=features(query), qs=query.trim(), until=options.asOf??Infinity;
    const valid=records.filter(r=>Date.parse(r.occurredAt)<=until);
    const old=new Set(valid.flatMap(r=>r.replaces?[r.replaces]:[]));
    const key=options.model, vector=options.vector;
    return valid.map(r=>{
      const hit=score(q,features(searchable(r)));
      const semantic=key && r.model===key?cosine(vector,r.vector):0;
      const sim=semantic>=(options.threshold??.57)?semantic:0;
      return {entry:r,old:old.has(r.id),score:Math.max(hit.similarity,sim)+.22*Math.min(hit.similarity,sim),why:hit.why,semantic:!!sim};
    }).filter(row=>(options.history||!row.old)&&(!qs||row.score>=.24))
      .sort((a,b)=>b.score-a.score || Date.parse(b.entry.occurredAt)-Date.parse(a.entry.occurredAt))
  }
  const api={search,cosine,searchable,features};
  if(typeof module!=='undefined')module.exports=api;
  else root.Recall=api;
})(globalThis);
