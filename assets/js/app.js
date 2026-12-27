'use strict';
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);if(cls)n.className=cls;return n};
const fmt=(x,n=2)=>x===null||x===undefined||!Number.isFinite(Number(x))?'ND':Number(x).toLocaleString('es-CO',{maximumFractionDigits:n,minimumFractionDigits:n});
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const safeURL=s=>{try{const u=new URL(s);return u.protocol==='https:'?u.href:null}catch{return null}};
const loadedGeo=new Map(),mapFiles=new Map(),sourceJobs=new Map(),layersById=new Map(),active=new Set(),opacity=new Map(),controls=new Map();
const palette={normativa:'#4a8d89',condicionantes:'#ac654d',entorno:'#58895b',movilidad:'#986c48',economia:'#9a6845',control:'#cf9835',limites:'#455d60'};
const groupLabels={limites:'Límites',normativa:'Normativa histórica',condicionantes:'Amenazas y protección',entorno:'Estructura urbana y espacio público',movilidad:'Movilidad',economia:'Economía y catastro',control:'Control y contexto'};
const groupOrder=['limites','normativa','condicionantes','entorno','movilidad','economia','control'];
const state={mode:'norm',manifest:null,docs:null,map:null,parcel:null,selection:null,results:null,draw:false,vertices:[],task:0,ready:false,busy:false,hovered:null,markers:[],worker:null,pending:new Map(),showLegend:true};
const map=$('map'),viewport=$('workspace'),status=$('map-status');
const spatialIds=['B','A42','A33','A37','A9','A9A','A6B','A6D','C6D','A10','C10','A27','A32','S25Q','ZHG'];
function say(s){status.textContent=s}
function showRight(){viewport.classList.remove('right-hidden');if(innerWidth<=800)viewport.classList.add('left-hidden');state.map?.resize()}
function busy(flag){state.busy=flag;$('pdf').disabled=flag||!state.selection||!state.results;$('csv').disabled=flag||!state.selection||!state.results}
async function data(name){const r=await fetch('data/'+name);if(!r.ok)throw Error('No se pudo cargar '+name);return r.json()}
function sourceData(id){const l=layersById.get(id);if(!mapFiles.has(id))mapFiles.set(id,data(l.file));return mapFiles.get(id)}
function bboxBounds(b){return [[b[0],b[1]],[b[2],b[3]]]}
function hatch(color){const c=document.createElement('canvas');c.width=c.height=12;const x=c.getContext('2d');x.strokeStyle=color;x.lineWidth=2;x.beginPath();for(let i=-12;i<=12;i+=12){x.moveTo(i,12);x.lineTo(i+12,0)}x.stroke();return x.getImageData(0,0,12,12)}
function colorExpr(l){return ['coalesce',['get','color'],palette[l.group]||'#6f918c']}
const heightKey=()=>('pisos_'+$('usage').value+'_ref');
function alturaExpression(){return ['*',['coalesce',['get',heightKey()],0],Number($('floorheight').value)]}
const colorsFloors=['interpolate',['linear'],['coalesce',['get','pisos_otros_ref'],0],1,'#b5ded1',3,'#72b6a6',5,'#2b8a85',10,'#145466'];
const economicExpr=['case',['>', ['coalesce',['get','ZHG2022_cobertura_pct'],0],0],['step',['coalesce',['get','ZHG2022_media_pond'],0],'#F0E9B2',300000.01,'#E8C96D',500000.01,'#D58E47',700000.01,'#AF5342',900000.01,'#74354A'],'#d8dfdc'];
const fillOpacity=id=>opacity.get(id)??.65;
function topLayers(){const m=state.map;for(const id of ['B-line','selected-fill','selected-line','predio-fill','predio-line','draw-line','draw-points','point-marker'])if(m.getLayer(id))m.moveLayer(id)}
async function ensureLayer(id){
 if(sourceJobs.has(id))return sourceJobs.get(id);
 const promise=(async()=>{
 const m=state.map,l=layersById.get(id);if(!l)return;
 const geo=await sourceData(id);loadedGeo.set(id,geo);m.addSource(id,{type:'geojson',data:geo,generateId:true,tolerance:.3});
 const layout={visibility:'none'};
 if(l.geom==='polygon'){
   if(id==='B'){m.addLayer({id:'B-line',type:'line',source:id,layout,paint:{'line-color':'#42615e','line-width':['interpolate',['linear'],['zoom'],10,.55,16,1.25],'line-opacity':.8}})}
   else{
     const pattern=l.group==='condicionantes'?['A6B','A6D','C6D'].includes(id)?'risk-hatch':'green-hatch':null;
     const paint=pattern?{'fill-pattern':pattern,'fill-opacity':fillOpacity(id)}:{'fill-color':id==='BVAL'?economicExpr:colorExpr(l),'fill-opacity':['case',['boolean',['feature-state','hover'],false],Math.min(.98,fillOpacity(id)+.25),fillOpacity(id)]};
     m.addLayer({id:id+'-fill',type:'fill',source:id,layout,paint});
     m.addLayer({id:id+'-line',type:'line',source:id,layout,paint:{'line-color':pattern?pattern==='risk-hatch'?'#a64b36':'#387b5e':id==='BVAL'?'#526d6a':colorExpr(l),'line-width':['case',['boolean',['feature-state','hover'],false],2.2,.62],'line-opacity':.83}});
     if(id==='A42'){
       const key=heightKey();m.addLayer({id:'A42-3d',type:'fill-extrusion',source:id,layout,filter:['>', ['coalesce',['get',key],0],0],paint:{'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get',key],0],1,'#b5ded1',3,'#72b6a6',5,'#2b8a85',10,'#145466'],'fill-extrusion-height':alturaExpression(),'fill-extrusion-opacity':.77,'fill-extrusion-base':0}});
     }
   }
 }else if(l.geom==='line'){
  m.addLayer({id:id+'-line',type:'line',source:id,layout,paint:{'line-color':colorExpr(l),'line-width':id==='A28'?2.3:1.7,'line-opacity':fillOpacity(id)}})
 }else if(l.geom==='point'){
  m.addLayer({id:id+'-point',type:'circle',source:id,layout,paint:{'circle-color':colorExpr(l),'circle-radius':4,'circle-stroke-color':'#fff','circle-stroke-width':1,'circle-opacity':fillOpacity(id)}})
 }
 topLayers();return geo;
 })();sourceJobs.set(id,promise);promise.catch(()=>sourceJobs.delete(id));return promise;
}
function setVis(id,on){const m=state.map;if(!m)return;for(const suffix of ['fill','line','point']){const lid=id+'-'+suffix;if(m.getLayer(lid))m.setLayoutProperty(lid,'visibility',on&&!(id==='A42'&&state.mode==='3d'&&suffix==='fill')?'visible':'none')}if(id==='A42'&&m.getLayer('A42-3d'))m.setLayoutProperty('A42-3d','visibility',on&&state.mode==='3d'?'visible':'none')}
async function setLayer(id,on,quiet=false){
 if(on)active.add(id);else active.delete(id);
 const c=controls.get(id);if(c){c.check.checked=on;c.slider.hidden=!on}
 if(!on){setVis(id,false);renderLegend();return}
 if(!quiet)say('Cargando '+layersById.get(id).label+'…');
 try{await ensureLayer(id);setVis(id,active.has(id));if(!quiet)say('Capas listas · consulta preliminar');renderLegend()}
 catch(e){active.delete(id);if(c){c.check.checked=false;c.slider.hidden=true}say('Error al cargar '+layersById.get(id).label+': '+e.message)}
}
function updateOpacity(id,value){opacity.set(id,value);const m=state.map;
 if(m.getLayer(id+'-fill'))m.setPaintProperty(id+'-fill','fill-opacity',layersById.get(id).group==='condicionantes'?value:['case',['boolean',['feature-state','hover'],false],Math.min(.98,value+.22),value]);
 if(m.getLayer(id+'-line')&&(id==='B'||layersById.get(id).geom==='line'))m.setPaintProperty(id+'-line','line-opacity',value);
 if(m.getLayer(id+'-point'))m.setPaintProperty(id+'-point','circle-opacity',value);
 if(id==='A42'&&m.getLayer('A42-3d'))m.setPaintProperty('A42-3d','fill-extrusion-opacity',value);
}
function buildLayerPanel(){
 const box=$('layer-list');box.replaceChildren();
 for(const group of groupOrder){const ls=[...layersById.values()].filter(l=>l.group===group);if(!ls.length)continue;const d=el('details',undefined,'group');d.open=['limites','normativa','condicionantes'].includes(group);d.append(el('summary',groupLabels[group]));for(const l of ls){
  const wrap=el('div',undefined,'layer-item'),label=el('label',undefined,'layer-line'),check=el('input');check.type='checkbox';check.id='layer-'+l.id;check.checked=active.has(l.id);check.setAttribute('aria-label',l.label);const sw=el('i',undefined,'sw');sw.style.background=palette[l.group];label.append(check,sw,el('span',l.label));wrap.append(label);
  const s=el('div',undefined,'layer-opacity'),range=el('input'),out=el('output',Math.round(fillOpacity(l.id)*100)+'%');range.type='range';range.min='0.15';range.max='1';range.step='.05';range.value=String(fillOpacity(l.id));range.setAttribute('aria-label','Opacidad '+l.label);s.append(range,out);s.hidden=!check.checked||l.id==='B';wrap.append(s);check.onchange=()=>setLayer(l.id,check.checked);range.oninput=()=>{out.textContent=Math.round(Number(range.value)*100)+'%';updateOpacity(l.id,Number(range.value))};controls.set(l.id,{check,slider:s});d.append(wrap);
 }box.append(d)}
}
function legendEntries(id){
 const l=layersById.get(id);if(!l)return [];
 if(id==='ZHG'||id==='BVAL')return state.manifest.rango_zhg.map(r=>[r.color,r.nombre]).concat(id==='BVAL'?[['#d8dfdc','ND']]:[]);
 if(id==='CAT')return state.manifest.rango_cat.map(r=>[r.color,r.nombre]);
 if(id==='B')return [['#42615e','Límites de barrio']];
 if(id==='S25Q')return [['#e59a32','Superficie excluida (sin clasificar)']];
 if(id==='A42'&&state.mode==='3d')return [['#b5ded1','1–2 pisos'],['#72b6a6','3 pisos'],['#2b8a85','5 pisos'],['#145466','10 pisos']];
 if(l.group==='condicionantes')return [[['A6B','A6D','C6D'].includes(id)?'#a64b36':'#387b5e','Achurado · ver clase al consultar']];
 let fs=loadedGeo.get(id)?.features||[];if(!Array.isArray(fs))fs=[];
 if(id==='A42')return state.docs.sectores.map(s=>[s.color,s.sector_id+' '+s.nombre]);
 const k=new Set();return fs.map(f=>[f.properties.color||palette[l.group],f.properties.nombre||f.properties.codigo||l.label]).filter(x=>{if(k.has(x[1]))return false;k.add(x[1]);return true}).slice(0,30);
}
function renderLegend(){if(!state.manifest)return;const box=$('legend');box.replaceChildren();for(const id of active){if(!state.map?.getSource(id))continue;const l=layersById.get(id);box.append(el('h4',l.label));let items=legendEntries(id);if(!items.length)items=[[palette[l.group],l.source]];for(const [color,label] of items){const row=el('div',undefined,'legend-row'),i=el('i');i.style.background=color;row.append(i,el('span',label));box.append(row)}}}
async function setMode(mode){state.mode=mode;document.querySelectorAll('.mode').forEach(b=>{const a=b.dataset.mode===mode;b.classList.toggle('active',a);b.setAttribute('aria-pressed',String(a))});$('econ-tools').hidden=mode!=='econ';$('three-tools').hidden=mode!=='3d';let desired=mode==='econ'?['B',$('economic-theme').value]:mode==='3d'?['B','A42']:['B','A42'];for(const id of [...active])if(!desired.includes(id))await setLayer(id,false,true);for(const id of desired)await setLayer(id,true,true);for(const id of active)setVis(id,true);if(mode==='3d'){update3D();state.map.easeTo({pitch:53,bearing:-17,duration:450});say('3D: alturas documentales ilustrativas; no modela edificios')}else{state.map.easeTo({pitch:0,bearing:0,duration:350});say(mode==='econ'?'Referencia histórica · mercado y AVM pendientes':'Cartografía normativa histórica · A42 S25 revisado')}renderLegend()}
function update3D(){const m=state.map,key=heightKey();$('floor-value').value=fmt(Number($('floorheight').value),2)+' m';if(m?.getLayer('A42-3d')){m.setFilter('A42-3d',['>', ['coalesce',['get',key],0],0]);m.setPaintProperty('A42-3d','fill-extrusion-height',alturaExpression());m.setPaintProperty('A42-3d','fill-extrusion-color',['interpolate',['linear'],['coalesce',['get',key],0],1,'#b5ded1',3,'#72b6a6',5,'#2b8a85',10,'#145466']);renderLegend()}}
function workerRequest(type,args,progress){return new Promise((resolve,reject)=>{const id=++state.task;state.pending.set(id,{resolve,reject,progress});state.worker.postMessage({id,type,...args})})}
function bindWorker(){state.worker=new Worker('assets/js/worker.js');state.worker.onmessage=({data:m})=>{const q=state.pending.get(m.id);if(!q)return;if(m.type==='progress'){q.progress?.(m);return}state.pending.delete(m.id);if(m.type==='error')q.reject(Error(m.message));else q.resolve(m.result)};state.worker.onerror=e=>{for(const q of state.pending.values())q.reject(Error('El motor espacial no pudo iniciarse: '+e.message));state.pending.clear()}}
const fc=features=>({type:'FeatureCollection',features});
function setGeo(id,feature){state.map.getSource(id)?.setData(fc(feature?[feature]:[]))}
function resetSelection(){state.parcel=null;state.selection=null;state.results=null;setGeo('predio',null);setGeo('selected',null);setGeo('query-point',null);$('consult-summary').replaceChildren(el('h2','Selecciona una ubicación','consult-title'),el('p','Haz clic en el mapa o carga un GeoJSON.','small'));$('consult-results').hidden=true;$('doc-results').hidden=true;busy(false)}
function metric(label,value){const d=el('div',undefined,'metric');d.append(el('small',label),el('strong',value));return d}
function summary(sel){const box=$('consult-summary');box.replaceChildren(el('h2',sel.title,'consult-title'));box.append(el('p',sel.kind==='point'?'Consulta puntual · WGS84':sel.kind==='unit'?'Geometría de referencia territorial · WGS84':'Polígono local · WGS84','consult-status'));
 const g=el('div',undefined,'metric-grid');
 if(sel.kind!=='point'){g.append(metric('Área aproximada',fmt(sel.area)+' m²'),metric('Perímetro aproximado',fmt(sel.perimeter)+' m'))}
 g.append(metric('Longitud X',fmt(sel.center[0],6)),metric('Latitud Y',fmt(sel.center[1],6)));box.append(g);
 if(sel.kind!=='point')box.append(el('p','Centroide aproximado; perímetro incluye anillos interiores. No es área registral o catastral certificada.','small'));
}
function tableFor(rows,point){const t=el('table'),h=el('tr');h.append(el('th','Clase / zona'));if(!point)h.append(el('th','m²'),el('th','%'));t.append(h);for(const r of rows){const tr=el('tr');tr.append(el('td',r.name));if(!point){tr.append(el('td',fmt(r.area,2),'num'),el('td',fmt(r.pct,2),'num'))}t.append(tr)}return t}
function allSectorIds(){return [...new Set((state.results||[]).filter(r=>r.id==='A42').flatMap(r=>r.rows.map(x=>x.properties.sector_id)).filter(Boolean))]}
function renderDocuments(){
 const box=$('doc-results');box.replaceChildren();const ids=allSectorIds();box.hidden=false;box.append(el('h2','Fichas normativas de referencia'));
 if(!ids.length){box.append(el('p','No se identificó sector A42 con cobertura recuperada. No implica inexistencia de norma.','small'));return}
 for(const id of ids){const s=state.docs.sectores.find(x=>x.sector_id===id);const group=el('details',undefined,'query-card'),head=el('summary',id+' · '+(s?.nombre||''));group.open=ids.length===1;group.append(head);const body=el('div',undefined,'query-content');body.append(el('p','Actividad: '+(s?.actividad||'ND')),el('p','Tratamiento: '+(s?.tratamiento||'ND')));
  for(const f of state.docs.fichas.filter(x=>x.sector_id===id)){const d=el('div',undefined,'ficha');d.append(el('strong',f.ficha_id+' · '+f.nombre),el('p',f.archivo+' · página '+f.pag_norma));const url=safeURL(f.url_ficha_pdf);if(url){const a=el('a','Abrir / descargar ficha PDF');a.href=url;a.target='_blank';a.rel='noopener noreferrer';d.append(a)}else d.append(el('p','Enlace individual no registrado.','small'));for(const r of state.docs.reglas.filter(x=>x.ficha_id===f.ficha_id&&['Edificabilidad','Retiros','Área mínima','Frente mínimo'].includes(x.parametro))){d.append(el('p',r.parametro+': '+r.texto))}
   const groups={};for(const u of state.docs.usos_codigos.filter(x=>x.ficha_id===f.ficha_id)){(groups[u.grupo]??=[]).push(u.codigo)}for(const [k,v] of Object.entries(groups))d.append(el('p',k+': '+v.join(', ')));d.append(el('p','Códigos y reglas documentales: verificar condiciones y actos vigentes.','small'));body.append(d);
  }group.append(body);box.append(group)
 }
}
function renderResults(){const box=$('consult-results');box.replaceChildren();box.hidden=false;box.append(el('h2','Cruces espaciales'));const point=state.selection.kind==='point';for(const r of state.results){const l=layersById.get(r.id),card=el('details',undefined,'query-card');card.open=['B','A42','ZHG'].includes(r.id);const sum=el('summary',l.label),b=el('span',r.rows.length+(point?' coincid.':' clases / zonas'));sum.append(b);card.append(sum);const body=el('div',undefined,'query-content');body.append(el('p',l.source,'small'));
 if(r.rows.length){body.append(tableFor(r.rows,point));if(r.id==='B'){for(const x of r.rows)body.append(el('p',x.name+' · Catastro (archivo 2024): '+fmt(x.properties.cat_n,0)+' construcciones registradas; '+fmt(x.properties.cat_dens)+' por ha. Indicador del barrio completo.','small'))}}else body.append(el('p',r.complete?'Sin intersección identificada en la capa recuperada.':'Consulta incompleta.'));
 if(!point&&r.complete){body.append(el('p','Cobertura de unión: '+fmt(r.coverage)+' % · fuera de cobertura: '+fmt(r.uncovered)+' m²'));if((r.overlap||0)>.01)body.append(el('p','Solapes entre clases: '+fmt(r.overlap)+' m². No sumar porcentajes.','warn'))}
 if(l.independent)body.append(el('p','Cobertura independiente; no sumarla con otras capas.','small'));
 if(r.id==='S25Q'&&r.rows.length)body.append(el('p','Superficie excluida de la reconstrucción S25: no implica ausencia de amenaza.','warn'));
 if(r.errors.length)body.append(el('p','Parcial: '+r.errors.join('; '),'warn'));
 card.append(body);box.append(card)}renderDocuments()}
let seq=0;
async function querySelection(sel){const token=++seq;state.selection=sel;state.results=null;summary(sel);$('consult-results').hidden=false;$('consult-results').replaceChildren(el('p','Calculando cruces en el navegador…','small'));$('doc-results').hidden=true;showRight();busy(true);const ids=spatialIds.map(x=>layersById.get(x));
 try{const results=await workerRequest(sel.kind==='point'?'point':'cross',{layers:ids,coords:sel.center,parcel:sel.feature,area:sel.area},m=>{if(token===seq)say('Consulta '+m.current+'/'+m.total+' · '+m.label)});if(token!==seq)return;state.results=results;renderResults();say(results.some(r=>!r.complete)?'Consulta parcial · revise los avisos':'Consulta lista · '+results.length+' capas analizadas')}
 catch(e){if(token===seq){$('consult-results').replaceChildren(el('p',e.message,'warn'));say('Error de consulta')}}
 finally{if(token===seq)busy(false)}
}
async function selectPolygon(input,crs,title,kind='parcel'){const token=++seq;resetSelection();busy(true);say('Validando y reproyectando geometría…');try{const m=await workerRequest('normalize',{geojson:input,crs,defs:state.manifest.crs});if(token!==seq)return;state.parcel=m;setGeo('predio',m.feature);setGeo('query-point',null);setGeo('selected',null);
 // Turn optional external basemap off on upload and draw for privacy. User may opt in again.
 if(kind==='parcel'){$('osm').checked=false;state.map.setLayoutProperty('osm','visibility','none')}
 state.map.fitBounds(bboxBounds(m.bbox),{padding:65,maxZoom:17.5,duration:350});await querySelection({...m,kind,title});
 }catch(e){if(token===seq){say('No se cargó el polígono: '+e.message);$('consult-results').hidden=false;$('consult-results').replaceChildren(el('p',e.message,'warn'));showRight();busy(false)}}}
function selectPoint(coords){if(!coords.every(Number.isFinite))return;state.parcel=null;setGeo('predio',null);setGeo('selected',null);setGeo('query-point',turf.point(coords));querySelection({kind:'point',title:'Punto consultado',center:coords})}
async function readFile(file){if(!file)return;if(file.size>10*1024*1024){say('Archivo superior a 10 MB.');return}try{const d=JSON.parse(await file.text());await selectPolygon(d,$('crs').value,'Predio cargado (local)')}catch(e){say('Archivo GeoJSON inválido: '+e.message)}finally{$('file').value=''}}
function updateDraw(){const v=state.vertices;const features=v.map(x=>turf.point(x));if(v.length>=2)features.push(turf.lineString(v));state.map.getSource('draw')?.setData(fc(features));$('finish').disabled=v.length<3}
function toggleDraw(on){state.draw=on;state.vertices=[];$('draw-tools').hidden=!on;$('guide').hidden=on;state.map.getCanvas().style.cursor=on?'crosshair':'';updateDraw()}
async function searchUnits(){const val=norm($('search').value).trim(),box=$('search-results');box.hidden=!val;box.replaceChildren();if(!val)return;const [b,s]=await Promise.all([sourceData('B'),sourceData('A42')]);if(norm($('search').value).trim()!==val)return;const arr=[...b.features.map(f=>({f,k:'B'})),...s.features.map(f=>({f,k:'A42'}))].filter(x=>norm([x.f.properties.nombre,x.f.properties.barrio_id,x.f.properties.sector_id].join(' ')).includes(val)).slice(0,15);
 for(const {f,k} of arr){const b=el('button',f.properties.nombre);b.append(el('small',k==='B'?'Barrio · '+f.properties.barrio_id:'Sector '+f.properties.sector_id));b.onclick=()=>{$('search').value=f.properties.nombre;box.hidden=true;const geo={type:'Feature',properties:{},geometry:f.geometry};selectPolygon(geo,'EPSG:4326',f.properties.nombre,'unit')};box.append(b)}if(!arr.length)box.append(el('p','Sin coincidencias','small'))}
function labelUpdate(){for(const m of state.markers)m.remove();state.markers=[];if(!$('labels').checked||state.map.getZoom()<14.3||!state.labels)return;const bounds=state.map.getBounds();for(const l of state.labels){if(bounds.contains([l.lon,l.lat])){const n=el('span',l.nombre,'labelmarker');state.markers.push(new maplibregl.Marker({element:n}).setLngLat([l.lon,l.lat]).addTo(state.map))}}}
function clearHover(){if(state.hovered){try{state.map.setFeatureState({source:state.hovered.source,id:state.hovered.id},{hover:false})}catch{}state.hovered=null}$('hover').hidden=true}
function onHover(e){if(state.draw)return;const m=state.map,ids=[...active].flatMap(id=>[id+'-fill',id+'-line',id+'-point',id+'-3d']).filter(x=>m.getLayer(x)&&m.getLayoutProperty(x,'visibility')!=='none');if(!ids.length)return;const x=m.queryRenderedFeatures(e.point,{layers:ids})[0];if(!x){clearHover();return}if(state.hovered?.source===x.source&&state.hovered.id===x.id)return;clearHover();if(x.id!==undefined){state.hovered={source:x.source,id:x.id};m.setFeatureState(state.hovered,{hover:true})}const p=x.properties||{},l=layersById.get(x.source);$('hover').textContent=(l?.label||'')+' · '+(p.nombre||p.sector_id||p.codigo||'')+(x.source==='ZHG'?' · '+fmt(p.valor_metro,0):'');$('hover').hidden=false}
function downloadBlob(blob,name){const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
function stamp(){return new Date().toISOString().slice(0,10)}
const numDate=()=>new Date().toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Bogota'});
function csvQuote(x){let s=String(x??'');if(/^[=+\-@]/.test(s)&&typeof x!=='number')s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function exportCSV(){if(!state.results)return;const rows=[['capa','clase','area_m2_aprox','pct_predio','cobertura_union_pct','consulta_completa','fuente']];for(const r of state.results){const l=layersById.get(r.id);if(!r.rows.length)rows.push([l.label,'Sin intersección identificada','','',r.coverage??'',r.complete,l.source]);for(const x of r.rows)rows.push([l.label,x.name,x.area??'',x.pct??'',r.coverage??'',r.complete,l.source])}downloadBlob(new Blob(['\ufeff'+rows.map(r=>r.map(csvQuote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'ValorIA_cruces_'+stamp()+'.csv')}
function waitRender(){return new Promise(resolve=>{const m=state.map;let once=false;const end=()=>{if(once)return;once=true;m.off('idle',end);resolve()};if(m.loaded()){m.once('render',end);m.triggerRepaint();}else{m.once('idle',end);m.triggerRepaint()}setTimeout(end,4000)})}
function wrapCanvas(ctx,txt,x,y,maxWidth,lineHeight,maxLines=4){let line='',lines=0;for(const w of String(txt).split(/\s+/)){const test=line?line+' '+w:w;if(ctx.measureText(test).width>maxWidth&&line){ctx.fillText(line,x,y);y+=lineHeight;lines++;if(lines>=maxLines)return y;line=w}else line=test}if(line&&lines<maxLines){ctx.fillText(line,x,y);y+=lineHeight}return y}
async function capture(){
 const m=state.map;if(state.selection?.bbox){m.fitBounds(bboxBounds(state.selection.bbox),{padding:55,maxZoom:17.5,duration:0});}
 await waitRender();await waitRender();const src=m.getCanvas();if(!src.width||!src.height)throw Error('Lienzo no disponible');
 const c=document.createElement('canvas'),legendWidth=310,scale=Math.max(1,Math.min(2,1100/src.width)),w=Math.round(src.width*scale),h=Math.round(src.height*scale);c.width=w+legendWidth;c.height=h+121;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#143b40';ctx.fillRect(0,0,c.width, seventy());ctx.fillStyle='#fff';ctx.font='bold 24px Arial';ctx.fillText('ValorIA / Palmira',20,29);ctx.font='14px Arial';ctx.fillText('Consulta territorial preliminar · '+numDate(),20,53);
 ctx.drawImage(src,0,70,w,h);ctx.fillStyle='#f3f7f5';ctx.fillRect(w,70,legendWidth,h);ctx.fillStyle='#17383d';ctx.font='bold 16px Arial';ctx.fillText('Capas visibles',w+16,98);let y=120;
 if(state.selection){ctx.font='bold 13px Arial';y=wrapCanvas(ctx,state.selection.title,w+16,y,legendWidth-32,17,3);ctx.font='12px Arial';if(state.selection.area)y=wrapCanvas(ctx,'Área aprox.: '+fmt(state.selection.area)+' m²',w+16,y+3,legendWidth-32,16,2)}
 for(const id of active){const l=layersById.get(id);if(y>h+37)break;ctx.font='bold 12px Arial';ctx.fillStyle='#255758';y=wrapCanvas(ctx,l.label,w+16,y+5,legendWidth-32,15,2);const entries=legendEntries(id);ctx.font='11px Arial';for(const [color,label] of entries.slice(0,7)){if(y>h+31)break;ctx.fillStyle=color;ctx.fillRect(w+16,y-9,12,9);ctx.fillStyle='#294947';y=wrapCanvas(ctx,label,w+34,y,legendWidth-48,13,2)}if(entries.length>7){ctx.fillStyle='#5b7371';ctx.fillText('… '+(entries.length-7)+' categorías más (véase visor)',w+16,y);y+=14}}
 ctx.fillStyle='#17383d';ctx.font='bold 12px Arial';ctx.fillText('Cartografía POT histórica reconstruida · ZHG 2022 · Catastro: archivo 2024 · S25 depurado',16,h+91);ctx.font='11px Arial';ctx.fillText('Sin certificación de vigencia ni de amenaza. '+($('osm').checked?'© OpenStreetMap contributors.':'Mapa base de color neutro.'),16,h+108);
 // Add approximate scale bar only for 2D. At pitch >0 a linear scale is not meaningful.
 if(m.getPitch()<2){const px0=m.unproject([50,m.getContainer().clientHeight-60]),px1=m.unproject([150,m.getContainer().clientHeight-60]),dist=turf.distance([px0.lng,px0.lat],[px1.lng,px1.lat],{units:'meters'});if(dist>0){const target=dist>=1000?1000:dist>=500?500:dist>=200?200:dist>=100?100:dist>=50?50:dist>=20?20:10;const len=target/dist*100*(w/m.getContainer().clientWidth);ctx.fillStyle='#fffE';ctx.fillRect(14,h+40,len+35,27);ctx.fillStyle='#244746';ctx.font='11px Arial';ctx.fillText(target>=1000?'1 km':target+' m aprox.',20,h+51);ctx.fillRect(20,h+56,len,3);ctx.fillRect(20,h+53,2,9);ctx.fillRect(20+len-2,h+53,2,9)}}
 return c;
}
function seventy(){return 70}
async function exportJPG(){try{$('jpg').disabled=true;say('Generando imagen…');const c=await capture();const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));if(!b)throw Error('El navegador no produjo la imagen');downloadBlob(b,'ValorIA_mapa_'+stamp()+'.jpg');say('Mapa JPG generado')}catch(e){say('Error al exportar imagen: '+e.message)}finally{$('jpg').disabled=false}}
async function exportPDF(){
 if(!state.selection||!state.results)return;const sel=state.selection,results=state.results;try{$('pdf').disabled=true;say('Preparando reporte PDF…');const c=await capture();const {jsPDF}=window.jspdf,doc=new jsPDF({unit:'mm',format:'a4'});const W=210,H=297;let y=16;
 function header(){doc.setFillColor(20,59,64);doc.rect(0,0,W,16,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(13);doc.text('ValorIA / Palmira',11,10.5);doc.setFontSize(9);doc.setFont('helvetica','normal');doc.text('Consulta territorial preliminar',199,10.5,{align:'right'});doc.setTextColor(25,54,57)}
 function room(mm){if(y+mm>282){doc.addPage();header();y=23}}
 function line(text,sz=10,bold=false){doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(sz);const ls=doc.splitTextToSize(String(text),188);for(const s of ls){room(sz*.43+2);doc.text(s,11,y);y+=sz*.43+1}y+=1}
 function link(text,url){room(8);doc.setTextColor(0,104,111);doc.setFontSize(9);doc.textWithLink(text,11,y,{url});doc.setTextColor(25,54,57);y+=6}
 header();y=24;line(sel.title,16,true);line('Fecha: '+numDate()+' · versión R09-Enlaces',9);
 line('Coordenadas WGS84 (longitud, latitud): '+fmt(sel.center[0],6)+', '+fmt(sel.center[1],6),10);
 if(sel.kind!=='point')line('Área aproximada: '+fmt(sel.area)+' m² | Perímetro aproximado: '+fmt(sel.perimeter)+' m',10,true);
 line('Documento informativo. No certifica norma vigente, mayor y mejor uso, amenaza, edificabilidad, valor comercial ni derechos de construcción.',9);
 const targetW=188,targetH=Math.min(120,targetW*c.height/c.width),actualW=targetH*c.width/c.height;room(targetH+8);doc.addImage(c.toDataURL('image/jpeg',.93),'JPEG',(W-actualW)/2,y,actualW,targetH);y+=targetH+7;
 line('Cruces espaciales',13,true);
 line(sel.kind==='point'?'Coincidencias en el punto, sin cálculo de superficie.':'Áreas geodésicas aproximadas (Turf.js), respecto del polígono consultado. La unión evita sumar áreas solapadas; la exactitud depende de la cartografía de origen.',9);
 for(const r of results){const l=layersById.get(r.id);room(25);line(l.label,11,true);line(l.source,8);if(!r.rows.length){line(r.complete?'Sin intersección identificada en la capa recuperada.':'Consulta incompleta.',9)}else{const isPoint=sel.kind==='point';doc.autoTable({head:[isPoint?['Clase / zona']:['Clase / zona','m² aprox.','% polígono']],body:r.rows.map(x=>isPoint?[x.name]:[x.name,fmt(x.area),fmt(x.pct)]),startY:y,margin:{left:11,right:11,top:21,bottom:14},theme:'grid',styles:{font:'helvetica',fontSize:8,cellPadding:2},headStyles:{fillColor:[23,78,78],textColor:255},columnStyles:isPoint?{}:{0:{cellWidth:110},1:{halign:'right'},2:{halign:'right'}},didDrawPage:()=>header()});y=doc.lastAutoTable.finalY+5}
 if(sel.kind!=='point'&&r.complete){line('Cobertura de unión: '+fmt(r.coverage)+' % | Fuera de cobertura: '+fmt(r.uncovered)+' m²'+((r.overlap||0)>.01?' | Solapes: '+fmt(r.overlap)+' m² (no sumar)':''),8)}
 if(r.id==='B')for(const x of r.rows)line(x.name+' | Catastro (archivo 2024): '+fmt(x.properties.cat_n,0)+' construcciones; '+fmt(x.properties.cat_dens)+' por ha del barrio.',8);if(l.independent)line('Cobertura independiente; no sumar con otras capas.',8);if(r.errors.length)line('Resultado parcial: '+r.errors.join('; '),8,true);
 }
 room(20);line('Fichas normativas de referencia',13,true);const ids=[...new Set(results.filter(r=>r.id==='A42').flatMap(r=>r.rows.map(x=>x.properties.sector_id)).filter(Boolean))];
 if(!ids.length)line('No se identificó sector A42; no equivale a ausencia de norma.',9);
 for(const id of ids){const s=state.docs.sectores.find(x=>x.sector_id===id);line(id+' · '+(s?.nombre||''),11,true);line('Actividad: '+(s?.actividad||'ND')+' | Tratamiento: '+(s?.tratamiento||'ND'),9);
 for(const f of state.docs.fichas.filter(x=>x.sector_id===id)){line(f.ficha_id+' · '+f.archivo+' · p. '+f.pag_norma,10,true);const url=safeURL(f.url_ficha_pdf);if(url)link('Abrir / descargar ficha PDF en Drive',url);else line('URL de PDF individual: pendiente de registro.',9);for(const r of state.docs.reglas.filter(x=>x.ficha_id===f.ficha_id&&['Edificabilidad','Retiros','Área mínima','Frente mínimo'].includes(x.parametro)))line(r.parametro+': '+r.texto,9)}
 }
 room(22);line('Limitaciones y fuentes',12,true);for(const note of state.manifest.notas)line('• '+note,9);line('El mercado inmobiliario está en recolección; no hay ofertas ni estimaciones AVM publicadas. Fuentes: fichas documentales históricas y capas reconstruidas. Validar en fuente oficial antes de uso profesional.',9);
 if($('osm').checked)link('Atribución OpenStreetMap contributors','https://www.openstreetmap.org/copyright');
 const total=doc.getNumberOfPages();for(let i=1;i<=total;i++){doc.setPage(i);doc.setDrawColor(215,229,224);doc.line(11,285,199,285);doc.setFontSize(8);doc.setTextColor(98,117,115);doc.text('ValorIA · Consulta preliminar | '+stamp(),11,290);doc.text(i+' / '+total,199,290,{align:'right'})}
 doc.save('ValorIA_reporte_'+stamp()+'.pdf');say('Reporte PDF generado');
 }catch(e){say('Error al generar PDF: '+e.message);console.error(e)}finally{$('pdf').disabled=!state.results||state.busy}
}
function buildAbout(){const box=$('about-content');box.replaceChildren(el('p','ValorIA R09 · motor de consulta territorial preliminar. Funciona del lado del cliente. Los archivos de predio se procesan localmente y no se suben al repositorio.'));for(const x of state.manifest.notas){box.append(el('p',x))}
 box.append(el('h3','Fuentes y cobertura'),el('p','131 barrios, 25 sectores A42, 472 ZHG 2022 (6 geometrías reparadas). La revisión S25 conservó 14,8989 ha y retiró 426 componentes; la superficie excluida se mantiene como control.'));
 box.append(el('h3','Mercado y AVM'),el('p','No se publican puntos de oferta ni precios de mercado hasta disponer de investigación verificable. Los valores unitarios históricos son solo referencias descriptivas.'));
 box.append(el('h3','3D'),el('p','Se extruyen sectores con número de pisos explícito de las fichas según el uso elegido, multiplicado por metros por piso que el usuario selecciona. No se incluyen terrazas, requisitos de lote ni restricciones; no es edificabilidad autorizada. No se calculan avalúos.'));
 box.append(el('h3','Enlaces de fichas'),el('p','25 archivos PDF comprobados en Google Drive el 27/12/2026, asociados a 31 fichas y subfichas. La apertura no certifica vigencia normativa. El acceso puede cambiar.'));
 const catalog=el('details',undefined,'query-card');catalog.append(el('summary','Directorio de fichas PDF (25)'));const list=el('div',undefined,'query-content');
 for(const d of state.docs.documentos||[]){const url=safeURL(d.url_ficha_pdf);if(url){const row=el('p'),a=el('a',d.sector_id+' · '+d.archivo);a.href=url;a.target='_blank';a.rel='noopener noreferrer';row.append(a);list.append(row)}}catalog.append(list);box.append(catalog);
 box.append(el('h3','Privacidad'),el('p','No se publican códigos prediales o GDB catastral. El mapa base externo es opcional; las teselas externas pueden revelar la zona visualizada, no se envía el archivo.'));
}
function bindUI(){document.querySelectorAll('.mode').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));$('reset-layers').onclick=()=>setMode(state.mode);$('economic-theme').onchange=()=>setMode('econ');$('usage').onchange=update3D;$('floorheight').oninput=update3D;$('osm').onchange=()=>state.map.setLayoutProperty('osm','visibility',$('osm').checked?'visible':'none');$('labels').onchange=labelUpdate;$('search').oninput=()=>searchUnits().catch(e=>say(e.message));$('file').onchange=e=>readFile(e.target.files[0]);const drop=$('drop');drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')};drop.ondragleave=()=>drop.classList.remove('drag');drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');readFile(e.dataTransfer.files[0])};$('draw').onclick=()=>{toggleDraw(true);if(innerWidth<=800){viewport.classList.add('left-hidden','right-hidden');state.map.resize()}};$('undo').onclick=()=>{state.vertices.pop();updateDraw()};$('cancel').onclick=()=>toggleDraw(false);$('finish').onclick=()=>{if(state.vertices.length<3)return;const v=[...state.vertices,state.vertices[0]];toggleDraw(false);selectPolygon({type:'Polygon',coordinates:[v]},'EPSG:4326','Predio dibujado (orientativo)')};$('clear').onclick=()=>{seq++;toggleDraw(false);resetSelection();say('Consulta limpia')};$('reset-view').onclick=()=>state.map.fitBounds(state.home,{padding:35,pitch:0,bearing:0});$('legend-toggle').onclick=()=>{state.showLegend=!state.showLegend;$('legend').hidden=!state.showLegend;$('legend-toggle').textContent=state.showLegend?'−':'+'};$('about').onclick=()=>{$('about-dialog').showModal()};$('hide-left').onclick=()=>{viewport.classList.add('left-hidden');state.map.resize()};$('hide-right').onclick=()=>{viewport.classList.add('right-hidden');state.map.resize()};$('show-left').onclick=()=>{viewport.classList.remove('left-hidden');if(innerWidth<=800)viewport.classList.add('right-hidden');state.map.resize()};$('show-right').onclick=showRight;$('jpg').onclick=exportJPG;$('pdf').onclick=exportPDF;$('csv').onclick=exportCSV}
async function init(){
 try{if(!window.maplibregl||!window.turf||!window.proj4)throw Error('No se cargaron las bibliotecas locales.');
 [state.manifest,state.docs,state.labels]=await Promise.all([data('manifest.json'),data('fichas_normativas.json'),data('barrios_etiquetas.json')]);
 for(const l of state.manifest.layers){layersById.set(l.id,l);opacity.set(l.id,l.group==='condicionantes'?.83:l.id==='A42'?.70:l.id==='B'?.9:.70)}
 layersById.set('BVAL',{id:'BVAL',file:'barrios.geojson',label:'Valor unitario histórico por barrio',source:'ZHG 2022 · Promedio ponderado por cobertura; no extrapolar a todo el barrio',group:'economia',geom:'polygon',independent:false});opacity.set('BVAL',.75);
 const bg=await sourceData('B');state.home=bboxBounds(turf.bbox(bg));buildLayerPanel();buildAbout();bindWorker();
 if(innerWidth<=800)viewport.classList.add('left-hidden','right-hidden');
 state.map=new maplibregl.Map({container:'map',style:{version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}},layers:[{id:'background',type:'background',paint:{'background-color':'#eaf1e9'}},{id:'osm',type:'raster',source:'osm',layout:{visibility:'none'}}]},bounds:state.home,fitBoundsOptions:{padding:35},maxZoom:19,minZoom:5,preserveDrawingBuffer:true,attributionControl:true});
 const m=state.map;m.addControl(new maplibregl.NavigationControl(),'top-right');m.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-left');m.on('error',e=>{console.warn(e.error?.message||e);if(!state.ready)say('Revisa la carga de cartografía o WebGL.')});
 m.on('load',async()=>{
  try{m.addImage('risk-hatch',hatch('#ab482d'));m.addImage('green-hatch',hatch('#2e7a57'));
   for(const id of ['predio','selected','query-point','draw'])m.addSource(id,{type:'geojson',data:fc([])});
   m.addLayer({id:'selected-fill',type:'fill',source:'selected',paint:{'fill-color':'#ec6b9c','fill-opacity':.11}});m.addLayer({id:'selected-line',type:'line',source:'selected',paint:{'line-color':'#b3095f','line-width':3}});
   m.addLayer({id:'predio-fill',type:'fill',source:'predio',paint:{'fill-color':'#ed43a1','fill-opacity':.19}});m.addLayer({id:'predio-line',type:'line',source:'predio',paint:{'line-color':'#ed087e','line-width':3.2}});
   m.addLayer({id:'draw-line',type:'line',source:'draw',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#a80e63','line-width':3,'line-dasharray':[2,2]}});
   m.addLayer({id:'draw-points',type:'circle',source:'draw',filter:['==',['geometry-type'],'Point'],paint:{'circle-color':'#ed087e','circle-radius':5,'circle-stroke-color':'#fff','circle-stroke-width':2}});
   m.addLayer({id:'point-marker',type:'circle',source:'query-point',paint:{'circle-color':'#e91680','circle-radius':7,'circle-stroke-color':'#fff','circle-stroke-width':2}});
   bindUI();await setMode('norm');state.ready=true;$('jpg').disabled=false;m.on('click',e=>{if(state.draw){state.vertices.push([e.lngLat.lng,e.lngLat.lat]);updateDraw()}else selectPoint([e.lngLat.lng,e.lngLat.lat])});m.on('mousemove',onHover);m.on('mouseout',clearHover);m.on('moveend',labelUpdate);labelUpdate();say('131 barrios · 25 sectores · consulta lista');document.body.dataset.ready='true';
  }catch(e){say('Error de inicialización: '+e.message);console.error(e)}
 });
 }catch(e){say('No fue posible iniciar el visor: '+e.message+'; abra el sitio mediante HTTP.');console.error(e)}
}
init();
