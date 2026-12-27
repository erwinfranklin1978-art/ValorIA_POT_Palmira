/* ValorIA - núcleo geoespacial; todas las consultas se calculan en el navegador. */
(function(root){
'use strict';
const MAX_VERTICES=10000, MAX_FEATURES=200;
const getT=()=>root.turf;
const boxHit=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
const polygonTypes=new Set(['Polygon','MultiPolygon']);
function geometryOnly(input){
 if(!input||typeof input!=='object')throw Error('El archivo no contiene GeoJSON.');
 let fs=input.type==='FeatureCollection'?input.features:input.type==='Feature'?[input]:polygonTypes.has(input.type)?[{type:'Feature',geometry:input,properties:{}}]:[];
 if(!Array.isArray(fs)||!fs.length||fs.length>MAX_FEATURES)throw Error('Se admiten de 1 a 200 polígonos o multipolígonos (FeatureCollection, Feature o Geometry).');
 return fs.map(f=>{if(!f?.geometry||!polygonTypes.has(f.geometry.type))throw Error('Solo se admiten Polygon y MultiPolygon, sin puntos ni líneas.');return f.geometry;});
}
function normalize(input,crs,definitions){
 const T=getT(),P=root.proj4;if(!definitions[crs])throw Error('Seleccione un CRS admitido.');
 if(input.crs){const raw=String(input.crs?.properties?.name||input.crs?.properties?.code||'');const epsg=raw.match(/EPSG[^\d]*(\d+)$/i);if(epsg&&'EPSG:'+epsg[1]!==crs)throw Error('El CRS declarado en el archivo no coincide con el seleccionado: '+epsg[1]);if(!epsg&&!/CRS84/i.test(raw))throw Error('CRS declarado desconocido: confirme y exporte el archivo desde QGIS.');if(/CRS84/i.test(raw)&&crs!=='EPSG:4326')throw Error('El archivo declara CRS84 (longitud/latitud).');}
 for(const [id,def] of Object.entries(definitions))P.defs(id,def);
 let n=0;const polygons=[];
 for(const geo of geometryOnly(input)){
  const polys=geo.type==='Polygon'?[geo.coordinates]:geo.coordinates;
  if(!Array.isArray(polys)||!polys.length)throw Error('Geometría vacía.');
  for(const poly of polys){
   if(!Array.isArray(poly)||!poly.length)throw Error('Polígono vacío.');
   const rings=poly.map(r=>{
    if(!Array.isArray(r)||r.length<4)throw Error('Cada anillo debe tener al menos cuatro coordenadas, incluido el cierre.');
    const first=r[0],last=r[r.length-1];if(!Array.isArray(first)||!Array.isArray(last)||first[0]!==last[0]||first[1]!==last[1])throw Error('Un anillo no está cerrado. Corrija la geometría en QGIS.');
    return r.map(c=>{
     if(++n>MAX_VERTICES)throw Error('Máximo 10.000 vértices por consulta; simplifique una copia en QGIS.');
     if(!Array.isArray(c)||c.length<2||typeof c[0]!=='number'||typeof c[1]!=='number'||!Number.isFinite(c[0])||!Number.isFinite(c[1]))throw Error('Coordenada inválida.');
     if(['EPSG:3115','EPSG:9377','EPSG:3857'].includes(crs)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90)throw Error('Las coordenadas parecen geográficas, no métricas. Seleccione el CRS correcto.'); const x=crs==='EPSG:4326'?[c[0],c[1]]:P(crs,'EPSG:4326',[c[0],c[1]]);
     if(!x.every(Number.isFinite)||Math.abs(x[0])>180||Math.abs(x[1])>90)throw Error('Coordenadas fuera de WGS84. Verifique el CRS y el orden X/Y.');
     return x;
    });
   });
   const f=T.polygon(rings);if(!T.booleanValid(f)||T.kinks(f).features.length||T.area(f)<=0)throw Error('Geometría no válida o autointersección. Use Reparar geometrías en QGIS y exporte de nuevo.');
   polygons.push(f);
  }
 }
 let merged;
 try{merged=polygons.length===1?polygons[0]:T.union(T.featureCollection(polygons))}catch(e){throw Error('No fue posible unir los polígonos. Revise su topología.');}
 if(!merged||!T.booleanValid(merged)||T.area(merged)<=0)throw Error('Geometría resultante inválida.');
 merged.properties={};
 const a=T.area(merged),box=T.bbox(merged),p=T.centerOfMass(merged).geometry.coordinates;
 // Geodetic length of all rings, including holes.
 let perimeter=0;T.flattenEach(merged,f=>{for(const r of f.geometry.coordinates)perimeter+=T.length(T.lineString(r),{units:'kilometers'})*1000});
 return {feature:merged,area:a,perimeter,center:p,bbox:box,vertices:n,parts:polygons.length,crs};
}
function prepare(fc){
 const T=getT(),res=[];
 for(const [idx,f] of fc.features.entries()){
  if(!f.geometry||!polygonTypes.has(f.geometry.type))continue;
  const parts=[];T.flattenEach(f,g=>{parts.push({f:{type:'Feature',properties:{},geometry:g.geometry},b:T.bbox(g)})});
  if(parts.length)res.push({id:f.id??idx,properties:f.properties||{},b:T.bbox(f),parts});
 }
 return res;
}
function nameOf(layer,p){
 if(layer==='B')return (p.nombre||p.barrio_id||'Barrio');
 if(layer==='A42')return (p.sector_id||'')+' · '+(p.nombre||'Sector');
 if(layer==='ZHG')return 'Zona '+(p.codigo_zona_geoeconomica??'ND')+' · '+(p.valor_metro??'ND')+' valor/m² registrado';
 return (p.codigo?String(p.codigo)+' · ':'')+(p.nombre||'Sin nombre');
}
function propsFor(layer,p){
 const q={codigo:p.codigo??null,nombre:p.nombre??null,estado:p.estado??null};
 if(layer==='B')Object.assign(q,{barrio_id:p.barrio_id,comuna:p.comuna,cat_n:p.CAT24_cons_n,cat_dens:p.CAT24_cons_dens_ha});
 if(layer==='A42')Object.assign(q,{sector_id:p.sector_id,actividad:p.actividad,tratamiento:p.tratamiento});
 if(layer==='ZHG')Object.assign(q,{zona:p.codigo_zona_geoeconomica,valor_metro:p.valor_metro,vigencia:p.vigencia,subzona:p.subzona_fisica});
 if(layer==='S25Q')Object.assign(q,{decision:p.decision,criterio:p.criterio});
 return q;
}
function cross(layer,prepared,parcel,area){
 const T=getT(),bbox=T.bbox(parcel),rows=[],hits=[],errors=[];
 for(const obj of prepared){
  if(!boxHit(bbox,obj.b))continue;
  let total=0;const local=[];
  for(const part of obj.parts){
   if(!boxHit(bbox,part.b))continue;
   try{const f=T.intersect(T.featureCollection([parcel,part.f]));if(f){const a=T.area(f);if(a>1e-5){total+=a;local.push(f)}}}catch(e){if(errors.length<20)errors.push(nameOf(layer,obj.properties)+': intersección no calculable');}
  }
  if(total>1e-5){rows.push({name:nameOf(layer,obj.properties),area:total,pct:100*total/area,properties:propsFor(layer,obj.properties)});hits.push(...local);}
 }
 rows.sort((a,b)=>b.area-a.area);const sum=rows.reduce((s,r)=>s+r.area,0);
 let union=0;
 try{if(hits.length===1)union=T.area(hits[0]);else if(hits.length>1){const u=T.union(T.featureCollection(hits));union=u?T.area(u):0}}catch(e){union=null;errors.push('No se pudo calcular cobertura de unión. No sumar porcentajes.');}
 const complete=errors.length===0;let overlap=union==null?null:Math.max(0,sum-union),uncovered=union==null?null:Math.max(0,area-union);
 return {id:layer,rows,sum,union,coverage:union==null?null:100*union/area,uncovered,overlap,errors,complete};
}
function pointQuery(layer,prepared,coords){
 const T=getT(),pt=T.point(coords),b=[...coords,...coords],rows=[],errors=[];
 for(const obj of prepared){if(!boxHit(b,obj.b))continue;try{if(obj.parts.some(p=>boxHit(b,p.b)&&T.booleanPointInPolygon(pt,p.f)))rows.push({name:nameOf(layer,obj.properties),properties:propsFor(layer,obj.properties)});}catch(e){errors.push(nameOf(layer,obj.properties))}}
 return {id:layer,rows,errors,complete:!errors.length};
}
const API={normalize,prepare,cross,pointQuery,boxHit,nameOf};
root.ValorCore=API;
if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof self!=='undefined'?self:globalThis);
