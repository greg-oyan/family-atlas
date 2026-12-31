import { validateFamily, lifeEvents, eventTypes, splitSentences, certainty, layoutAncestors, countAncestors, lineageKeys, branchKeys, relationshipConfidence, searchPeople, safeExternalUrl, fitCamera, ancestorDistances, relationshipLabel, relativesOf, lifeYears, fanSlots, toGedcom, archiveForExport, exactLife, verifyPublishRedactions } from './model.js';
import { statsHtml, storiesHtml, mapHtml, mapBox, parseMapBox, formatMapBox, zoomMapBox, panMapBox } from './insights.js';
import { readNotes, saveNotes, getAttachments, addAttachment } from './storage.js';

const paths={tree:'M12 3v5M5 12V8h14v4M5 16v5m14-5v5M2 12h6v4H2zm14 0h6v4h-6zM9 1h6v4H9z',search:'m21 21-5-5M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14',book:'M3 3h6a4 4 0 0 1 3 2 4 4 0 0 1 3-2h6v17h-6a4 4 0 0 0-3 2 4 4 0 0 0-3-2H3zM12 5v17',people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8m8 1a4 4 0 0 1 0 8m5 9v-2a4 4 0 0 0-3-4',file:'M14 2H5v20h14V7zM14 2v6h5M8 12h8m-8 4h8',close:'m6 6 12 12M6 18 18 6',arrow:'M4 12h16m-6-6 6 6-6 6',up:'M12 20V4m-6 6 6-6 6 6',external:'M14 3h7v7m0-7-11 11M10 3H3v18h18v-7',plus:'M12 5v14M5 12h14',minus:'M5 12h14',fit:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',home:'m3 11 9-8 9 8v10h-7v-7h-4v7H3z',download:'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4',pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6',check:'m5 12 4 4L19 6',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v6l4 2',lock:'M6 10V7a6 6 0 0 1 12 0v3M4 10h16v12H4zm8 4v4',image:'M3 3h18v18H3zm0 14 6-6 5 5 3-3 4 4M16 7h.01',upload:'M12 16V3m-5 5 5-5 5 5M4 17v4h16v-4',route:'M5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4m14 14a2 2 0 1 0 0 4 2 2 0 0 0 0-4M5 7v3a3 3 0 0 0 3 3h8a3 3 0 0 1 3 3v1',info:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 8v6m0-10v.01'};
const icon=(name,size=20)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.file}"/></svg>`;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=selector=>document.querySelector(selector);
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const initials=name=>name.replace(/\[.*?\]/g,'').split(/[\s/]+/).filter(x=>x&&!['Rev.','Dr.','“Grandma”','[Given'].includes(x)).slice(0,2).map(x=>x[0]).join('');
const confidenceText={supported:'Family / obituary supported',record:'Record-supported lead',provisional:'Provisional link',tentative:'Uncertain / research lead'};
let data,index,documents,distances,layout,redactions;
let redactionsNeedReview=false;
const params=new URLSearchParams(location.hash.slice(1));
const state={root:params.get('root')||'GREG',depth:clamp(Number(params.get('depth'))||3,1,20),selected:params.get('person'),tab:'overview',collapsed:new Set(),expanded:new Set(),selectedKey:null,map:null,story:params.get('story'),view:['tree','fan','timeline','map','stats','stories'].includes(params.get('view'))?params.get('view'):'tree',mapBox:parseMapBox(params.get('map')),mapPlace:params.get('place'),camera:{x:0,y:0,scale:1},notes:readNotes(),panelToken:0,modalUrl:null};

async function start(){
  const responses=await Promise.all([fetch('./data/family.json'),fetch('./data/documents.json')]);
  for(const response of responses)if(!response.ok)throw new Error(`Could not load family archive (${response.status}).`);
  [data,documents]=await Promise.all(responses.map(response=>response.json()));
  index=validateFamily(data);distances=ancestorDistances(index);
  if (!$('meta[name="family-atlas-data"][content="published"]')) {
    const response=await fetch('./data/publish-redactions.json');
    if (response.status!==404) {
      if (!response.ok) throw new Error(`Could not load publication redactions (${response.status}).`);
      redactions=await response.json();
      try {
        await verifyPublishRedactions(data,redactions);
      } catch {
        redactionsNeedReview=true;
      }
    }
  }
  if(!index.people.has(state.root))state.root='GREG';
  if(!index.people.has(state.selected))state.selected=null;
  if(innerWidth<650&&!params.has('depth'))state.depth=1;
  $('#app').innerHTML=`
  <aside class="rail" aria-label="Main navigation">
    <a class="brand" href="#root=GREG" aria-label="Family Atlas home">${icon('tree',29)}</a>
    <span class="rail-rule"></span>
    <button class="nav-button active" id="tree-nav" aria-label="Family tree" title="Family tree">${icon('tree',23)}<span>Tree</span></button>
    <button class="nav-button" id="people-nav" aria-label="Find a person" title="Find a person">${icon('people',23)}<span>People</span></button>
    <button class="nav-button" id="records-nav" aria-label="Browse records" title="Browse records">${icon('book',23)}<span>Records</span></button>
    <button class="nav-button" id="research-nav" aria-label="Research notes and next steps" title="Research notes">${icon('route',23)}<span>Research</span></button>
    <div class="rail-bottom"><span class="owner-avatar" title="Family Atlas">FA</span></div>
  </aside>
  <div class="workspace">
    <header class="topbar"><div class="wordmark">Family <em>Atlas</em><span class="divider"></span><span class="archive-label">THE OYAN & JOHNSON ARCHIVE</span></div><div class="top-actions"><span class="private-badge" title="This site is public. Living relatives are shown by name only.">Public site · living relatives’ details hidden</span><button class="button subtle" id="export-gedcom" title="Download a GEDCOM file for other genealogy software">${icon('download',16)}<span>GEDCOM</span></button><button class="button subtle" id="export">${icon('download',16)}<span>Export</span></button></div></header>
    <section class="intro"><div><div class="eyebrow">EVERY BRANCH HAS A STORY</div><h1>Your family, <em>connected.</em></h1><p>Follow the people. Discover the records. Keep the stories.</p></div><div class="archive-stats"><span><strong>${data.people.length}</strong>people & leads</span><span><strong>${Object.keys(data.sources).length}</strong>source references</span><span class="research-date">RESEARCH UPDATED<br><b>${esc(new Date(data.date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}))}</b></span></div></section>
    <div class="tree-toolbar"><div class="branch-picker"><label class="sr-only" for="branch-root">Explore a family branch</label><span class="branch-icon">${icon('tree',17)}</span><select id="branch-root"><option value="GREG">The whole family</option><option value="THJ">Johnson & Kranz</option><option value="MAH">Hood & Duncan</option><option value="DOUG">Oyan & Card</option><option value="GRACE">Dittmer & Rick</option><option value="TBEJ">Johnson & Cano</option><option value="ETHEL">Card, DeWolf & Brewster</option></select></div><span class="toolbar-separator"></span><label class="depth-picker"><span>Show</span><select id="depth" aria-label="Number of generations"><option value="1">2 generations</option><option value="2">3 generations</option><option value="3">4 generations</option><option value="4">5 generations</option><option value="6">7 generations</option><option value="20">All generations</option></select></label><span class="toolbar-separator"></span><div class="view-switch" role="group" aria-label="Chart type">${[["tree","Tree"],["fan","Fan"],["timeline","Timeline"],["map","Map"],["stats","Stats"],["stories","Stories"]].map(([v,l])=>`<button data-view="${v}" aria-pressed="${v==='tree'}">${l}</button>`).join("")}</div><div class="toolbar-spacer"></div><button class="search-trigger" id="open-search">${icon('search',17)}<span>Find a person</span><kbd>Ctrl K</kbd></button></div>
    <main class="tree-area" id="tree-area"><div class="canvas-heading"><span class="tree-live-dot"></span><span id="focus-label"></span><span class="muted" id="visible-count"></span></div><div id="tree-canvas" class="tree-canvas" tabindex="0" role="region" aria-label="Interactive family tree. Drag to pan, use zoom controls, click a person for their story."><div id="tree-world" class="tree-world"></div></div><div class="tree-legend"><span><i class="legend-line solid"></i>Family or record supported</span><span><i class="legend-line dashed"></i>Compiled or uncertain</span><span><i class="legend-line lineage"></i>Line to you</span><span><i class="legend-couple"></i>Couple</span><span class="legend-note">Ancestors only: no siblings in a row</span></div><div class="canvas-controls"><button id="zoom-out" aria-label="Zoom out" title="Zoom out">${icon('minus',19)}</button><span id="zoom-value">100%</span><button id="zoom-in" aria-label="Zoom in" title="Zoom in">${icon('plus',19)}</button><span class="control-divider"></span><button id="fit-tree" aria-label="Show the whole tree" title="Show the whole tree">${icon('fit',18)}</button><button id="home-tree" aria-label="Return to your tree" title="Return to your tree">${icon('home',18)}</button></div><div class="tree-hint">Drag to move <span>·</span> Scroll to zoom <span>·</span> + opens a whole line</div><button id="toggle-map" class="map-toggle" aria-label="Toggle tree overview" title="Tree overview">${icon('tree',19)}</button><div id="minimap" class="minimap" aria-hidden="true"></div><div id="alt-view" class="alt-view" hidden></div></main>
  </div>
  <aside id="person-panel" class="person-panel" aria-label="Person details" hidden></aside>
  <dialog id="search-dialog" class="search-dialog"><div class="search-box">${icon('search',23)}<input id="person-search" type="search" autocomplete="off" placeholder="A name, place, or family story…" aria-label="Search the family archive"><button class="icon-button" data-close="search-dialog" aria-label="Close search">${icon('close',20)}</button></div><div class="search-context">${data.people.length} people and research leads · search every branch</div><div id="search-results" class="search-results"></div><footer class="dialog-footer">Choose a person to open their profile and place them in the tree.</footer></dialog>
  <dialog id="library-dialog" class="library-dialog"><header><div><div class="eyebrow">THE FAMILY ARCHIVE</div><h2 id="library-title">Records & documents</h2></div><button class="icon-button" data-close="library-dialog" aria-label="Close archive">${icon('close',22)}</button></header><div id="library-body"></div></dialog>
  <dialog id="document-dialog" class="document-dialog"><header><div><span class="eyebrow" id="document-meta"></span><h2 id="document-title"></h2></div><button class="icon-button" data-close="document-dialog" aria-label="Close document">${icon('close',22)}</button></header><div id="document-stage" class="document-stage"></div><footer><p id="document-caption"></p><a class="button" id="document-original" target="_blank" rel="noopener noreferrer">Open original ${icon('external',16)}</a></footer></dialog><div class="toast" id="toast" role="status" aria-live="polite"></div>`;
  bindShell();if(state.mapPlace&&!data.places[state.mapPlace])state.mapPlace=null;drawTree(false);fit();if(state.view!=='tree')setView(state.view,false);if(state.selected)await openPerson(state.selected,false);updateUrl(false);
}

function updateUrl(push=false){const p=new URLSearchParams({root:state.root,depth:String(state.depth)});if(state.selected)p.set('person',state.selected);if(state.view!=='tree')p.set('view',state.view);if(state.view==='map'){if(state.mapBox)p.set('map',formatMapBox(state.mapBox));if(state.mapPlace)p.set('place',state.mapPlace)}if(state.view==='stories'&&state.story)p.set('story',state.story);history[push?'pushState':'replaceState'](null,'',`#${p}`)}
const MIN_READABLE=.8;
const qualityLabel={supported:'Family supported',record:'Record supported',provisional:'Compiled / provisional',tentative:'Uncertain lead'};
const generationName=d=>d===0?'You':d===1?'Parents':d===2?'Grandparents':d===3?'Great-grandparents':`${d-2}× great-grandparents`;
// Rows are always named from Greg's point of view, whichever branch is on screen.
const rootOffset=()=>ancestorDistances(index,'GREG').get(state.root);
// Full dates belong in the profile. A card has room for years, so "6 Aug 1885 – 1 May 1970" reads "1885 – 1970".
// Only the day and month go, so words like "about" stay.
const cardLife=p=>p.life.replace(/\b\d{1,2} [A-Z][a-z]{2,8} (?=\d{4})/g,'');
const coupleNote=(a,b)=>(data.couples.find(c=>(c[0]===a&&c[1]===b)||(c[0]===b&&c[1]===a))||[])[2]||'';
function drawTree(refit=true){
  layout=layoutAncestors(index,state.root,state.depth,state.collapsed,state.expanded);
  const maxDepth=Math.max(...layout.nodes.map(n=>n.depth));
  const lines=layout.edges.map(({child,parent,certainty})=>{const x1=child.x+layout.cardWidth/2,y1=child.y,x2=parent.x+layout.cardWidth/2,y2=parent.y+layout.cardHeight,mid=(y1+y2)/2,r=Math.min(10,Math.abs(x2-x1)/2),dir=x2>x1?1:-1;const d=r<1?`M${x1},${y1}V${y2}`:`M${x1},${y1}V${mid+r}Q${x1},${mid} ${x1+dir*r},${mid}H${x2-dir*r}Q${x2},${mid} ${x2},${mid-r}V${y2}`;return `<path class="tree-edge ${certainty==='supported'||certainty==='record'?'':'uncertain-edge'}" data-edge="${parent.key}" d="${d}"/>`}).join('');
  const offset=rootOffset(),rowName=d=>offset===undefined?(d===0?index.people.get(state.root).name:d===1?'Parents':generationName(d).replace('You','')):generationName(d+offset);
  const bands=Array.from({length:maxDepth+1},(_,d)=>`<div class="generation-band ${d%2?'odd':''}" style="top:${(maxDepth-d)*layout.rowHeight-49}px;height:${layout.rowHeight}px"><span>${esc(rowName(d))}</span></div>`).join('');
  const byChild=new Map();for(const e of layout.edges)byChild.set(e.child.key,[...(byChild.get(e.child.key)||[]),e.parent]);
  const couples=[...byChild.values()].filter(ps=>ps.length===2).map(([a,b])=>{const [l,r]=a.x<b.x?[a,b]:[b,a],y=l.y+layout.cardHeight/2,x1=l.x+layout.cardWidth,x2=r.x,note=coupleNote(a.id,b.id);return `<g class="couple-link" data-couple="${l.key} ${r.key}"><title>${esc(index.people.get(l.id).name)} and ${esc(index.people.get(r.id).name)}${note?` — ${esc(note)}`:''}</title><path d="M${x1},${y-2.5}H${x2}M${x1},${y+2.5}H${x2}"/><path class="couple-hit" d="M${x1},${y}H${x2}"/></g>`}).join('');
  $('#tree-world').innerHTML=`${bands}<svg class="connections" width="${layout.width}" height="${layout.height}" aria-hidden="true">${lines}${couples}</svg>${layout.nodes.map(n=>{
    const p=index.people.get(n.id),quality=certainty(p),hidden=n.hasMore?countAncestors(index,n.id):0;
    return `<article class="person-node ${n.line} ${n.id==='GREG'?'root-person':''}" data-node="${p.id}" data-key="${n.key}" style="left:${n.x}px;top:${n.y}px;width:${layout.cardWidth}px;height:${layout.cardHeight}px"><button class="person-card" data-person="${p.id}" data-key="${n.key}" aria-label="Open ${esc(p.name)}"><span class="card-name">${esc(p.name)}</span><span class="card-life" title="${esc(p.life)}">${esc(cardLife(p))}</span><span class="card-footer"><span class="evidence-dot ${quality}"></span>${qualityLabel[quality]}</span></button>${p.parents.length?`<button class="branch-expand ${n.hasMore?'has-more':''}" data-expand="${n.key}" aria-expanded="${!n.hasMore}" aria-label="${n.hasMore?`Show ${hidden} earlier ancestors of`:'Hide ancestors of'} ${esc(p.name)}" title="${n.hasMore?`Show ${hidden} earlier ancestors`:'Hide this branch'}">${n.hasMore?`+${hidden}`:icon('minus',12)}</button>`:''}</article>`;
  }).join('')}`;
  $('#tree-world').style.width=`${layout.width}px`;$('#tree-world').style.height=`${layout.height}px`;
  document.querySelectorAll('#tree-world [data-person]').forEach(b=>{b.addEventListener('click',()=>{state.selectedKey=b.dataset.key;openPerson(b.dataset.person)});b.addEventListener('pointerenter',()=>highlight(b.dataset.key));b.addEventListener('pointerleave',()=>highlight())});
  document.querySelectorAll('[data-expand]').forEach(b=>b.addEventListener('click',()=>toggleBranch(b.dataset.expand)));
  $('#focus-label').textContent=state.root==='GREG'?'The Oyan & Johnson families':`Ancestors of ${index.people.get(state.root).name}`;
  const shown=new Set(layout.nodes.map(n=>n.id)).size,total=countAncestors(index,state.root)+1;
  $('#visible-count').textContent=`${shown} of ${total} people shown · ${maxDepth+1} generations${offset===undefined||maxDepth+offset<1?'':` · back to your ${generationName(maxDepth+offset).toLowerCase()}`}`;
  const rootPicker=$('#branch-root');if([...rootPicker.options].some(o=>o.value===state.root))rootPicker.value=state.root;else{const existing=rootPicker.querySelector('[data-custom]');if(existing)existing.remove();const option=new Option(index.people.get(state.root).name,state.root,true,true);option.dataset.custom='true';rootPicker.add(option)}
  $('#depth').value=String(state.depth);
  if(state.selected&&!layout.nodes.some(n=>n.key===state.selectedKey))state.selectedKey=layout.nodes.find(n=>n.id===state.selected)?.key||null;
  highlight();if(refit)requestAnimationFrame(fit);else applyCamera();
}
// Expanding or collapsing never re-roots or refits: the clicked card stays exactly where it is on screen.
function toggleBranch(key){
  const before=layout.nodes.find(n=>n.key===key);if(!before)return;
  const id=before.id,c=state.camera,sx=c.x+before.x*c.scale,sy=c.y+before.y*c.scale;
  const under=k=>k===key||k.startsWith(key+'.');
  if(before.hasMore){
    for(const k of [...state.collapsed])if(under(k))state.collapsed.delete(k);
    state.collapsed.delete(id);
    for(const k of branchKeys(index,id,key))state.expanded.add(k);
  }else{
    for(const k of [...state.expanded])if(under(k))state.expanded.delete(k);
    if(before.depth<state.depth)state.collapsed.add(key);
  }
  drawTree(false);
  const after=layout.nodes.find(n=>n.key===key);c.x=sx-after.x*c.scale;c.y=sy-after.y*c.scale;
  animateCamera();applyCamera();
}
function highlight(hoverKey){
  const key=hoverKey||state.selectedKey,keys=key?new Set(lineageKeys(key)):null,world=$('#tree-world');
  world.classList.toggle('has-lineage',!!keys);
  world.querySelectorAll('.person-node').forEach(el=>{el.classList.toggle('on-lineage',!!keys&&keys.has(el.dataset.key));el.classList.toggle('selected',!!state.selectedKey&&el.dataset.key===state.selectedKey)});
  world.querySelectorAll('.tree-edge').forEach(el=>el.classList.toggle('on-lineage',!!keys&&keys.has(el.dataset.edge)));
  drawMap();
}
function drawMap(){
  const map=$('#minimap'),pad=8,w=map.clientWidth||200,h=(map.clientHeight||120)-16,s=Math.min((w-pad*2)/layout.width,(h-pad*2)/layout.height),ox=(w-layout.width*s)/2,oy=(h-layout.height*s)/2,keys=state.selectedKey?new Set(lineageKeys(state.selectedKey)):new Set(),cw=layout.cardWidth,ch=layout.cardHeight;
  state.map={s,ox,oy};
  map.innerHTML=`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${layout.edges.map(e=>`<path d="M${ox+(e.child.x+cw/2)*s} ${oy+e.child.y*s}L${ox+(e.parent.x+cw/2)*s} ${oy+(e.parent.y+ch)*s}" stroke="${keys.has(e.parent.key)?'#a7753d':'#c3cec4'}" stroke-width="${keys.has(e.parent.key)?1.4:.7}" fill="none"/>`).join('')}${layout.nodes.map(n=>`<rect x="${ox+n.x*s}" y="${oy+n.y*s}" width="${Math.max(2,cw*s)}" height="${Math.max(2,ch*s)}" rx="1" fill="${keys.has(n.key)?'#a7753d':'#7f9f91'}"/>`).join('')}<rect id="map-view" class="map-view" rx="2"/></svg><span>WHOLE TREE · click to move</span>`;
  updateMapView();
}
function updateMapView(){const v=$('#map-view'),m=state.map,canvas=$('#tree-canvas'),c=state.camera;if(!v||!m)return;v.setAttribute('x',m.ox+(-c.x/c.scale)*m.s);v.setAttribute('y',m.oy+(-c.y/c.scale)*m.s);v.setAttribute('width',canvas.clientWidth/c.scale*m.s);v.setAttribute('height',canvas.clientHeight/c.scale*m.s)}
function centerOn(node,scale=state.camera.scale){const canvas=$('#tree-canvas');state.camera={scale,x:canvas.clientWidth/2-(node.x+layout.cardWidth/2)*scale,y:canvas.clientHeight/2-(node.y+layout.cardHeight/2)*scale}}
// Fit the whole tree when cards stay legible; otherwise hold a readable size and let the overview map carry the context.
function fit(){
  const canvas=$('#tree-canvas'),whole=fitCamera(layout,canvas.clientWidth,canvas.clientHeight,innerWidth<650?25:48);
  if(whole.scale>=MIN_READABLE)state.camera=whole;
  else{const focus=layout.nodes.find(n=>n.key===state.selectedKey)||layout.nodes.find(n=>n.depth===0);centerOn(focus,MIN_READABLE);if(!state.selectedKey)state.camera.y=canvas.clientHeight-70-(focus.y+layout.cardHeight)*MIN_READABLE}
  applyCamera();
}
function showWhole(){const canvas=$('#tree-canvas');state.camera=fitCamera(layout,canvas.clientWidth,canvas.clientHeight,30);animateCamera();applyCamera()}
let cameraTimer;function animateCamera(){const w=$('#tree-world');w.classList.add('gliding');clearTimeout(cameraTimer);cameraTimer=setTimeout(()=>w.classList.remove('gliding'),320)}
function applyCamera(){const c=state.camera,w=$('#tree-world');if(layout){const cv=$('#tree-canvas'),mx=Math.min(160,cv.clientWidth/2),my=Math.min(160,cv.clientHeight/2);c.x=clamp(c.x,mx-layout.width*c.scale,cv.clientWidth-mx);c.y=clamp(c.y,my-layout.height*c.scale,cv.clientHeight-my)}w.style.transform=`translate(${c.x}px,${c.y}px) scale(${c.scale})`;w.classList.toggle('zoom-far',c.scale<.45);if(layout){const every=Math.ceil(20/(layout.rowHeight*c.scale));w.querySelectorAll('.generation-band span').forEach((el,d)=>{el.hidden=d%every!==0})}w.style.setProperty('--inv',String(1/c.scale));w.style.setProperty('--lx',`${(14-c.x)/c.scale}px`);$('#zoom-value').textContent=Math.round(c.scale*100)+'%';updateMapView()}
function zoom(factor,point){const canvas=$('#tree-canvas'),c=state.camera,p=point||{x:canvas.clientWidth/2,y:canvas.clientHeight/2},scale=clamp(c.scale*factor,.05,2.5),ratio=scale/c.scale;c.x=p.x-(p.x-c.x)*ratio;c.y=p.y-(p.y-c.y)*ratio;c.scale=scale;applyCamera()}
// Open every generation between the root and a person so they can be shown in place.
function reveal(id){
  const queue=[[state.root,state.root,0]];let found=null;
  while(queue.length&&!found){const [pid,key,depth]=queue.shift();if(pid===id){found=key;break}index.people.get(pid).parents.forEach((parent,i)=>queue.push([parent,`${key}.${i}`,depth+1]))}
  if(!found)return null;
  const keys=lineageKeys(found);keys.slice(0,-1).forEach((key,depth)=>{state.collapsed.delete(key);if(depth>=state.depth)state.expanded.add(key)});
  for(const pid of [...state.collapsed])if(index.people.has(pid))state.collapsed.delete(pid);
  return found;
}
function focusRoot(id){state.root=id;queueMicrotask(drawAlt);state.collapsed.clear();state.expanded.clear();state.selectedKey=null;drawTree();if(state.selected)renderPanel();updateUrl(true)}

function bindShell(){
  $('#branch-root').onchange=e=>focusRoot(e.target.value);$('#depth').onchange=e=>{state.depth=Number(e.target.value);state.collapsed.clear();state.expanded.clear();drawTree();drawAlt();updateUrl(true)};
  $('#zoom-in').onclick=()=>zoom(1.2);$('#zoom-out').onclick=()=>zoom(1/1.2);$('#fit-tree').onclick=showWhole;$('#home-tree').onclick=()=>{state.depth=innerWidth<650?1:3;focusRoot('GREG')};$('#tree-nav').onclick=()=>{closePanel();state.depth=innerWidth<650?1:3;focusRoot('GREG')};
  $('.brand').onclick=e=>{e.preventDefault();$('#tree-nav').click()};
  $('#toggle-map').onclick=()=>$('#minimap').classList.toggle('is-hidden');$('#minimap').onclick=e=>{const r=$('#minimap svg').getBoundingClientRect(),m=state.map,canvas=$('#tree-canvas'),c=state.camera;c.x=canvas.clientWidth/2-((e.clientX-r.left-m.ox)/m.s)*c.scale;c.y=canvas.clientHeight/2-((e.clientY-r.top-m.oy)/m.s)*c.scale;animateCamera();applyCamera()};
  $('#open-search').onclick=$('#people-nav').onclick=openSearch;
  $('#records-nav').onclick=()=>openLibrary('records');$('#research-nav').onclick=()=>openLibrary('research');
  $('#export').onclick=()=>exportIfReviewed(exportArchive);
  $('#export-gedcom').onclick=()=>exportIfReviewed(()=>{download(new Blob([toGedcom(data,documents,redactions)],{type:'text/plain'}),'family-atlas.ged');toast('GEDCOM exported. Evidence labels travel as notes.')});
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).close());
  document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}}));
  $('#document-dialog').addEventListener('close',()=>{if(state.modalUrl){URL.revokeObjectURL(state.modalUrl);state.modalUrl=null}$('#document-stage').innerHTML=''});
  $('#person-search').oninput=renderSearch;
  $('#person-search').onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();$('#search-results button')?.focus()}else if(e.key==='Enter'){e.preventDefault();$('#search-results button')?.click()}};
  document.addEventListener('keydown',e=>{const typing=/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch()}if(e.key==='Escape'&&!document.querySelector('dialog[open]'))closePanel();if(!typing&&(document.activeElement===$('#tree-canvas')||document.activeElement===document.body||document.activeElement.closest?.('.person-node'))){if(state.selectedKey&&state.view==='tree'&&stepPerson(e.key)){e.preventDefault();return}const moves={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]};if(moves[e.key]){e.preventDefault();state.camera.x+=moves[e.key][0];state.camera.y+=moves[e.key][1];applyCamera()}}});
  const canvas=$('#tree-canvas');let gesture=null,dragged=false;
  // Dragging may start on a card: the pointer is captured only once it has moved, so a plain click still reaches the card.
  let frame=0;
  // One finger (or the mouse) drags; two fingers pinch-zoom about their midpoint.
  const touches=new Map();let pinch=null,pinched=false;
  const pinchState=()=>{const [p,q]=[...touches.values()],r=canvas.getBoundingClientRect();return {d:Math.hypot(p.x-q.x,p.y-q.y)||1,x:(p.x+q.x)/2-r.left,y:(p.y+q.y)/2-r.top}};
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(touches.size===2){pinch=pinchState();gesture=null;dragged=true;clearTimeout(cameraTimer);$('#tree-world').classList.remove('gliding');return}
    if(e.target.closest('[data-expand]'))return;
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,ox:state.camera.x,oy:state.camera.y};dragged=false});
  canvas.addEventListener('pointermove',e=>{
    if(touches.has(e.pointerId))touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&touches.size===2){const now=pinchState(),c=state.camera,scale=clamp(c.scale*now.d/pinch.d,.05,2.5),k=scale/c.scale;state.camera={scale,x:now.x-(pinch.x-c.x)*k,y:now.y-(pinch.y-c.y)*k};pinch=now;if(!frame)frame=requestAnimationFrame(()=>{frame=0;applyCamera()});return}
    if(!gesture||e.pointerId!==gesture.id)return;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    if(!dragged){if(Math.hypot(dx,dy)<=4)return;dragged=true;canvas.setPointerCapture(e.pointerId);canvas.classList.add('dragging');clearTimeout(cameraTimer);$('#tree-world').classList.remove('gliding')}
    state.camera.x=gesture.ox+dx;state.camera.y=gesture.oy+dy;
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;applyCamera()});
  });
  const end=e=>{
    touches.delete(e.pointerId);
    if(pinch&&touches.size<2){pinch=null;const rest=[...touches.entries()][0];gesture=rest?{id:rest[0],x:rest[1].x,y:rest[1].y,ox:state.camera.x,oy:state.camera.y}:null;pinched=true;if(!rest){pinched=false;setTimeout(()=>{dragged=false},0)}return}
    if(pinched&&!touches.size){pinched=false;setTimeout(()=>{dragged=false},0)}
    if(gesture&&e.pointerId===gesture.id){gesture=null;canvas.classList.remove('dragging');if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)}};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
  canvas.addEventListener('click',e=>{if(dragged){e.stopPropagation();e.preventDefault();dragged=false}},true);
  canvas.addEventListener('wheel',e=>{e.preventDefault();const r=canvas.getBoundingClientRect();const at={x:e.clientX-r.left,y:e.clientY-r.top},notch=e.deltaMode!==0||(e.deltaX===0&&Math.abs(e.deltaY)>=50&&Number.isInteger(e.deltaY));if(e.ctrlKey||e.metaKey)zoom(Math.exp(-e.deltaY*.006),at);else if(e.shiftKey&&notch){state.camera.x-=e.deltaY||e.deltaX;applyCamera()}else if(notch)zoom(Math.exp(-(e.deltaMode?e.deltaY*33:e.deltaY)*.0012),at);else{state.camera.x-=e.deltaX;state.camera.y-=e.deltaY;applyCamera()}},{passive:false});
  let resizeTimer;new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{drawMap();const c=state.camera,cv=$('#tree-canvas');if(c.x>cv.clientWidth||c.y>cv.clientHeight||c.x+layout.width*c.scale<0||c.y+layout.height*c.scale<0)fit();const sel=layout.nodes.find(n=>n.key===state.selectedKey);if(sel){const k=state.camera,sx=k.x+(sel.x+layout.cardWidth/2)*k.scale,sy=k.y+(sel.y+layout.cardHeight/2)*k.scale;if(sx<60||sx>cv.clientWidth-60||sy<40||sy>cv.clientHeight-40){centerOn(sel);animateCamera();applyCamera()}}},120)}).observe(canvas);
  addEventListener('popstate',()=>{const p=new URLSearchParams(location.hash.slice(1));state.root=index.people.has(p.get('root'))?p.get('root'):'GREG';state.depth=clamp(Number(p.get('depth'))||3,1,20);state.selectedKey=null;state.selected=index.people.has(p.get('person'))?p.get('person'):null;state.mapBox=parseMapBox(p.get('map'));state.mapPlace=data.places[p.get('place')]?p.get('place'):null;state.story=p.get('story');const pv=['fan','timeline','map','stats','stories'].includes(p.get('view'))?p.get('view'):'tree';if(pv!==state.view)setView(pv,false);else drawAlt();drawTree();if(state.selected)openPerson(state.selected,false);else closePanel(false)});
}

function openSearch(){$('#search-dialog').showModal();$('#person-search').value='';renderSearch();$('#person-search').focus()}
function renderSearch(){const results=searchPeople(data.people,$('#person-search').value);$('#search-results').innerHTML=results.length?results.map(p=>`<button class="search-result" data-result="${p.id}"><span class="person-avatar ${certainty(p)}">${esc(initials(p.name))}</span><span><strong>${esc(p.name)}</strong><small>${esc(p.life)}</small><small class="search-branch">${esc(p.branch)} · ${esc(relationshipLabel(p.id,distances))}</small></span>${icon('arrow',17)}</button>`).join(''):`<div class="empty-state">${icon('search',34)}<h3>No matching people</h3><p>Try a surname, place, or part of a story.</p></div>`;document.querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>{$('#search-dialog').close();openPerson(b.dataset.result)})}

async function openPerson(id,writeUrl=true){
  if(!index.people.has(id))return;state.selected=id;state.tab='overview';
  let node=layout.nodes.find(n=>n.key===state.selectedKey&&n.id===id)||layout.nodes.find(n=>n.id===id),moved=false;
  if(!node){const key=reveal(id);if(key){state.selectedKey=key;drawTree(false)}else{state.root=id;state.collapsed.clear();state.expanded.clear();state.selectedKey=id;drawTree(false)}node=layout.nodes.find(n=>n.id===id);moved=true}
  state.selectedKey=node.key;
  await renderPanel();
  const canvas=$('#tree-canvas'),c=state.camera,sx=c.x+(node.x+layout.cardWidth/2)*c.scale,sy=c.y+(node.y+layout.cardHeight/2)*c.scale;
  if(moved||sx<90||sx>canvas.clientWidth-90||sy<70||sy>canvas.clientHeight-70){centerOn(node,Math.max(c.scale,MIN_READABLE));animateCamera();applyCamera()}
  highlight();drawAlt();if(writeUrl)updateUrl(true);
}
function closePanel(writeUrl=true){state.selected=null;state.selectedKey=null;state.panelToken++;$('#person-panel').hidden=true;$('#app').classList.remove('panel-open');if(layout)highlight();drawAlt();if(writeUrl)updateUrl(false)}
const confidenceTitle={documented:'Documented line',compiled:'Compiled line',candidate:'Includes a candidate link'};
const gradeText={record:'named in a record',supported:'family testimony or obituary',provisional:'compiled genealogy, not checked against originals',tentative:'candidate match only'};
function confidenceBlock(id){
  const c=relationshipConfidence(index,id);if(!c||!c.links.length)return '';
  const n=c.links.length,name=x=>esc(index.people.get(x).name),parts=[['record','record'],['supported','family'],['provisional','compiled'],['tentative','candidate']].filter(([k])=>c.counts[k]).map(([k,label])=>`<span class="conf-chip ${k}">${c.counts[k]} ${label}</span>`).join('');
  const weak=c.weakest?`<p class="conf-weak">Weakest link: <button class="text-button" data-trail="${c.weakest.child}">${name(c.weakest.child)}</button> → <button class="text-button" data-trail="${c.weakest.parent}">${name(c.weakest.parent)}</button> (${gradeText[c.weakest.grade]}).${c.firmUntil>0?` The first ${c.firmUntil} of ${n} links from you are record- or family-backed.`:''}</p>`:`<p class="conf-weak">All ${n} link${n>1?'s':''} from you rest on a record, an obituary or family testimony.</p>`;
  return `<section class="confidence ${c.level}"><p class="conf-level">${confidenceTitle[c.level]} <span>· ${n} link${n>1?'s':''} from you</span></p><div class="conf-bar">${c.links.map(l=>`<i class="${l.grade}" title="${name(l.child)} → ${name(l.parent)}: ${gradeText[l.grade]}"></i>`).join('')}</div><div class="conf-chips">${parts}</div>${weak}<p class="conf-rule">Rule: each parent-child link is graded by its evidence, and the line is only as strong as its weakest link.</p></section>`;
}
async function renderPanel(){
  const token=++state.panelToken,id=state.selected,p=index.people.get(id);if(!p)return;
  let attachments=[];try{attachments=await getAttachments(id)}catch{/* Archive remains readable if device storage is unavailable. */}
  if(token!==state.panelToken||state.selected!==id)return;
  const panel=$('#person-panel'),docs=documents.filter(d=>d.personId===id||d.people?.includes(id)),relatives=relativesOf(id,index),quality=certainty(p);
  const notesStayOnDevice=p.living===true||redactionsNeedReview||redactions?.treatAsLiving?.includes(id);
  const sources=p.sources||[],savedNoteStatus=notesStayOnDevice?'Saved on this device.':'Saved on this device. Include notes with Export to keep a backup.';
  panel.hidden=false;$('#app').classList.add('panel-open');
  panel.innerHTML=`<header class="profile-top"><span class="eyebrow">A LIFE IN YOUR FAMILY</span><button class="icon-button" id="close-panel" aria-label="Close person details">${icon('close',21)}</button></header><div class="profile-hero"><span class="profile-relation">${esc(relationshipLabel(id,distances))}</span><h2>${esc(p.name)}</h2><p class="profile-life">${esc(p.life)}</p>${relationshipConfidence(index,id)?.links.length?'':`<div class="profile-confidence ${quality}"><i></i>${esc(confidenceText[quality])}</div>`}</div><nav class="profile-tabs" aria-label="Person profile sections">${['overview','documents','sources','notes'].map(tab=>`<button data-tab="${tab}" class="${state.tab===tab?'active':''}" aria-pressed="${state.tab===tab}">${tab[0].toUpperCase()+tab.slice(1)}${tab==='documents'?` <span>${docs.length+attachments.length}</span>`:tab==='sources'?` <span>${sources.length}</span>`:''}</button>`).join('')}</nav><div class="profile-content" id="profile-content"></div>`;
  $('#close-panel').onclick=()=>closePanel();document.querySelectorAll('[data-trail]').forEach(b=>b.onclick=()=>openPerson(b.dataset.trail));
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.tab;renderPanel()});
  const content=$('#profile-content');
  if(state.tab==='overview'){
    const conf=relationshipConfidence(index,id),life=exactLife(p),years=lifeYears(p),f=p.facts||{},kinds={born:'Born',lived:'Lived',died:'Died',buried:'Buried'};
    const where=k=>(f.places||[]).filter(x=>x.kind===k).map(x=>x.name);
    const tiles=[
      life?['Lived',`${(p.life.match(/\d{1,2} [A-Z][a-z]{2,} \d{4}/g)||[]).length>1?'':'About '}${life.age} years`,`${life.born} – ${life.died}`]:years.born&&years.died&&years.died>years.born&&!/bapt|buried/i.test(p.life)?['Lived',`About ${years.died-years.born} years`,'Dates are approximate']:null,
      f.occupations?.length?['Work',f.occupations[0].label,f.occupations.slice(1).map(o=>o.label).join(' · ')]:null,
      f.cause?['Cause of death',f.cause.label,'']:null,
      where('born')[0]?['Born',where('born')[0],'']:null,
      where('died')[0]||where('buried')[0]?[where('died')[0]?'Died':'Buried',where('died')[0]||where('buried')[0],'']:null,
      where('lived').length?['Lived in',where('lived')[0],where('lived').slice(1).join(' · ')]:null,
      conf&&conf.links.length?['Relationship to you',confidenceTitle[conf.level],`${conf.links.length} link${conf.links.length>1?'s':''} from you`,conf.level]:null
    ].filter(Boolean);
    const events=lifeEvents(p);
    const sentences=p.note?splitSentences(p.note):[],lead=sentences.slice(0,2).join(' '),rest=sentences.slice(2).join(' ');
    const fold=(title,body,open=false)=>body?`<details class="fold"${open?' open':''}><summary>${title}</summary>${body}</details>`:'';
    content.innerHTML=`${tiles.length?`<dl class="glance">${tiles.map(([k,v,sub,cls])=>`<div class="${cls?`glance-conf ${cls}`:''}"><dt>${k}</dt><dd>${esc(v)}${sub?`<small>${esc(sub)}</small>`:''}</dd></div>`).join('')}</dl>`:''}${f.highlight?`<aside class="worth-knowing"><span class="eyebrow">WORTH KNOWING</span><p>${esc(f.highlight)}</p></aside>`:''}${p.note?`<section><div class="section-title">${icon('book',16)} Their story</div><p class="story-text">${esc(lead)}</p>${rest?`<details class="more"><summary>Read the full research note</summary><p class="story-text">${esc(rest)}</p></details>`:''}</section>`:''}${docs.length?`<section><div class="section-title">${icon('file',16)} From the archive <button class="text-button" id="all-docs">View all</button></div><div class="featured-docs">${docs.map(documentCard).join('')}</div></section>`:''}<section class="folds">${fold(`${icon('route',16)} Life events <span>${events.length}</span>`,eventList(p,events),true)}${fold(`${icon('route',16)} Line of descent to ${state.root==='GREG'?'you':esc(index.people.get(state.root).name)}`,lineageTrail(id))}${fold(`${icon('people',16)} Family connections`,`${relativeGroup('Parents',relatives.parents)}${relativeGroup('Partners',relatives.spouses.map(s=>s.id))}${relativeGroup('Children',relatives.children)}${relativeGroup('Siblings / candidate siblings',relatives.siblings)}${!relatives.parents.length?'<p class="quiet-note">Earlier parents have not been established in this tree.</p>':''}`,true)}${fold(`${icon('check',16)} How sure is this relationship?`,confidenceBlock(id))}${sources.length?fold(`${icon('check',16)} Sources <span>${sources.length}</span>`,`<ul class="evidence-list">${sources.map(sid=>{const s=data.sources[sid],url=safeExternalUrl(s.url);return `<li><span class="source-type">${esc(s.type)}</span>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ${icon('external',12)}</a>`:`<span>${esc(s.title)}</span>`}</li>`}).join('')}</ul><p class="quiet-note">Evidence as recorded: ${esc(p.status)}. A source can identify a person without proving every ancestral link. <button class="text-button" id="all-sources">Source details</button></p>`):''}</section>`;
    content.querySelectorAll('[data-trail]').forEach(b=>b.onclick=()=>openPerson(b.dataset.trail));$('#all-docs')?.addEventListener('click',()=>{state.tab='documents';renderPanel()});$('#all-sources')?.addEventListener('click',()=>{state.tab='sources';renderPanel()});content.querySelectorAll('[data-event-place]').forEach(b=>b.onclick=()=>{state.mapPlace=b.dataset.eventPlace;state.mapBox=null;if(matchMedia('(max-width:600px)').matches)closePanel();setView('map')});bindDocButtons();bindRelativeButtons();
  }else if(state.tab==='documents'){
    content.innerHTML=`<div class="section-title">${icon('file',16)} Documents & photographs</div>${docs.length?`<div class="document-grid">${docs.map(documentCard).join('')}</div>`:'<div class="empty-state compact">'+icon('file',32)+'<h3>A place for their records</h3><p>No document images have been attached yet. Source references are available in the Sources tab.</p></div>'}${attachments.length?`<h3 class="device-section">Added on this device</h3>${attachments.map(a=>`<button class="attachment-row" data-attachment="${a.id}">${icon(a.type.startsWith('image/')?'image':'file',22)}<span>${esc(a.name)}<small>${new Date(a.created).toLocaleDateString()}</small></span>${icon('external',16)}</button>`).join('')}`:''}<div class="upload-zone"><label class="button" for="attachment-input">${icon('upload',17)} Add a document</label><input id="attachment-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden><p>Photos or PDFs, up to 20 MB.<br>Saved privately in this browser on this device.</p><span id="upload-status" role="status"></span></div>`;
    bindDocButtons();document.querySelectorAll('[data-attachment]').forEach(b=>b.onclick=()=>{const a=attachments.find(a=>a.id===b.dataset.attachment);state.modalUrl=URL.createObjectURL(a.blob);openDocument({title:a.name,date:new Date(a.created).toLocaleDateString(),kind:a.type==='application/pdf'?'PDF':'Photograph',asset:state.modalUrl,caption:'A document added on this device. Attribution and genealogical interpretation have not been independently checked.'},true)});
    $('#attachment-input').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{await addAttachment(id,file);if(state.selected===id){await renderPanel();toast('Document saved on this device.')}}catch(error){if($('#upload-status'))$('#upload-status').textContent=error.message}};
  }else if(state.tab==='sources'){
    content.innerHTML=`<p class="quiet-note">${sources.length} references associated with this person. Each includes its source type and research limitations.</p>${sources.map(sourceCard).join('')}`;
  }else{
    content.innerHTML=`<div class="section-title">${icon('book',16)} Your research notes</div><label class="sr-only" for="personal-notes">Research notes for ${esc(p.name)}</label><textarea id="personal-notes" rows="13" placeholder="A memory, a question to ask, or a record to look for…">${esc(state.notes[id]||'')}</textarea><p class="note-status" id="note-status">${savedNoteStatus}</p>${p.note?`<div class="research-original"><span class="eyebrow">EXISTING RESEARCH</span><p>${esc(p.note)}</p></div>`:''}`;
    $('#personal-notes').oninput=e=>{state.notes[id]=e.target.value;try{saveNotes(state.notes);$('#note-status').textContent=savedNoteStatus}catch{$('#note-status').textContent=notesStayOnDevice?'Browser storage is unavailable.':'Browser storage is unavailable. Export now to keep these notes.'}};
  }
}

function lineageTrail(id){const node=layout.nodes.find(n=>n.key===state.selectedKey);if(!node||node.depth===0)return '';const keys=lineageKeys(node.key).reverse();return `<nav class="lineage-trail" aria-label="Line of descent to ${esc(index.people.get(state.root).name)}"><span class="eyebrow">LINE OF DESCENT</span><ol>${keys.map(k=>{const n=layout.nodes.find(n=>n.key===k),p=index.people.get(n.id);return `<li><button data-trail="${p.id}" class="${p.id===id?'current':''}">${esc(p.name)}</button></li>`}).join('')}</ol></nav>`}
function eventList(p,events){
  if(!events.length)return '';
  return `<ol class="event-list">${events.map(e=>{const cites=(e.sources||[]).map(sid=>{const src=data.sources[sid],url=safeExternalUrl(src.url);return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(src.title)}</a>`:esc(src.title)}).join(' · ');
    return `<li><span class="event-date">${esc(e.date||'Undated')}</span><div><strong>${eventTypes[e.type]}</strong>${e.place?` <button class="text-button event-place" data-event-place="${esc(e.place)}">${esc(e.place)}</button>`:''}${e.text?`<p>${esc(e.text)}</p>`:''}<p class="event-source">${e.derived?'From the dates on this profile; see Sources below.':`Source: ${cites}`}</p></div></li>`}).join('')}</ol>`;
}
function relativeGroup(label,ids){return ids.length?`<div class="relative-group"><h4>${label}</h4>${ids.map(id=>{const p=index.people.get(id);return `<button class="relative-row" data-relative="${id}"><span class="small-avatar">${esc(initials(p.name))}</span><span><strong>${esc(p.name)}</strong><small>${esc(p.life)}</small></span>${icon('arrow',16)}</button>`}).join('')}</div>`:''}
function bindRelativeButtons(){document.querySelectorAll('[data-relative]').forEach(b=>b.onclick=()=>openPerson(b.dataset.relative))}
function documentCard(doc){return `<button class="document-card" data-document="${doc.id}"><span class="document-thumb"><img src="${esc(doc.asset)}" alt="" loading="lazy"><span class="document-type">${esc(doc.kind)}</span><span class="document-magnify">${icon('search',18)}</span></span><strong>${esc(doc.title)}</strong><small>${esc(doc.date)}</small></button>`}
function sourceCard(id){const s=data.sources[id],url=safeExternalUrl(s.url);return `<article class="source-card"><span class="source-type">${icon('file',14)} ${esc(s.type)}</span><h3>${esc(s.title)}</h3><p>${esc(s.note)}</p>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="source-link">Open source ${icon('external',14)}</a>`:'<span class="quiet-note">Supplied directly by the family</span>'}</article>`}
function bindDocButtons(){document.querySelectorAll('[data-document]').forEach(b=>b.onclick=()=>openDocument(documents.find(d=>d.id===b.dataset.document)))}
function openDocument(doc,local=false){if(!doc)return;$('#document-title').textContent=doc.title;$('#document-meta').textContent=`${doc.kind} · ${doc.date}`;$('#document-caption').textContent=doc.caption;const stage=$('#document-stage');stage.innerHTML=doc.kind==='PDF'?`<iframe title="${esc(doc.title)}" src="${esc(doc.asset)}"></iframe>`:`<div class="doc-canvas"><div class="doc-sheet"><img src="${esc(doc.asset)}" alt="${esc(doc.title)}">${(doc.highlights||[]).map((h,i)=>`<button class="doc-mark" data-mark="${i}" title="${esc(h.label)}" aria-label="${esc(h.label)}" style="left:${h.x*100}%;top:${h.y*100}%;width:${h.w*100}%;height:${h.h*100}%"><span>${i+1}</span></button>`).join('')}</div><div class="document-load-error" hidden>Preview unavailable. Use Open original to view the source.</div></div>${local?'':`<div class="doc-zoom" role="group" aria-label="Zoom"><button data-doc-zoom="1.4" aria-label="Zoom in">+</button><button data-doc-zoom="0.714" aria-label="Zoom out">−</button><button data-doc-zoom="0" aria-label="Fit to width">Fit</button></div>`}${doc.transcript||doc.highlights?.length?`<aside class="doc-side">${doc.highlights?.length?`<h3>Key passages</h3><ol class="doc-passages">${doc.highlights.map((h,i)=>`<li><button data-passage="${i}">${esc(h.label)}</button></li>`).join('')}</ol>`:''}${doc.transcript?`<h3>Transcription</h3><p class="doc-transcript">${esc(doc.transcript)}</p>${doc.transcriptNote?`<p class="quiet-note">${esc(doc.transcriptNote)}</p>`:''}`:''}${doc.credit?`<p class="quiet-note">${esc(doc.credit)}</p>`:''}</aside>`:''}`;stage.classList.toggle('rich',doc.kind!=='PDF');bindDocViewer(stage);const img=stage.querySelector('img');if(img)img.onerror=()=>{img.hidden=true;stage.querySelector('.document-load-error').hidden=false};const source=data.sources[doc.sourceId];const link=$('#document-original');link.href=local?doc.asset:safeExternalUrl(source?.url)||safeExternalUrl(doc.asset)||'#';link.textContent=local?'Open / save file':'Open original';if(local)link.setAttribute('download',doc.title);else link.removeAttribute('download');$('#document-dialog').showModal()}

function bindDocViewer(stage){
  const canvas=stage.querySelector('.doc-canvas'),sheet=stage.querySelector('.doc-sheet');if(!sheet)return;
  let zoom=1;const set=(z,fx=.5,fy=.5)=>{const next=clamp(z,1,6),cx=(canvas.scrollLeft+canvas.clientWidth*fx)/zoom,cy=(canvas.scrollTop+canvas.clientHeight*fy)/zoom;zoom=next;sheet.style.width=`${zoom*100}%`;canvas.scrollLeft=cx*zoom-canvas.clientWidth*fx;canvas.scrollTop=cy*zoom-canvas.clientHeight*fy};
  stage.querySelectorAll('[data-doc-zoom]').forEach(b=>b.onclick=()=>set(Number(b.dataset.docZoom)?zoom*Number(b.dataset.docZoom):1));
  canvas.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const r=canvas.getBoundingClientRect();set(zoom*Math.exp(-e.deltaY*.0015),(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)},{passive:false});
  let drag=null;canvas.onpointerdown=e=>{if(e.target.closest('.doc-mark'))return;drag={x:e.clientX,y:e.clientY,l:canvas.scrollLeft,t:canvas.scrollTop};canvas.setPointerCapture(e.pointerId)};canvas.onpointermove=e=>{if(!drag)return;canvas.scrollLeft=drag.l-(e.clientX-drag.x);canvas.scrollTop=drag.t-(e.clientY-drag.y)};canvas.onpointerup=canvas.onpointercancel=()=>{drag=null};
  const show=i=>{const mark=stage.querySelector(`[data-mark="${i}"]`);if(!mark)return;if(zoom<2)set(2);mark.scrollIntoView({block:'center',inline:'center',behavior:'smooth'});stage.querySelectorAll('.doc-mark,[data-passage]').forEach(el=>el.classList.toggle('on',el.dataset.mark===String(i)||el.dataset.passage===String(i)))};
  stage.querySelectorAll('[data-passage]').forEach(b=>b.onclick=()=>show(Number(b.dataset.passage)));stage.querySelectorAll('[data-mark]').forEach(b=>b.onclick=()=>show(Number(b.dataset.mark)));
}
function openLibrary(mode){const research=mode==='research';$('#library-title').textContent=research?'The next discoveries':'Records & documents';$('#library-body').innerHTML=research?`<div class="research-lead"><span class="eyebrow">A TREE BUILT ON EVIDENCE</span><h3>Some branches are certain.<br>Others are invitations.</h3><p>The archive preserves family recollections, record-supported matches, and unresolved leads. Dashed connections keep those distinctions visible.</p></div><div class="research-tasks">${data.tasks.map(([title,note],i)=>`<article><span class="task-number">${String(i+1).padStart(2,'0')}</span><div><h3>${esc(title)}</h3><p>${esc(note)}</p></div></article>`).join('')}</div>`:`<div class="archive-docs"><div class="section-title">${icon('image',17)} Historical document images <span>${documents.length}</span></div><div class="archive-document-grid">${documents.map(d=>`<div>${documentCard(d)}<button class="text-button" data-relative="${d.personId}">${esc(index.people.get(d.personId).name)} ${icon('arrow',13)}</button></div>`).join('')}</div></div><div class="section-title source-library-title">${icon('book',17)} All ${Object.keys(data.sources).length} source references</div><div class="source-library">${Object.keys(data.sources).map(sourceCard).join('')}</div>`;$('#library-dialog').showModal();bindDocButtons();document.querySelectorAll('#library-dialog [data-relative]').forEach(b=>b.onclick=()=>{$('#library-dialog').close();openPerson(b.dataset.relative)})}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function stepPerson(key){
  const node=layout.nodes.find(n=>n.key===state.selectedKey);if(!node)return false;
  const parts=node.key.split('.'),person=index.people.get(node.id);let target=null;
  if(key==='ArrowUp')target=person.parents[0];
  else if(key==='ArrowDown'&&parts.length>1)target=layout.nodes.find(n=>n.key===parts.slice(0,-1).join('.'))?.id;
  else if((key==='ArrowLeft'||key==='ArrowRight')&&parts.length>1){const other=parts.slice(0,-1).concat(parts.at(-1)==='0'?'1':'0').join('.');target=layout.nodes.find(n=>n.key===other)?.id}
  else return false;
  if(target){if(key==='ArrowUp'&&!layout.nodes.some(n=>n.key===node.key+'.0')){state.expanded.add(node.key);state.collapsed.delete(node.key);drawTree(false)}state.selectedKey=key==='ArrowUp'?node.key+'.0':layout.nodes.find(n=>n.id===target&&(key==='ArrowDown'?n.key===parts.slice(0,-1).join('.'):true))?.key||null;openPerson(target)}
  return true;
}
function setView(view,writeUrl=true){
  state.view=view;document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  $('#tree-area').classList.toggle('alt-open',view!=='tree');$('#alt-view').hidden=view==='tree';$('#depth').disabled=['timeline','map','stats','stories'].includes(view);
  if(view==='tree'){drawTree(false);fit()}else drawAlt();
  if(writeUrl)updateUrl(false);
}
// Wheel and pinch zoom about the pointer; one-finger or mouse drag pans. The view box moves live and the map is redrawn when the gesture ends.
function bindMapGestures(svg,box,show){
  if(!svg)return;
  const frac=(cx,cy)=>{const r=svg.getBoundingClientRect();return {fx:(cx-r.left)/r.width,fy:(cy-r.top)/r.height,r}};
  const base=svg.viewBox.baseVal,start={x:base.x,y:base.y,w:base.width,h:base.height};
  let live=box,moved=false,pinch=null,drag=null,wheelTimer;const pts=new Map();
  const preview=next=>{live=next;const k=start.w/box.span;const w=next.span*k,h=w*start.h/start.w;svg.setAttribute('viewBox',`${start.x+start.w/2+(next.lon-box.lon)*k-w/2} ${start.y+start.h/2-(next.lat-box.lat)-h/2} ${w} ${h}`)};
  svg.addEventListener('wheel',e=>{e.preventDefault();const {fx,fy}=frac(e.clientX,e.clientY);preview(zoomMapBox(live,Math.exp(e.deltaY*.0015),fx,fy));clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>show(live),140)},{passive:false});
  svg.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pts.size===2){const [p,q]=[...pts.values()];pinch={d:Math.hypot(p.x-q.x,p.y-q.y)||1,box:live};drag=null;moved=true}else if(pts.size===1)drag={x:e.clientX,y:e.clientY,box:live}});
  svg.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&pts.size>=2){const [p,q]=[...pts.values()],{fx,fy}=frac((p.x+q.x)/2,(p.y+q.y)/2);preview(zoomMapBox(pinch.box,pinch.d/(Math.hypot(p.x-q.x,p.y-q.y)||1),fx,fy));return}
    if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!moved&&Math.hypot(dx,dy)<=4)return;if(!moved){moved=true;svg.setPointerCapture(e.pointerId);svg.classList.add('dragging')}
    const {r}=frac(0,0);preview(panMapBox(drag.box,dx/r.width,dy/r.height))});
  const end=e=>{if(!pts.delete(e.pointerId))return;if(pts.size)return;pinch=null;drag=null;if(moved)show(live)};
  svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
  svg.addEventListener('click',e=>{if(moved){e.stopPropagation();e.preventDefault();moved=false}},true);
}
function drawAlt(){
  const host=$('#alt-view');if(!host||state.view==='tree')return;
  const rootName=index.people.get(state.root).name;
  if(state.view==='stats'){host.innerHTML=statsHtml(data,index)}
  else if(state.view==='stories'){host.innerHTML=storiesHtml(data,index,state.story);host.querySelectorAll('[data-story]').forEach(b=>b.onclick=()=>{state.story=b.dataset.story;drawAlt();updateUrl(false)});host.querySelectorAll('.story-ref').forEach(a=>a.onclick=e=>{e.preventDefault();const note=host.querySelector(a.getAttribute('href'));if(!note)return;note.tabIndex=-1;note.focus({preventScroll:true});note.scrollIntoView({behavior:'smooth',block:'center'})})}
  else if(state.view==='map'){
    const box=state.mapBox||mapBox('all'),show=(next,place)=>{state.mapBox=next;if(place!==undefined)state.mapPlace=place;drawAlt();updateUrl(false)};
    host.innerHTML=mapHtml(data,index,box,state.mapPlace||null,state.selected);
    host.querySelectorAll('[data-region]').forEach(b=>b.onclick=()=>show(mapBox(b.dataset.region)));
    host.querySelectorAll('[data-map-zoom]').forEach(b=>b.onclick=()=>show(zoomMapBox(box,b.dataset.mapZoom==='in'?.6:1/.6)));
    const act=(el,go)=>{el.onclick=go;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}}};
    host.querySelectorAll('[data-zoom]').forEach(el=>act(el,()=>show(parseMapBox(el.dataset.zoom)||box)));
    host.querySelectorAll('[data-place]').forEach(el=>act(el,()=>show(box,state.mapPlace===el.dataset.place&&el.tagName!=='BUTTON'?null:el.dataset.place)));
    host.querySelectorAll('[data-place-close]').forEach(el=>el.onclick=()=>show(box,null));
    bindMapGestures(host.querySelector('.family-map'),box,show);
  }
  else if(state.view==='fan'){
    const FAN_MAX=9,gens=clamp(state.depth>=20?FAN_MAX:state.depth+1,3,FAN_MAX),beyond=[...ancestorDistances(index,state.root)].filter(([,d])=>d>gens).length,fan=fanSlots(index,state.root,gens),sel=state.selectedKey?new Set(lineageKeys(state.selectedKey)):null;
    const r0=58,ring=g=>g<=4?74:g<=6?46:30,inner=g=>{let r=r0;for(let i=1;i<g;i++)r+=ring(i);return r},R=inner(gens+1),span=Math.PI*1.2,start=-Math.PI/2-span/2;
    const pt=(r,a)=>[(R+r*Math.cos(a)).toFixed(1),(R+r*Math.sin(a)).toFixed(1)];
    const wedges=fan.slots.filter(s=>s.depth>0).map(s=>{
      const n=2**s.depth,a0=start+span*s.slot/n,a1=start+span*(s.slot+1)/n,ri=inner(s.depth),ro=ri+ring(s.depth),large=a1-a0>Math.PI?1:0;
      const d=`M${pt(ri,a0)}A${ri} ${ri} 0 ${large} 1 ${pt(ri,a1)}L${pt(ro,a1)}A${ro} ${ro} 0 ${large} 0 ${pt(ro,a0)}Z`;
      if(!s.id)return `<path class="fan-empty" d="${d}"/>`;
      const p=index.people.get(s.id),mid=(a0+a1)/2,rm=ri+ring(s.depth)/2,[tx,ty]=pt(rm,mid),arc=(a1-a0)*rm,deg=mid*180/Math.PI;
      const radial=s.depth>=4,rot=radial?(Math.cos(mid)<0?deg+180:deg):deg+90,room=radial?ring(s.depth)-8:arc-10;
      const short=p.name.replace(/\[.*?\]|“.*?”|Rev\. |Dr\. /g,'').trim().split(/\s+/),label=room>120?short.join(' '):room>62?`${short[0]} ${short.at(-1)}`:room>34&&(radial?arc>11:true)?short.at(-1):'';
      const fit=label.length*5.6>room?label.slice(0,Math.max(3,Math.floor(room/5.6)-1))+'…':label,years=lifeYears(p);
      return `<g class="fan-wedge ${certainty(p)}${sel?.has(s.key)?' on-lineage':''}${state.selected===s.id?' selected':''}" data-fan="${s.id}" data-key="${s.key}" tabindex="0" role="button" aria-label="${esc(p.name)}"><title>${esc(p.name)} · ${esc(p.life)} · ${esc(p.status)}</title><path d="${d}"/>${fit?`<text x="${tx}" y="${ty}" transform="rotate(${rot.toFixed(1)} ${tx} ${ty})" dy="${!radial&&s.depth<=2&&years.born?-3:3.5}">${esc(fit)}</text>${!radial&&s.depth<=2&&years.born?`<text class="fan-years" x="${tx}" y="${ty}" transform="rotate(${rot.toFixed(1)} ${tx} ${ty})" dy="11">${years.born}${years.died?'–'+years.died:''}</text>`:''}`:''}</g>`}).join('');
    const rp=index.people.get(state.root),H=R+r0+Math.sin(span/2-Math.PI/2)*R+24;
    host.innerHTML=`<div class="alt-head"><h2>Ancestors of ${esc(rootName)}</h2><p>Every ring is one generation; fathers’ lines fall to the left. Grey gaps are ancestors not yet found.${beyond?` ${beyond} earlier ancestor${beyond===1?' is':'s are'} beyond the ${gens===FAN_MAX?'ninth':'outer'} ring${gens===FAN_MAX?', where wedges become too thin to read; the Tree shows them':'; raise “Show” to include them'}.`:''}</p></div><div class="fan-wrap"><svg class="fan" viewBox="0 0 ${2*R} ${Math.max(H,R+r0+10).toFixed(0)}" role="img" aria-label="Fan chart of ancestors"><g>${wedges}</g><g class="fan-wedge fan-root ${certainty(rp)}${state.selected===state.root?' selected':''}" data-fan="${state.root}" data-key="${state.root}" tabindex="0" role="button"><circle cx="${R}" cy="${R}" r="${r0-3}"/><text x="${R}" y="${R}" dy="4">${esc(rp.name.split(' ')[0])}</text></g></svg><aside class="fan-side"><h3>How complete is each generation?</h3>${fan.known.slice(1).map((k,i)=>{const total=2**(i+1);return `<div class="gen-row"><span>${i===0?'Parents':i===1?'Grandparents':i===2?'Great-grandparents':`${i-1}× great`}</span><i><b style="width:${(100*k/total).toFixed(1)}%"></b></i><em>${k} of ${total}</em></div>`}).join('')}<div class="fan-key">${Object.entries(confidenceText).map(([k,v])=>`<span><i class="evidence-dot ${k}"></i>${v}</span>`).join('')}</div></aside></div>`;
  }else{
    const rows=data.people.map(p=>{const dots=new Map();for(const e of lifeEvents(p))if(!e.derived&&e.year)dots.set(e.year,[...(dots.get(e.year)||[]),e]);return {p,dots,...lifeYears(p)}}).map(r=>({...r,from:r.born||r.died||(r.dots.size?Math.min(...r.dots.keys()):null)})).filter(r=>r.from).sort((a,b)=>a.from-b.from),now=new Date().getFullYear();
    const min=Math.floor(Math.min(...rows.map(r=>r.from))/50)*50,max=now,W=Math.max(760,host.clientWidth-62),left=14,rowH=24,top=34,x=y=>left+(y-min)/(max-min)*(W-left-230);
    const ticks=[];for(let y=min;y<=max-15;y+=50)ticks.push(`<line class="tl-grid${y%100?'':' century'}" x1="${x(y)}" x2="${x(y)}" y1="${top-8}" y2="${top+rows.length*rowH}"/><text class="tl-tick" x="${x(y)}" y="${top-14}">${y}</text>`);
    const bars=rows.map((r,i)=>{const living=!!r.p.living&&!r.died,a=r.from,b=r.died||(living?now:r.born||Math.max(a,...r.dots.keys())),y=top+i*rowH,x0=x(a),x1=Math.max(x(b),x0+4);
      return `<g class="tl-row ${certainty(r.p)}${state.selected===r.p.id?' selected':''}${distances.has(r.p.id)?'':' aside'}" data-fan="${r.p.id}" tabindex="0" role="button"><title>${esc(r.p.name)} · ${esc(r.p.life)}</title><rect class="tl-hit" x="0" y="${y}" width="${W}" height="${rowH}"/><rect class="tl-bar${r.born&&(r.died||living)?'':' open'}" x="${x0}" y="${y+7}" width="${x1-x0}" height="10" rx="5"/>${[...r.dots].map(([year,es])=>`<circle class="tl-event" cx="${x(year).toFixed(1)}" cy="${y+12}" r="${es.length>1?3.4:2.6}"><title>${esc(es.map(e=>`${e.date} · ${eventTypes[e.type]}: ${e.text}`).join('\n'))}</title></circle>`).join('')}<text x="${x1+8}" y="${y+16}">${esc(r.p.name)} <tspan>${r.born||'?'}–${r.died||(living?'':'?')}</tspan></text></g>`}).join('');
    host.innerHTML=`<div class="alt-head"><h2>${rows[0].from} to today, one line at a time</h2><p>${rows.length} people with a known year, oldest first. ${data.people.length-rows.length} more have no dates yet and are left out.</p><p class="tl-legend">${Object.entries(qualityLabel).map(([k,v])=>`<span class="tl-key ${k}"><i></i>${v}</span>`).join('')}<span class="tl-key dot"><i></i>Dated event (hover to read)</span><span class="tl-key faded"><i></i>Birth or death year missing</span><span class="tl-key grey">Grey name: a relative or lead, not your direct ancestor</span></p></div><div class="tl-wrap"><svg class="timeline" viewBox="0 0 ${W} ${top+rows.length*rowH+10}" width="${W}">${ticks.join('')}${bars}</svg></div>`;
    
  }
  host.querySelectorAll('[data-fan]').forEach(el=>{const go=()=>{if(el.dataset.key)state.selectedKey=el.dataset.key;openPerson(el.dataset.fan)};el.onclick=go;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}}});
}
function exportArchive(){const payload={...archiveForExport(data,documents,state.notes,redactions),exportedAt:new Date().toISOString(),attachmentNote:'User-added document files stay in this browser. Open each added attachment to save its bytes separately.'};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='family-atlas-research.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Research and notes exported. Added document files stay on this device.')}
function exportIfReviewed(action){
  if(redactionsNeedReview){toast('Publication redactions need review before exporting.');return;}
  action();
}
let toastTimer;function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500)}
start().catch(error=>{$('#app').innerHTML=`<main class="startup-error"><h1>We couldn’t open the archive.</h1><p>${esc(error.message)}</p><p>Start the app with <code>npm start</code>, then open the local address it prints.</p><button id="retry-start">Try again</button></main>`;document.getElementById('retry-start').onclick=()=>location.reload();console.error(error)});
