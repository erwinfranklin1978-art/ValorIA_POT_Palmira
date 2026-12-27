importScripts('../vendor/turf.min.js','../vendor/proj4.js','core.js');
const cache=new Map();
async function getLayer(l){
 if(!cache.has(l.id)){
  const response=await fetch(new URL('../../data/'+l.file,self.location.href));if(!response.ok)throw Error('No se pudo cargar '+l.file);
  const data=await response.json();cache.set(l.id,ValorCore.prepare(data));
 }
 return cache.get(l.id);
}
self.onmessage=async({data:m})=>{
 try{
  if(m.type==='normalize'){const result=ValorCore.normalize(m.geojson,m.crs,m.defs);postMessage({id:m.id,type:'result',result});return}
  const all=[];let i=0;
  for(const l of m.layers){
   postMessage({id:m.id,type:'progress',label:l.label,current:++i,total:m.layers.length});
   try{const arr=await getLayer(l);all.push(m.type==='point'?ValorCore.pointQuery(l.id,arr,m.coords):ValorCore.cross(l.id,arr,m.parcel,m.area));}
   catch(e){all.push({id:l.id,rows:[],errors:[e.message],complete:false,union:null,coverage:null,uncovered:null,overlap:null});}
  }
  postMessage({id:m.id,type:'result',result:all});
 }catch(e){postMessage({id:m.id,type:'error',message:e.message||String(e)});}
};
