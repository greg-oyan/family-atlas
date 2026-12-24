// Stats and Map views. Both render plain HTML/SVG from familyStats() and the structured facts in family.json.
import { familyStats } from './model.js';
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
  <section class="stat-card wide"><h3>In newspapers, books and directories</h3><p class="stat-note">${s.mentions.length} people are named in a newspaper, yearbook, local history, directory, journal or court record.</p><ul class="stat-list mentions">${s.mentions.map(m=>`<li>${person(m.id,m.name)}<span>${m.items.map(i=>`<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>`).join(' · ')}</span></li>`).join('')}</ul></section>
  </div>`;
}

const regions={all:['Everywhere',-128,36,72,12],america:['North America',-128,-62,56,14],california:['California',-125,-113,39.5,31.5],newengland:['New England',-75,-69,44,40.3],midwest:['Midwest',-105,-78,50,37],europe:['Europe',-12,20,66,48]};
const kindRank={born:0,lived:1,died:2,buried:3};
// Birth first, then residences in recorded order, then death and burial.
const lifeOrder=places=>places.map((p,i)=>[p,i]).sort((a,b)=>kindRank[a[0].kind]-kindRank[b[0].kind]||a[1]-b[1]).map(([p])=>p);
const kindLabel={born:'born',lived:'lived',died:'died',buried:'buried'};
export const mapRegions=Object.entries(regions).map(([id,[label]])=>[id,label]);

export function mapHtml(data,index,region='all',selectedPlace=null,selectedPerson=null){
  const K=.7,[,west,east,north,south]=regions[region]||regions.all,x=lon=>(lon-MAP_BOUNDS.west)*K,y=lat=>MAP_BOUNDS.north-lat;
  const vb=[x(west),y(north),x(east)-x(west),north-south],unit=vb[2]/900;
  const at=new Map();
  for(const p of data.people)for(const pl of p.facts?.places||[]){const e=at.get(pl.name)||[];e.push({id:p.id,kind:pl.kind});at.set(pl.name,e)}
  const spots=[...at].map(([name,people])=>({name,people,...data.places[name],ids:new Set(people.map(p=>p.id))})).sort((a,b)=>b.ids.size-a.ids.size);
  // Label the busiest places first and skip any label that would collide with one already placed.
  const labelled=new Set(),taken=[];
  for(const s of spots){const px=x(s.lon),py=y(s.lat);if(px<vb[0]||px>vb[0]+vb[2]||py<vb[1]||py>vb[1]+vb[3])continue;if(taken.some(([tx,ty])=>Math.abs(tx-px)<70*unit&&Math.abs(ty-py)<22*unit))continue;taken.push([px,py]);labelled.add(s.name)}
  const inView=s=>{const px=x(s.lon),py=y(s.lat);return px>=vb[0]&&px<=vb[0]+vb[2]&&py>=vb[1]&&py<=vb[1]+vb[3]};
  const dots=spots.filter(inView).map(s=>{const r=(5+Math.sqrt(s.ids.size)*3.2)*unit,on=s.name===selectedPlace,mine=selectedPerson&&s.ids.has(selectedPerson);
    return `<g class="map-dot${on?' selected':''}${mine?' mine':''}" data-place="${esc(s.name)}" tabindex="0" role="button" aria-label="${esc(s.name)}, ${s.ids.size} people"><title>${esc(s.name)} · ${s.ids.size} ${s.ids.size===1?'person':'people'}</title><circle cx="${x(s.lon).toFixed(2)}" cy="${y(s.lat).toFixed(2)}" r="${r.toFixed(3)}"/>${labelled.has(s.name)||on?`<text x="${x(s.lon).toFixed(2)}" y="${(y(s.lat)-r-4*unit).toFixed(2)}" font-size="${(11*unit).toFixed(3)}">${esc(s.name.split(',')[0])}</text>`:''}</g>`}).join('');
  let trail='';
  if(selectedPerson){const pts=lifeOrder(index.people.get(selectedPerson)?.facts?.places||[]).map(pl=>data.places[pl.name]);if(pts.length>1)trail=`<polyline class="map-trail" stroke-width="${(1.6*unit).toFixed(3)}" points="${pts.map(p=>`${x(p.lon).toFixed(2)},${y(p.lat).toFixed(2)}`).join(' ')}"/>`}
  const sel=spots.find(s=>s.name===selectedPlace),who=selectedPerson&&index.people.get(selectedPerson);
  const side=sel?`<h3>${esc(sel.name)}</h3><p class="stat-note">${esc(sel.country)} · ${sel.ids.size} ${sel.ids.size===1?'person':'people'}</p><ul class="stat-list">${[...sel.ids].map(id=>`<li>${person(id,index.people.get(id).name)}<span>${sel.people.filter(p=>p.id===id).map(p=>kindLabel[p.kind]).join(', ')} · ${esc(index.people.get(id).life)}</span></li>`).join('')}</ul>`
    :who&&who.facts?.places?.length?`<h3>${esc(who.name)}</h3><p class="stat-note">Places in the order of their life, joined by the line on the map.</p><ul class="stat-list">${lifeOrder(who.facts.places).map(pl=>`<li><button class="text-button" data-place="${esc(pl.name)}">${esc(pl.name)}</button><span>${kindLabel[pl.kind]}</span></li>`).join('')}</ul>`
    :`<h3>Where the family lived</h3><p class="stat-note">${spots.length} places for ${data.people.filter(p=>p.facts?.places?.length).length} people. Larger dots hold more people. Choose a dot to list who was there, or open a person to trace their moves.</p><ul class="stat-list">${spots.slice(0,10).map(s=>`<li><button class="text-button" data-place="${esc(s.name)}">${esc(s.name)}</button><span>${s.ids.size} people</span></li>`).join('')}</ul>`;
  return `<div class="alt-head"><h2>From Derby and Stjørdal to California</h2><p>Every place of birth, residence, death or burial stated in a person’s sources. Places are located to the town or county, not the address.</p><div class="map-regions" role="group" aria-label="Map region">${mapRegions.map(([id,label])=>`<button data-region="${id}" aria-pressed="${id===region}">${label}</button>`).join('')}</div></div>
  <div class="map-layout"><svg class="family-map" viewBox="${vb.map(v=>v.toFixed(2)).join(' ')}" role="img" aria-label="Map of family places"><g transform="scale(${K} 1)"><path class="map-land" d="${MAP_PATH}" stroke-width="${(.8*unit/K).toFixed(3)}"/></g>${trail}${dots}</svg><aside class="map-side">${side}</aside></div>`;
}
