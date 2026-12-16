const map=L.map('map').setView([41.65,-0.89],7);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap'}).addTo(map);
let line=null,marks=[],current='p';
const routes=[
 ['Zaragoza','Barcelona','Zaragoza → Barcelona · AP-2 gratis','AP-2 · autopista a Barcelona'],
 ['Zaragoza','Logroño','Zaragoza → Logroño · AP-68 gratis','AP-68 · autopista a Logroño'],
 ['Zaragoza','Bilbao','Zaragoza → Bilbao','AP-68 · peaje en Álava y Bizkaia'],
 ['Zaragoza','Madrid','Zaragoza → Madrid','A-2 · autovía a Madrid'],
 ['Zaragoza','Huesca','Zaragoza → Huesca','A-23 · autovía a Huesca']
];
function buildChips(p){
 document.getElementById(p+'Chips').innerHTML=routes.map((r,i)=>
  '<button class="chip" data-chip="'+i+'">'+esc(r[2])+'</button>').join('');
}
buildChips('p');buildChips('r');
function chip(p,i,btn){
 const r=routes[i];
 document.getElementById(p+'From').value=r[0];
 document.getElementById(p+'To').value=r[1];
 btn.parentNode.querySelectorAll('.chip').forEach(c=>c.classList.remove('on'));
 btn.classList.add('on');
 document.getElementById('sumTitle').textContent=r[0]+' → '+r[1];
 document.getElementById('sumSub').innerHTML=r[3]+(r[2].includes('gratis')?' · <span class="free">peaje gratis</span>':'');
 calc(p);
}
function swap(p){
 const a=document.getElementById(p+'From'),b=document.getElementById(p+'To');
 [a.value,b.value]=[b.value,a.value];
}
function show(s){
 current=s==='personal'?'p':'r';
 document.getElementById('personal').classList.toggle('hide',s!=='personal');
 document.getElementById('pro').classList.toggle('hide',s!=='pro');
 document.getElementById('tabPersonal').classList.toggle('on',s==='personal');
 document.getElementById('tabPro').classList.toggle('on',s==='pro');
 setTimeout(()=>map.invalidateSize(),50);
}
const prices={gasolina:1.65,diesel:1.55,glp:0.95,enchufable:0.35};
function fuelDefaults(p){
 const f=document.getElementById(p+'Fuel').value;
 document.getElementById(p+'Price').value=prices[f];
 if(p==='p')document.getElementById('pCons').value=f==='enchufable'?16:f==='glp'?8:6.5;
}
function vehicleDefaults(){
 const v=document.getElementById('rVehicle').value;
 document.getElementById('rCons').value={furgoneta:9,camion:28,rigido:22,carrozado:18}[v];
 document.getElementById('rWear').value={furgoneta:0.12,camion:0.30,rigido:0.25,carrozado:0.20}[v];
}
async function geo(q){
 q=String(q).slice(0,80);
 const r=await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=es&q='+encodeURIComponent(q));
 const d=await r.json(); if(!d.length)throw new Error('No encuentro: '+q);
 const lat=parseFloat(d[0].lat),lon=parseFloat(d[0].lon);
 if(!(lat>35&&lat<45&&lon>-10&&lon<5))throw new Error('Lugar fuera de España: '+q);
 return [lat,lon];
}
const liveFuel={gasolina:'gasolina95',diesel:'diesel',glp:'glp'};
const lastCalc={};
function esc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function chargers(lat,lon){
 const q='[out:json];node["amenity"="charging_station"](around:8000,'+lat+','+lon+');out 12;';
 try{
  const r=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:q});
  const d=await r.json();
  d.elements.filter(e=>Number.isFinite(e.lat)&&Number.isFinite(e.lon)).forEach(e=>{
   const name=(e.tags&&e.tags.name)||'Cargador';
   marks.push(L.marker([e.lat,e.lon]).addTo(map).bindPopup(esc(name)));
  });
  return d.elements.length;
 }catch(e){return 0}
}
// Precios oficiales del Ministerio, actualizados cada 30 min, servidos por la API pública de davito.es
async function liveStations(coords,fuel){
 const code=liveFuel[fuel]; if(!code)return null;
 const points=[0,0.25,0.5,0.75,1].map(t=>coords[Math.min(coords.length-1,Math.floor(t*(coords.length-1)))]);
 const found=new Map();
 await Promise.all(points.map(async c=>{
  const url='https://davito.es/api/gasolineras/v1/estaciones/cerca?lat='+c[1]+'&lon='+c[0]+'&radio_km=15&combustible='+code+'&orden=precio&limite=6';
  const r=await fetch(url); if(!r.ok)throw new Error('precios');
  const d=await r.json();
  (d.estaciones||[]).forEach(e=>{
   const precio=Number(e.precio),lat=Number(e.lat),lon=Number(e.lon),dist=Number(e.distancia_km);
   if(!(precio>0&&precio<10)||!(lat>35&&lat<45)||!(lon>-10&&lon<5)||!(dist>=0&&dist<100))return;
   if(!found.has(e.id))found.set(e.id,{precio:precio,lat:lat,lon:lon,distancia_km:dist,rotulo:String(e.rotulo||'').slice(0,60),municipio:String(e.municipio||'').slice(0,60),direccion:String(e.direccion||'').slice(0,120)});
  });
 }));
 return [...found.values()].sort((a,b)=>a.precio-b.precio).slice(0,8);
}
function renderStations(p,list){
 const box=document.getElementById(p+'Stations');
 if(!list||!list.length){
  box.innerHTML='<span class="small">Sin precios en directo ahora mismo. El precio de arriba sigue siendo editable a mano.</span>';
  return;
 }
 box.innerHTML='<b>⛽ Gasolineras en directo cerca de la ruta</b><p class="small">Precio oficial del Ministerio, actualizado cada 30 minutos. Toca una para usar su precio.</p>'
  +list.map((e,i)=>'<button class="station'+(i===0?' on':'')+'" data-price="'+e.precio+'">'
   +'<b>'+e.precio.toFixed(3)+' €/l</b> · '+esc(e.rotulo)+' — '+esc(e.municipio)
   +'<br><span class="small">'+esc(e.direccion)+' · a '+e.distancia_km.toFixed(1)+' km de un punto de la ruta</span></button>').join('');
 list.forEach(e=>marks.push(L.marker([e.lat,e.lon]).addTo(map)
  .bindPopup('<b>'+e.precio.toFixed(3)+' €/l</b><br>'+esc(e.rotulo)+' — '+esc(e.municipio))));
}
function pickStation(p,btn){
 document.getElementById(p+'Price').value=btn.dataset.price;
 btn.parentNode.querySelectorAll('.station').forEach(b=>b.classList.remove('on'));
 btn.classList.add('on');
 render(p);
}
function render(p){
 const st=lastCalc[p]; if(!st)return;
 const cons=Math.min(60,Math.max(0,parseFloat(document.getElementById(p+'Cons').value)||0));
 const price=Math.min(10,Math.max(0,parseFloat(document.getElementById(p+'Price').value)||0));
 const toll=Math.min(500,Math.max(0,parseFloat(document.getElementById(p+'Toll').value)||0));
 const fuelCost=st.km/100*cons*price;
 const h=Math.floor(st.min/60), m=st.min%60;
 document.getElementById('sumTitle').textContent=document.getElementById(p+'From').value+' → '+document.getElementById(p+'To').value;
 document.getElementById('sumSub').innerHTML=st.km.toFixed(0)+' km · '+h+' h '+m+' min'+(toll===0?' · <span class="free">peaje gratis</span>':' · peajes '+toll.toFixed(2)+' €');
 document.getElementById(p+'Badges').innerHTML=
  (toll===0?'<span class="badge green">Peaje 0 € · gratis</span>':'<span class="badge">Peajes '+toll.toFixed(2)+' €</span>')
  +'<span class="badge">'+st.km.toFixed(0)+' km · '+h+' h '+m+' min aprox.</span>';
 let html='<div class="big">'+st.km.toFixed(0)+' km · '+h+' h '+m+' min</div>'
  +'<p class="small">Combustible/carga: <b>'+fuelCost.toFixed(2)+' €</b> a '+price.toFixed(3)+' € · Peajes: <b>'+toll.toFixed(2)+' €</b></p>';
 if(p==='p'){
  html+='<div class="big ok">Coste del viaje: '+(fuelCost+toll).toFixed(2)+' €</div>';
 }else{
  const pay=parseFloat(document.getElementById('rPay').value)||0;
  const wear=st.km*(parseFloat(document.getElementById('rWear').value)||0);
  const profit=pay-fuelCost-toll-wear;
  const margin=pay>0?(profit/pay*100):0;
  html+='<p class="small">Te pagan: <b>'+pay.toFixed(2)+' €</b> · Desgaste: <b>'+wear.toFixed(2)+' €</b></p>'
   +'<div class="big '+(profit>=0?'ok':'bad')+'">Beneficio: '+profit.toFixed(2)+' € ('+margin.toFixed(0)+' %)</div>'
   +'<p class="small">'+(profit>=0?'✅ La ruta deja dinero.':'⚠️ Ojo: esta ruta pierde dinero.')+'</p>';
 }
 document.getElementById(p+'Result').innerHTML=html;
}
async function calc(p){
 const out=document.getElementById(p+'Result');
 out.innerHTML='Calculando ruta y precios en directo…';
 try{
  const a=await geo(document.getElementById(p+'From').value);
  const b=await geo(document.getElementById(p+'To').value);
  const r=await fetch('https://router.project-osrm.org/route/v1/driving/'+a[1]+','+a[0]+';'+b[1]+','+b[0]+'?overview=full&geometries=geojson');
  const d=await r.json(); if(!d.routes||!d.routes.length)throw new Error('Sin ruta');
  const route=d.routes[0];
  lastCalc[p]={km:route.distance/1000,min:Math.round(route.duration/60)};
  if(line)map.removeLayer(line); marks.forEach(m=>map.removeLayer(m)); marks=[];
  line=L.geoJSON(route.geometry,{style:{color:'#2563eb',weight:6}}).addTo(map);
  map.fitBounds(line.getBounds(),{padding:[40,40]});
  marks.push(L.marker(a).addTo(map),L.marker(b).addTo(map));
  const fuel=document.getElementById(p+'Fuel').value;
  if(fuel==='enchufable'){
   const mid=route.geometry.coordinates[Math.floor(route.geometry.coordinates.length/2)];
   const n=await chargers(mid[1],mid[0]);
   document.getElementById(p+'Stations').innerHTML='<span class="small">🔌 Cargadores marcados en el mapa: <b>'+n+'</b>. El precio de la carga se pone a mano arriba, porque cada cargador cobra distinto.</span>';
  }else{
   let list=null;
   try{list=await liveStations(route.geometry.coordinates,fuel)}catch(e){list=null}
   renderStations(p,list);
   if(list&&list.length)document.getElementById(p+'Price').value=list[0].precio;
  }
  render(p);
 }catch(e){out.innerHTML='<span class="bad">No se pudo calcular: '+esc(e.message)+'</span>'}
}

document.querySelectorAll('[data-show]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.show)));
document.querySelectorAll('[data-swap]').forEach(b=>b.addEventListener('click',()=>swap(b.dataset.swap)));
document.querySelectorAll('[data-calc]').forEach(b=>b.addEventListener('click',()=>calc(b.dataset.calc)));
document.querySelectorAll('[data-fuel]').forEach(sel=>sel.addEventListener('change',()=>fuelDefaults(sel.dataset.fuel)));
document.getElementById('rVehicle').addEventListener('change',vehicleDefaults);
['p','r'].forEach(p=>{
 document.getElementById(p+'Chips').addEventListener('click',ev=>{
  const btn=ev.target.closest('[data-chip]'); if(btn)chip(p,Number(btn.dataset.chip),btn);
 });
 document.getElementById(p+'Stations').addEventListener('click',ev=>{
  const btn=ev.target.closest('[data-price]'); if(btn)pickStation(p,btn);
 });
});
calc('p');
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');