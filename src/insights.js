// Stats and Map views. Both render plain HTML/SVG from familyStats() and the structured facts in family.json.
import { familyStats, storyNotes, safeExternalUrl } from './model.js';
import { MAP_BOUNDS, MAP_PATH } from './worldmap.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const person=(id,name)=>`<button class="text-button" data-fan="${esc(id)}">${esc(name)}</button>`;
const evidenceLabel={supported:'Family supported',record:'Record supported',provisional:'Compiled / provisional',tentative:'Uncertain lead'};

function bars(rows,{value,max,label,note,cls=()=>''}){
  return `<div class="stat-bars">${rows.map(r=>`<div class="stat-bar"><span class="stat-name">${label(r)}</span><span class="stat-track"><i class="${cls(r)}" style="width:${Math.max(2,value(r)/max*100).toFixed(1)}%"></i></span><span class="stat-value">${note(r)}</span></div>`).join('')}</div>`;
}

export function statsHtml(data,index){
  const s=familyStats(data),name=id=>index.people.get(id).name,total=data.people.length;
  const ageBars=rows=>bars(rows,{value:r=>r.average,max:100,label:r=>esc(r.name),note:r=>`<b>${r.average}</b> yrs · ${r.count} ${r.count===1?'life':'lives'}`});
  const countBars=(rows,cls)=>bars(rows,{value:r=>r.people.length,max:Math.max(...rows.map(r=>r.people.length),1),label:r=>esc(evidenceLabel[r.name]||r.name),note:r=>`<b>${r.people.length}</b>`,cls:cls||(()=>'')});
  const withPlace=data.people.filter(p=>p.facts?.places?.length).length,withJob=new Set(s.jobs.map(j=>j.id)).size;
  return `<div class="alt-head"><h2>The family in numbers</h2><p>Counted only from what is recorded: exact birth and death years, and facts taken from each person’s sources. Estimated dates are left out of the averages.</p></div>
  <div class="stat-tiles"><div><strong>${total}</strong><span>people &amp; leads</span></div><div><strong>${s.averageAge??'–'}</strong><span>average age at death (${s.lifespanCount} exact lives)</span></div><div><strong>${s.countries.length}</strong><span>countries lived in</span></div><div><strong>${s.places.length}</strong><span>mapped places</span></div><div><strong>${Object.keys(data.sources).length}</strong><span>source references</span></div></div>
  <div class="stat-grid">
  <section class="stat-card"><h3>Average lifespan by family line</h3>${ageBars(s.byBranch)}</section>
  <section class="stat-card"><h3>Average lifespan by surname</h3><p class="stat-note">Surname as shown on each card (married name for many women); two or more exact lives.</p>${ageBars(s.bySurname)}</section>
  <section class="stat-card"><h3>Average lifespan by century of birth</h3>${ageBars(s.byCentury)}</section>
  <section class="stat-card"><h3>Longest lives</h3><ol class="stat-list">${s.longest.map(l=>`<li>${person(l.id,l.name)}<span>${l.age} years · born ${l.born}</span></li>`).join('')}</ol></section>
  <section class="stat-card"><h3>Work and callings</h3><p class="stat-note">${withJob} of ${total} people have an occupation stated in a source.</p>${countBars(s.occupations)}<ul class="stat-list">${s.jobs.map(j=>`<li>${person(j.id,j.name)}<span>${esc(j.label)}</span></li>`).join('')}</ul></section>
  <section class="stat-card"><h3>Countries</h3><p class="stat-note">People born, living, dying or buried there; ${withPlace} of ${total} people have a recorded place.</p>${countBars(s.countries)}</section>
  <section class="stat-card"><h3>Cause of death</h3><p class="stat-note">Shown only where a source states it. ${s.causes.reduce((n,c)=>n+c.people.length,0)} of ${total} people have one; death certificates have not been read for the rest.</p>${s.causes.length?`<ul class="stat-list">${s.causes.flatMap(c=>c.people.map(id=>`<li>${person(id,name(id))}<span>${esc(c.name)}</span></li>`)).join('')}</ul>`:''}</section>
  <section class="stat-card"><h3>How well each person is evidenced</h3>${countBars(s.evidence,r=>r.name)}</section>
  <section class="stat-card wide"><h3>In newspapers, books and directories</h3><p class="stat-note">${s.mentions.length} people are named in a newspaper, yearbook, local history, directory, journal or court record.</p><ul class="stat-list mentions">${s.mentions.map(m=>`<li>${person(m.id,m.name)}<span>${m.items.map(i=>{const url=safeExternalUrl(i.url);return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>`:esc(i.title);}).join(' · ')}</span></li>`).join('')}</ul></section>
  </div>`;
}

const regions={all:['Everywhere',-128,36,72,12],america:['North America',-128,-62,56,14],california:['California',-125,-113,39.5,31.5],newengland:['New England',-75,-69,44,40.3],midwest:['Midwest',-105,-78,50,37],europe:['Europe',-12,20,66,48]};
const kindRank={born:0,lived:1,died:2,buried:3};
// Birth first, then residences in recorded order, then death and burial.
const lifeOrder=places=>places.map((p,i)=>[p,i]).sort((a,b)=>kindRank[a[0].kind]-kindRank[b[0].kind]||a[1]-b[1]).map(([p])=>p);
const kindLabel={born:'born',lived:'lived',died:'died',buried:'buried'};
export const mapRegions=Object.entries(regions).map(([id,[label]])=>[id,label]);

const K=.7,RATIO=.62,SPAN_MIN=1.5,SPAN_MAX=175;
// A map view is a centre and a width in degrees of longitude; the height follows from the fixed frame.
export function mapBox(view='all'){
  if(view&&typeof view==='object'){const span=Math.min(SPAN_MAX,Math.max(SPAN_MIN,Number(view.span)||SPAN_MAX));return {lon:Math.min(MAP_BOUNDS.east,Math.max(MAP_BOUNDS.west,Number(view.lon)||0)),lat:Math.min(MAP_BOUNDS.north,Math.max(MAP_BOUNDS.south,Number(view.lat)||0)),span}}
  const [,west,east,north,south]=regions[view]||regions.all;
  return {lon:(west+east)/2,lat:(north+south)/2,span:Math.max(east-west,(north-south)/RATIO/K)};
}
export const mapBoxRegion=box=>Object.keys(regions).find(id=>{const r=mapBox(id);return Math.abs(r.lon-box.lon)<.01&&Math.abs(r.lat-box.lat)<.01&&Math.abs(r.span-box.span)<.01})||null;
export const parseMapBox=text=>{const [lon,lat,span]=String(text||'').split(',').map(Number);return [lon,lat,span].every(Number.isFinite)&&span>0?mapBox({lon,lat,span}):null};
export const formatMapBox=box=>[box.lon,box.lat,box.span].map(v=>Number(v.toFixed(2))).join(',');
// Zoom by a factor while keeping the point at fractions (fx, fy) of the frame fixed on screen.
export function zoomMapBox(box,factor,fx=.5,fy=.5){
  const span=Math.min(SPAN_MAX,Math.max(SPAN_MIN,box.span*factor)),h=box.span*K*RATIO,h2=span*K*RATIO;
  return mapBox({lon:box.lon+(fx-.5)*(box.span-span),lat:box.lat-(fy-.5)*(h-h2),span});
}
export const panMapBox=(box,dfx,dfy)=>mapBox({lon:box.lon-dfx*box.span,lat:box.lat+dfy*box.span*K*RATIO,span:box.span});
// Places closer than a dot's width at the current zoom are drawn as one cluster.
export function clusterPlaces(spots,radius,keep=null){
  const out=[];
  for(const s of spots){const c=s.name===keep?null:out.find(c=>!c.keep&&Math.hypot(c.px-s.px,c.py-s.py)<radius);if(c){c.spots.push(s);for(const id of s.ids)c.ids.add(id)}else out.push({px:s.px,py:s.py,spots:[s],ids:new Set(s.ids),keep:s.name===keep})}
  return out;
}

export function mapHtml(data,index,view='all',selectedPlace=null,selectedPerson=null){
  const box=mapBox(view),region=mapBoxRegion(box),x=lon=>(lon-MAP_BOUNDS.west)*K,y=lat=>MAP_BOUNDS.north-lat;
  const w=box.span*K,h=w*RATIO,vb=[x(box.lon)-w/2,y(box.lat)-h/2,w,h],unit=vb[2]/900;
  const at=new Map();
  for(const p of data.people)for(const pl of p.facts?.places||[]){const e=at.get(pl.name)||[];e.push({id:p.id,kind:pl.kind});at.set(pl.name,e)}
  for(const p of data.people)for(const e of p.events||[])if(e.place&&!(at.get(e.place)||[]).some(x=>x.id===p.id)){const list=at.get(e.place)||[];list.push({id:p.id,kind:'event'});at.set(e.place,list)}
  const spots=[...at].map(([name,people])=>({name,people,...data.places[name],ids:new Set(people.map(p=>p.id))})).map(s=>({...s,px:x(s.lon),py:y(s.lat)})).sort((a,b)=>b.ids.size-a.ids.size);
  const inView=s=>s.px>=vb[0]&&s.px<=vb[0]+vb[2]&&s.py>=vb[1]&&s.py<=vb[1]+vb[3];
  const clusters=clusterPlaces(spots.filter(inView),26*unit,selectedPlace);
  // Label the busiest dots first and skip any label that would collide with one already placed.
  const taken=[];
  const dots=clusters.map(c=>{const many=c.spots.length>1,s=c.spots[0],r=(5+Math.sqrt(c.ids.size)*3.2)*unit,on=s.name===selectedPlace,mine=selectedPerson&&c.ids.has(selectedPerson);
    const free=!taken.some(([tx,ty])=>Math.abs(tx-c.px)<70*unit&&Math.abs(ty-c.py)<22*unit);if(free||on)taken.push([c.px,c.py]);
    const label=free||on?`<text x="${c.px.toFixed(2)}" y="${(c.py-r-4*unit).toFixed(2)}" font-size="${(11*unit).toFixed(3)}">${esc(many?`${s.name.split(',')[0]} +${c.spots.length-1}`:s.name.split(',')[0])}</text>`:'';
    if(!many)return `<g class="map-dot${on?' selected':''}${mine?' mine':''}" data-place="${esc(s.name)}" tabindex="0" role="button" aria-label="${esc(s.name)}, ${s.ids.size} people"><title>${esc(s.name)} · ${s.ids.size} ${s.ids.size===1?'person':'people'}</title><circle cx="${c.px.toFixed(2)}" cy="${c.py.toFixed(2)}" r="${r.toFixed(3)}"/>${label}</g>`;
    const lons=c.spots.map(p=>p.lon),lats=c.spots.map(p=>p.lat),dl=Math.max(...lons)-Math.min(...lons),dt=Math.max(...lats)-Math.min(...lats);
    const fitted=mapBox({lon:(Math.max(...lons)+Math.min(...lons))/2,lat:(Math.max(...lats)+Math.min(...lats))/2,span:Math.min(box.span*.6,Math.max(dl,dt/RATIO/K)*1.8)});
    return `<g class="map-dot cluster${mine?' mine':''}" data-zoom="${formatMapBox(fitted)}" tabindex="0" role="button" aria-label="${c.spots.length} places, ${c.ids.size} people. Zoom in"><title>${esc(c.spots.map(p=>p.name).join(' · '))}</title><circle cx="${c.px.toFixed(2)}" cy="${c.py.toFixed(2)}" r="${r.toFixed(3)}"/><text class="cluster-count" x="${c.px.toFixed(2)}" y="${(c.py+3.6*unit).toFixed(2)}" font-size="${(10*unit).toFixed(3)}">${c.spots.length}</text>${label}</g>`}).join('');
  let trail='';
  if(selectedPerson){const pts=lifeOrder(index.people.get(selectedPerson)?.facts?.places||[]).map(pl=>data.places[pl.name]);if(pts.length>1)trail=`<polyline class="map-trail" stroke-width="${(1.6*unit).toFixed(3)}" points="${pts.map(p=>`${x(p.lon).toFixed(2)},${y(p.lat).toFixed(2)}`).join(' ')}"/>`}
  const sel=spots.find(s=>s.name===selectedPlace),who=selectedPerson&&index.people.get(selectedPerson);
  const kinds=[['born','Born here'],['lived','Lived here'],['died','Died here'],['buried','Buried here'],['event','Recorded here']];
  const side=sel?`<button class="text-button map-back" data-place-close>← All places</button><h3>${esc(sel.name)}</h3><p class="stat-note">${esc(sel.country)} · ${sel.ids.size} ${sel.ids.size===1?'person':'people'}</p>${kinds.map(([kind,label])=>{const ids=[...new Set(sel.people.filter(p=>p.kind===kind).map(p=>p.id))];return ids.length?`<h4 class="map-kind">${label} <span>${ids.length}</span></h4><ul class="stat-list">${ids.map(id=>`<li>${person(id,index.people.get(id).name)}<span>${esc(index.people.get(id).life)}</span></li>`).join('')}</ul>`:''}).join('')}<button class="text-button" data-zoom="${formatMapBox(mapBox({lon:sel.lon,lat:sel.lat,span:Math.min(box.span,8)}))}">Zoom to this place</button>`
    :who&&who.facts?.places?.length?`<h3>${esc(who.name)}</h3><p class="stat-note">Places in the order of their life, joined by the line on the map.</p><ul class="stat-list">${lifeOrder(who.facts.places).map(pl=>`<li><button class="text-button" data-place="${esc(pl.name)}">${esc(pl.name)}</button><span>${kindLabel[pl.kind]}</span></li>`).join('')}</ul>`
    :`<h3>Where the family lived</h3><p class="stat-note">${spots.length} places for ${data.people.filter(p=>p.facts?.places?.length).length} people. Larger dots hold more people; a numbered dot groups nearby places and opens when chosen. Choose a dot to list who was there, or open a person to trace their moves.</p><ul class="stat-list">${spots.slice(0,10).map(s=>`<li><button class="text-button" data-place="${esc(s.name)}">${esc(s.name)}</button><span>${s.ids.size} people</span></li>`).join('')}</ul>`;
  return `<div class="alt-head"><h2>From Derby and Stjørdal to California</h2><p>Every place of birth, residence, death or burial stated in a person’s sources. Places are located to the town or county, not the address.</p><div class="map-regions" role="group" aria-label="Map region">${mapRegions.map(([id,label])=>`<button data-region="${id}" aria-pressed="${id===region}">${label}</button>`).join('')}</div></div>
  <div class="map-layout"><div class="map-frame"><svg class="family-map" viewBox="${vb.map(v=>v.toFixed(2)).join(' ')}" role="img" aria-label="Map of family places"><g transform="scale(${K} 1)"><path class="map-land" d="${MAP_PATH}" stroke-width="${(.8*unit/K).toFixed(3)}"/></g>${trail}${dots}</svg><div class="map-zoom" role="group" aria-label="Map zoom"><button data-map-zoom="in" aria-label="Zoom in" ${box.span<=SPAN_MIN?'disabled':''}>+</button><button data-map-zoom="out" aria-label="Zoom out" ${box.span>=SPAN_MAX?'disabled':''}>−</button></div><p class="map-hint">Scroll or pinch to zoom · drag to move</p></div><aside class="map-side">${side}</aside></div>`;
}

// Stories: short chapters in which every sentence carries a numbered footnote to the source it rests on.
export function storiesHtml(data,index,storyId=null){
  const stories=data.stories||[];
  if(!stories.length)return '<div class="alt-head"><h2>Stories</h2><p>No stories have been written yet.</p></div>';
  const story=stories.find(s=>s.id===storyId)||stories[0],notes=storyNotes(story),ref=sid=>notes.indexOf(sid)+1;
  const sentence=s=>`${esc(s.text)}${s.sources.map(sid=>`<sup><a href="#note-${ref(sid)}" class="story-ref" aria-label="Footnote ${ref(sid)}">${ref(sid)}</a></sup>`).join('')}`;
  const picker=stories.length>1?`<nav class="story-list" aria-label="Stories">${stories.map(s=>`<button data-story="${esc(s.id)}" aria-pressed="${s===story}">${esc(s.title)}</button>`).join('')}</nav>`:'';
  return `${picker}<article class="story"><header><p class="eyebrow">${esc(story.period||'Story')}</p><h2>${esc(story.title)}</h2>${story.subtitle?`<p class="story-sub">${esc(story.subtitle)}</p>`:''}${story.people?.length?`<p class="story-people">In this story: ${story.people.map(id=>person(id,index.people.get(id).name)).join(' · ')}</p>`:''}</header>${story.chapters.map((c,i)=>`<section><h3><span>${i+1}</span>${esc(c.title)}</h3>${c.paragraphs.map(p=>`<p>${p.map(sentence).join(' ')}</p>`).join('')}</section>`).join('')}<footer><h3>Sources</h3><ol class="story-notes">${notes.map((sid,i)=>{const src=data.sources[sid],url=safeExternalUrl(src.url);return `<li id="note-${i+1}"><span class="source-type">${esc(src.type)}</span> ${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(src.title)}</a>`:esc(src.title)}</li>`}).join('')}</ol><p class="quiet-note">Each number points to the source that sentence rests on. Open a person to see how far each source can be trusted.</p></footer></article>`;
}
