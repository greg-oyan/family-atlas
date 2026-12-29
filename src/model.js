export function indexFamily(data) {
  const people = new Map(data.people.map(person => [person.id, person]));
  const children = new Map(data.people.map(person => [person.id, []]));
  for (const person of data.people) for (const parent of person.parents) {
    if (!people.has(parent)) throw new Error(`Unknown parent ${parent} on ${person.id}`);
    children.get(parent).push(person.id);
  }
  return { people, children, couples: data.couples, sources: data.sources };
}

export function validateFamily(data) {
  if (!data || !Array.isArray(data.people) || typeof data.sources !== 'object') throw new Error('Invalid family data');
  if (new Set(data.people.map(p => p.id)).size !== data.people.length) throw new Error('Duplicate person IDs');
  const index = indexFamily(data);
  for (const p of data.people) if (p.facts?.highlight!==undefined&&(typeof p.facts.highlight!=='string'||!p.facts.highlight.trim()||!p.sources.length)) throw new Error(`Highlight for ${p.id} needs text and a source`);
  for (const p of data.people) for (const place of p.facts?.places||[]) if (!data.places?.[place.name]) throw new Error(`Unknown place ${place.name} for ${p.id}`);
  const complete = new Set(), active = new Set();
  function visit(id) {
    if (active.has(id)) throw new Error(`Ancestry cycle at ${id}`);
    if (complete.has(id)) return;
    active.add(id);
    for (const parent of index.people.get(id).parents) visit(parent);
    active.delete(id); complete.add(id);
  }
  for (const person of data.people) {
    if (!evidenceGrades.includes(person.evidence)) throw new Error(`Person ${person.id} needs an evidence grade`);
    // Living people are public here: no dates and no birthplace.
    for (const e of person.events||[]) {
      if (!eventTypes[e.type] || !e.text || !e.sources?.length) throw new Error(`Event on ${person.id} needs a known type, text and a source`);
      for (const sid of e.sources) if (!person.sources.includes(sid)) throw new Error(`Event on ${person.id} cites ${sid}, which is not one of that person's sources`);
      if (e.place && !data.places?.[e.place]) throw new Error(`Event on ${person.id} names an unlocated place: ${e.place}`);
    }
    if (person.living && person.events?.length) throw new Error(`Living person ${person.id} must not carry events`);
    if (person.living && (/\d/.test(person.life) || person.facts?.places?.some(x=>x.kind==='born'))) throw new Error(`Living person ${person.id} must not carry dates or a birthplace`);
    visit(person.id);
    for (const source of person.sources||[]) if (!data.sources[source]) throw new Error(`Missing source ${source}`);
  }
  for (const story of data.stories||[]) {
    if (!story.id || !story.title || !story.chapters?.length) throw new Error('A story needs an id, a title and chapters');
    for (const id of story.people||[]) { const p=index.people.get(id); if (!p) throw new Error(`Story ${story.id} names unknown person ${id}`); if (p.living) throw new Error(`Story ${story.id} must not feature living person ${id}`); }
    for (const chapter of story.chapters) for (const para of chapter.paragraphs) for (const s of para) {
      if (!s.text || !s.sources?.length) throw new Error(`Every sentence in story ${story.id} needs a source`);
      for (const sid of s.sources) if (!data.sources[sid]) throw new Error(`Story ${story.id} cites unknown source ${sid}`);
    }
  }
  return index;
}

function livingResearchFilter(people) {
  const living=people.filter(person=>person.living===true);
  const ids=new Set(living.map(person=>person.id));
  const words=text=>text.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
  const names=living.flatMap(person=>{
    const parts=words(person.name);
    return (parts.length>2?[parts,parts.slice(0,2)]:[parts]).filter(name=>name.length>1).map(name=>' '+name.join(' ')+' ');
  });
  const referencesLiving=value=>{
    if (typeof value==='string') {
      if (ids.has(value)||(value.match(/[\p{L}\p{N}_-]+/gu)||[]).some(token=>ids.has(token))) return true;
      const text=' '+words(value).join(' ')+' ';
      return names.some(name=>text.includes(name));
    }
    return value!==null&&typeof value==='object'&&Object.entries(value).some(([key,entry])=>ids.has(key)||referencesLiving(entry));
  };
  return entries=>Array.isArray(entries)
    ? entries.filter(entry=>!referencesLiving(entry))
    : Object.fromEntries(Object.entries(entries).filter(([key,entry])=>!ids.has(key)&&!referencesLiving(entry)));
}

function publicationLivingIds(data, candidates) {
  const knownIds=new Set(data.people.map(person=>person.id));
  if (!Array.isArray(candidates)||candidates.some(id=>!knownIds.has(id))) {
    throw new Error('Invalid publication living profile IDs');
  }
  return new Set([...candidates,...data.people.filter(person=>person.living===true).map(person=>person.id)]);
}

function redactionFields(data, redactions) {
  const people=new Map(data.people.map(person=>[person.id,person]));
  return Object.entries(redactions).flatMap(([section, records])=>
    Object.entries(records).flatMap(([id, fields])=>Object.entries(fields).map(([field, entry])=>{
      const record=section==='people'?people.get(id):section==='dataset'&&id==='family'?data:data[section]?.[id];
      const keys=field.split('.'), key=keys.pop();
      const target=keys.reduce((value, part)=>value?.[part],record);
      const path=`${section}.${id}.${field}`;
      if (typeof target?.[key]!=='string'||!/^[a-f0-9]{64}$/.test(entry?.sha256)||
        !(typeof entry.value==='string'||(section==='sources'&&field==='url'&&entry.value===null))) {
        throw new Error(`Invalid publication redaction: ${path}`);
      }
      return {target,key,path,...entry};
    })));
}

export async function verifyPublishRedactions(data, {treatAsLiving=[],...redactions}) {
  publicationLivingIds(data,treatAsLiving);
  const encoder=new TextEncoder();
  await Promise.all(redactionFields(data,redactions).map(async ({target,key,path,sha256})=>{
    const hash=await globalThis.crypto.subtle.digest('SHA-256',encoder.encode(target[key]));
    const digest=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
    if (digest!==sha256) throw new Error(`Publication redaction must be reviewed: ${path}`);
  }));
}

export function sanitizeFamily(data, documents=data.documents||[], {treatAsLiving=[],...redactions}={}) {
  const livingIds=publicationLivingIds(data,treatAsLiving);
  if (Object.keys(redactions).length) {
    data=structuredClone(data);
    for (const {target,key,value} of redactionFields(data,redactions)) {
      if (value===null) delete target[key];
      else target[key]=value;
    }
  }
  const livingSources=new Set(), otherSources=new Set(documents.map(doc=>doc.sourceId));
  const people=data.people.map(person=>{
    if (!livingIds.has(person.id)) {
      for (const sid of person.sources||[]) otherSources.add(sid);
      for (const event of person.events||[]) for (const sid of event.sources||[]) otherSources.add(sid);
      return person;
    }
    const {id,name,branch,evidence,parents,sex,sources,events}=person;
    for (const sid of sources||[]) livingSources.add(sid);
    for (const event of events||[]) for (const sid of event.sources||[]) livingSources.add(sid);
    return {id,name,life:'Living',branch,evidence,parents,living:true,...(sex===undefined?{}:{sex})};
  });
  for (const story of data.stories||[]) for (const chapter of story.chapters) for (const paragraph of chapter.paragraphs) {
    for (const sentence of paragraph) for (const sid of sentence.sources) otherSources.add(sid);
  }
  const sources=Object.fromEntries(Object.entries(data.sources).filter(([sid])=>!livingSources.has(sid)||otherSources.has(sid)));
  const publicResearch=livingResearchFilter(people);
  return {...data,people,sources,
    ...(data.tasks&&{tasks:publicResearch(data.tasks)}),
    ...(data.research&&{research:publicResearch(data.research)}),
  };
}

export function archiveForExport(data, documents, notes, redactions) {
  const published=sanitizeFamily(data,documents,redactions);
  const livingIds=new Set(published.people.filter(person=>person.living===true).map(person=>person.id));
  const personalNotes=Object.fromEntries(Object.entries(notes).filter(([id])=>!livingIds.has(id)));
  return {...published,documents,personalNotes};
}

export const evidenceGrades=['record','supported','provisional','tentative'];
// The grade is stored on each person as `evidence`; `status` is only the human-readable description.
export function certainty(person) { return person.evidence; }

const edgeOverrides = new Map([
  ['GREG:TMO','supported'],['GREG:JULIE','supported'],['JULIE:THJ','supported'],['JULIE:MAH','supported'],
  ['TMO:DOUG','supported'],['TMO:GRACE','supported'],['THJ:TBJ','supported'],['THJ:KMK','supported'],
  ['TBJ:TBEJ','supported'],['TBJ:ELLA','supported'],
  ['GRACE:CARL','supported'],['GRACE:IDA','supported'],['SUSAN:TBJ','tentative'],['SUSAN:KMK','tentative'],
  ['STACIA:TBJ','provisional'],['STACIA:KMK','provisional'],['MAH:HOOD','supported'],['MAH:DUNCAN','supported'],
  ['ARTHUR:CHRISTOFFER','record'],['ARTHUR:RAGNHILD','record'],
  ['CHRISTOFFER:OLEK','record'],['CHRISTOFFER:ANNEOIAN','record'],['RAGNHILD:BONSAK','record'],['RAGNHILD:KARENP','record'],['OLEK:KPMAELA','record'],['OLEK:MARITHAMMER','record'],
  ['ANNEOIAN:KJELBERG','record'],['ANNEOIAN:SIGRIDHOFSTAD','record'],['KJELBERG:BAARDYDSTI','record'],['KJELBERG:ANNEKJ','record'],
  ['DOUG:ARTHUR','supported'],['JOHNR:JOHNRSR','provisional'],['JOHNR:DOROTHEA','tentative'],['NEWMAN:JOHNCARD','tentative'],['NEWMAN:SARAHCOLLINS','tentative'],
  ['IDA:JOHNR','supported'],['ERALPH:TRALPH','record'],['ERALPH:EBURROUGHS','record'],['FDUNCAN:BDUNCAN','record'],['RALPHDUNCAN:FDUNCAN','record'],['RALPHDUNCAN:ERALPH','record'],['TBEJ:WILLIAMS','record'],['TBEJ:LUISA','record'],['LUISA:GIL','record'],['LUISA:JOSEFA','record'],
  ['PETER30:MATTHEW','record'],['PETER30:PATIENCE','record'],['WILLIAM69:BENJAMIN','record'],['WILLIAM69:ANNADDIS','record'],
  ['EBROWN0:TBROWN','record'],['JSTRICK:TSTRICK','record'],['JSTRICK:ESHEPARD','record'],['HGOODENOW:EGOODENOW','record'],
  ['BENJAMIN:JONATHAN','record'],['BENJAMIN:LUCRETIA','record'],['JONATHAN:ELDERWM','record'],['EBROWN:EBROWN0','supported']
]);
export function edgeCertainty(child, parent) { return edgeOverrides.get(`${child}:${parent}`) || 'provisional'; }

const linkRank={record:3,supported:2,provisional:1,tentative:0};
// A link is graded by the evidence for that one parent-child step; a candidate parent is never better than tentative.
export function linkGrade(index, child, parent) {
  const grade=edgeCertainty(child,parent), person=index.people.get(parent);
  return person&&certainty(person)==='tentative'&&linkRank[grade]>0?'tentative':grade;
}
// Confidence that `id` is an ancestor of `root`: the chain of links between them, judged by its weakest link.
// No probabilities are invented; the result is a count of links by evidence grade. Returns null if not an ancestor.
export function relationshipConfidence(index, id, root='GREG') {
  let best=null;
  (function walk(at,links,seen){
    if (at===id) { const floor=Math.min(...links.map(l=>linkRank[l.grade]),3); if(!best||floor>best.floor||(floor===best.floor&&links.length<best.links.length)) best={floor,links}; return; }
    for (const parent of index.people.get(at)?.parents||[]) if(!seen.has(parent)) walk(parent,[...links,{child:at,parent,grade:linkGrade(index,at,parent)}],new Set([...seen,parent]));
  })(root,[],new Set([root]));
  if (!best) return null;
  const counts={record:0,supported:0,provisional:0,tentative:0};
  for (const l of best.links) counts[l.grade]++;
  const level=best.floor>=2?'documented':best.floor===1?'compiled':'candidate';
  const weakest=best.links.find(l=>linkRank[l.grade]===best.floor)||null;
  return {level,links:best.links,counts,weakest:best.floor<2?weakest:null,firmUntil:best.links.findIndex(l=>linkRank[l.grade]<2)};
}

// Every layout key above `key` whose person has parents: expanding all of them opens the whole line.
export function branchKeys(index, id, key, path=new Set()) {
  const person=index.people.get(id);
  if (!person?.parents.length || path.has(id)) return [];
  const next=new Set([...path,id]);
  return [key,...person.parents.flatMap((parent,i)=>branchKeys(index,parent,`${key}.${i}`,next))];
}

export function ancestorDistances(index, root='GREG') {
  const distances = new Map(); const queue = [[root, 0]];
  while (queue.length) {
    const [id, distance] = queue.shift();
    if (distances.has(id) && distances.get(id) <= distance) continue;
    distances.set(id, distance);
    for (const parent of index.people.get(id)?.parents || []) queue.push([parent, distance + 1]);
  }
  return distances;
}

export function relationshipLabel(id, distances) {
  const known={GREG:'You',JULIE:'Mother',TMO:'Father',THJ:'Maternal grandfather',MAH:'Maternal grandmother',DOUG:'Paternal grandfather',GRACE:'Paternal grandmother',STACIA:'Grandfather’s sister · likely record match',JOAN:'Grandfather’s sister',SUSAN:'Possible infant sister of grandfather',DRDUNCAN:'Possible cousin of Marilyn · unlinked',RALPHDUNCAN:'Great-grandmother’s brother'};
  if (known[id]) return known[id];
  const distance = distances.get(id);
  if (distance === undefined) return 'Extended family / research lead';
  if (distance === 3) return 'Great-grandparent';
  return `${distance - 2}× great-grandparent · working lineage`;
}

export function relativesOf(id, index) {
  const person=index.people.get(id);
  const siblings=[...new Set(person.parents.flatMap(parent=>index.children.get(parent)))].filter(other=>other!==id);
  const spouses=index.couples.filter(c=>c[0]===id||c[1]===id).map(c=>({id:c[0]===id?c[1]:c[0],note:c[2]}));
  return { parents:person.parents, children:index.children.get(id), siblings, spouses };
}

// A compact pedigree: real branches receive only the width they need. The same
// ancestor may occur at two positions; each occurrence keeps one canonical ID.
export function countAncestors(index, id, seen=new Set()) {
  for (const parent of index.people.get(id)?.parents || []) if (!seen.has(parent)) { seen.add(parent); countAncestors(index, parent, seen); }
  return seen.size;
}

// Keys are dotted paths from the root ("GREG.1.0"), so a node's line of descent is every prefix of its key.
export function lineageKeys(key) {
  const parts=key.split('.');
  return parts.map((_,i)=>parts.slice(0,i+1).join('.'));
}

export function layoutAncestors(index, root, maxDepth=3, collapsed=new Set(), expanded=new Set()) {
  if (!index.people.has(root)) throw new Error(`Unknown root ${root}`);
  const cardWidth=176, cardHeight=104, horizontalGap=12, verticalGap=58;
  const nodes=[], edges=[], step=cardWidth+horizontalGap, coupleGap=26;
  // Tidy layout: each subtree is packed against its sibling along their per-generation outlines,
  // so the width follows the widest generation instead of the number of end-of-line ancestors.
  function visit(id,depth,key,line,path) {
    if (path.has(id)) throw new Error(`Ancestry cycle at ${id}`);
    const person=index.people.get(id);
    const open=!collapsed.has(key)&&!collapsed.has(id)&&(depth<maxDepth||expanded.has(key));
    const parents=open?person.parents:[];
    const subs=parents.map((parent,i)=>visit(parent,depth+1,`${key}.${i}`,depth===0?(i===0?'paternal':'maternal'):line,new Set([...path,id])));
    const node={id,key,x:0,y:-depth*(cardHeight+verticalGap),depth,line,hasMore:person.parents.length>0&&!open};
    nodes.push(node);
    let all=[node], left=[], right=[];
    if (subs.length) {
      const [a,b]=subs;
      if (b) {
        let shift=-Infinity;
        // A couple sits tight; the couples above them stand apart so pairs read as pairs.
        for (let i=0;i<Math.min(a.right.length,b.left.length);i++) shift=Math.max(shift,a.right[i]-b.left[i]+step+(i?coupleGap:0));
        for (const n of b.all) n.x+=shift;
        b.left=b.left.map(x=>x+shift); b.right=b.right.map(x=>x+shift);
      }
      node.x=subs.reduce((sum,s)=>sum+s.node.x,0)/subs.length;
      for (let i=0;i<Math.max(...subs.map(s=>s.left.length));i++) {
        left.push(Math.min(...subs.filter(s=>i<s.left.length).map(s=>s.left[i])));
        right.push(Math.max(...subs.filter(s=>i<s.right.length).map(s=>s.right[i])));
      }
      for (const s of subs) {all=all.concat(s.all); edges.push({child:node,parent:s.node,certainty:edgeCertainty(id,s.node.id)});}
    }
    return {node,all,left:[node.x,...left],right:[node.x,...right]};
  }
  visit(root,0,root,'root',new Set());
  const minX=Math.min(...nodes.map(n=>n.x)), minY=Math.min(...nodes.map(n=>n.y));
  for (const node of nodes) {node.x-=minX;node.y-=minY;}
  return {nodes,edges,cardWidth,cardHeight,rowHeight:cardHeight+verticalGap,width:Math.max(...nodes.map(n=>n.x))+cardWidth,height:Math.max(...nodes.map(n=>n.y))+cardHeight};
}

export function searchPeople(people, query) {
  const terms=query.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return people;
  return people.map(p=>({p,text:`${p.name} ${p.life} ${p.branch} ${p.note||''}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()})).filter(({text})=>terms.every(term=>text.includes(term))).sort((a,b)=>Number(b.p.name.toLowerCase().includes(query.toLowerCase()))-Number(a.p.name.toLowerCase().includes(query.toLowerCase()))).map(({p})=>p);
}

export function safeExternalUrl(value) {
  try { const url=new URL(value); return ['https:','http:'].includes(url.protocol)?url.href:null; } catch { return null; }
}

export function fitCamera(layout,width,height,padding=65) {
  const scale=Math.min(1.08,Math.max(0.05,Math.min((width-padding*2)/layout.width,(height-padding*2)/layout.height)));
  return {x:(width-layout.width*scale)/2,y:(height-layout.height*scale)/2,scale};
}

// Reads only the years the text states outright. Bounds ("by 1828"), candidates and reports are left out.
export function lifeYears(person) {
  const years=text=>(text.match(/\b(1[4-9]\d\d|20\d\d)\b/g)||[]).map(Number);
  const bound=text=>/\b(by|before|bef|after|aft)\b|candidate|reported|unknown|unconfirmed|unproved/i.test(text);
  const halves=person.life.split(/\s+[–—]\s+/);
  if (halves.length===2) {
    const [a,b]=halves.map(h=>h.split(';')[0]);
    return {born:bound(a)?null:years(a)[0]??null,died:bound(b)?null:years(b).at(-1)??null};
  }
  let born=null,died=null;
  for (const clause of person.life.split(';')) {
    if (bound(clause)) continue;
    const found=years(clause); if (!found.length) continue;
    if (/died|deceased|buried|death/i.test(clause)) died??=found.at(-1);
    else born??=found[0];
  }
  return {born,died};
}

// Binary ancestor slots: slot s of generation g has parents 2s and 2s+1 in generation g+1.
export function fanSlots(index, root, generations=6) {
  const slots=[];
  function visit(id,depth,slot,key) {
    slots.push({id,depth,slot,key});
    if (depth>=generations) return;
    const parents=id?index.people.get(id).parents:[];
    for (let i=0;i<2;i++) visit(parents[i]||null,depth+1,slot*2+i,parents[i]?`${key}.${i}`:null);
  }
  visit(root,0,0,root);
  const known=Array.from({length:generations+1},(_,g)=>slots.filter(s=>s.depth===g&&s.id).length);
  return {slots,known,generations};
}

// "c.1814", "Bapt. 17 Jun 1792", "after 1900", "Oct 1844" -> a GEDCOM date such as "ABT 1814" or "17 JUN 1792".
export function gedcomDate(text) {
  const t=String(text||'').split(';')[0], m=t.match(/(?:(\d{1,2})\s+)?(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+)?(1[4-9]\d\d|20\d\d)/i);
  if (!m) return null;
  const q=/\b(before|bef|by)\b/i.test(t)?'BEF ':/\b(after|aft)\b/i.test(t)?'AFT ':/\bc\.|about|\?|possibly|candidate/i.test(t)?'ABT ':'';
  return q+[m[2]?m[1]:null,m[2]?.toUpperCase(),m[3]].filter(Boolean).join(' ');
}
// Marriages stay on the person as a typed event: the tree stores them per spouse, each with its own sources.
const gedcomEventTags={residence:'RESI',education:'EDUC',property:'PROP'};
export function toGedcom(data, documents, redactions) {
  data=sanitizeFamily(data,documents,redactions);
  const ref=id=>`@I${id}@`, lines=['0 HEAD','1 SOUR FamilyAtlas','1 GEDC','2 VERS 5.5.1','2 FORM LINEAGE-LINKED','1 CHAR UTF-8','1 SUBM @SUBM1@','0 @SUBM1@ SUBM','1 NAME Family Atlas'];
  const families=new Map();
  const family=(a,b)=>{const key=[a||'',b||''].join('+');if(!families.has(key))families.set(key,{id:`@F${families.size+1}@`,a,b,children:[]});return families.get(key);};
  for (const [a,b] of data.couples) family(a,b);
  for (const p of data.people) if (p.parents.length) {
    const [a,b]=p.parents; const existing=[...families.values()].find(f=>(f.a===a&&f.b===b)||(f.a===b&&f.b===a));
    (existing||family(a,b)).children.push(p.id);
  }
  const clean=text=>String(text).replace(/\s+/g,' ').trim(), byId=new Map(data.people.map(p=>[p.id,p]));
  const sourceIds=Object.keys(data.sources), sref=id=>`@S${sourceIds.indexOf(id)+1}@`;
  const addFamilyLinks=id=>{
    for (const f of families.values()) {
      if (f.a===id||f.b===id) lines.push(`1 FAMS ${f.id}`);
      if (f.children.includes(id)) lines.push(`1 FAMC ${f.id}`);
    }
  };
  // Long text is carried on CONC lines so nothing is cut off.
  const long=(level,tag,text)=>{const t=clean(text),out=[`${level} ${tag} ${t.slice(0,200)}`];for(let i=200;i<t.length;i+=200)out.push(`${level+1} CONC ${t.slice(i,i+200)}`);return out;};
  for (const p of data.people) {
    // Display names carry aliases and research remarks; keep the given/surname split conservative.
    const full=clean(p.name).split(/ — |, | of /)[0].replace(/\[.*?\]/g,'').replace(/\s*\/\s*/g,' or ');
    const suffix=(full.match(/ (Sr\.|Jr\.)$/)||[])[1], parts=clean(full.replace(/ (Sr\.|Jr\.)$/,'')).split(' '), {born,died}=lifeYears(p);
    lines.push(`0 ${ref(p.id)} INDI`,`1 NAME ${parts.slice(0,-1).join(' ')} /${parts.at(-1)}/${suffix?' '+suffix:''}`);
    if (p.living===true) {
      addFamilyLinks(p.id);
      continue;
    }
    if (clean(p.name)!==parts.join(' ')) lines.push(`1 NOTE Name as recorded: ${clean(p.name)}`);
    const halves=p.life.split(/\s+[–—]\s+/), places=k=>(p.facts?.places||[]).filter(x=>x.kind===k).map(x=>x.name);
    const bapt=/^\s*bapt/i.test(p.life), buried=/[–—]\s*buried/i.test(p.life);
    // A recorded vital event (e.g. from a death certificate) fills gaps in the lifespan-derived one and carries its text and sources.
    const vitalTypes={BIRT:'birth',BAPM:'baptism',DEAT:'death',BURI:'burial'};
    const event=(tag,date,place)=>{
      const e=(p.events||[]).find(x=>x.type===vitalTypes[tag]);
      date=date||(e&&gedcomDate(e.date))||null; place=place||e?.place||null;
      if(!date&&!place&&!e)return;
      lines.push(`1 ${tag}`);if(date)lines.push(`2 DATE ${date}`);if(place)lines.push(`2 PLAC ${place}`);
      if(e){lines.push(...long(2,'NOTE',e.text));for(const sid of e.sources)lines.push(`2 SOUR ${sref(sid)}`);}
    };
    const bornDate=born?gedcomDate(halves[0])||String(born):null, diedDate=died?gedcomDate(halves.length===2?halves[1]:p.life)||String(died):null;
    if (bapt) {event('BIRT',null,places('born')[0]);event('BAPM',bornDate);} else {event('BIRT',bornDate,places('born')[0]);event('BAPM',null);}
    if (buried) {event('DEAT',null,places('died')[0]);event('BURI',diedDate,places('buried')[0]);} else {event('DEAT',diedDate,places('died')[0]);event('BURI',null,places('buried')[0]);}
    for (const place of places('lived')) event('RESI',null,place);
    for (const e of p.events||[]) {
      if (['birth','baptism','death','burial'].includes(e.type)) continue; // already written from the lifespan above
      const tag=gedcomEventTags[e.type], date=gedcomDate(e.date);
      lines.push(tag?`1 ${tag}`:'1 EVEN',...(tag?[]:[`2 TYPE ${eventTypes[e.type]}`]));
      if (date) lines.push(`2 DATE ${date}`);
      if (e.place) lines.push(`2 PLAC ${e.place}`);
      lines.push(...long(2,'NOTE',e.date&&!date?`${e.date}: ${e.text}`:e.text));
      for (const sid of e.sources) lines.push(`2 SOUR ${sref(sid)}`);
    }
    for (const o of p.facts?.occupations||[]) lines.push(`1 OCCU ${clean(o.label)}`);
    lines.push(...long(1,'NOTE',`Evidence: ${p.status}. ${p.note}`));
    for (const s of p.sources||[]) lines.push(`1 SOUR ${sref(s)}`);
    addFamilyLinks(p.id);
  }
  for (const f of families.values()) {
    lines.push(`0 ${f.id} FAM`);
    if (f.a) lines.push(`1 ${!f.b&&byId.get(f.a)?.sex==='F'?'WIFE':'HUSB'} ${ref(f.a)}`);
    if (f.b) lines.push(`1 WIFE ${ref(f.b)}`);
    for (const child of f.children) lines.push(`1 CHIL ${ref(child)}`);
  }
  for (const id of sourceIds) {
    const s=data.sources[id];
    lines.push(`0 ${sref(id)} SOUR`,...long(1,'TITL',s.title));
    if (s.url) lines.push(...long(1,'PUBL',s.url));
    lines.push(...long(1,'NOTE',`${s.type}. ${s.note||''}`));
  }
  lines.push('0 TRLR');
  return lines.join('\n')+'\n';
}

const mentionTypes=/newspaper|yearbook|book|magazine|court|journal|directory|history/i;
// Aggregates for the Stats page. Lifespans use only people with an exact birth and death year.
// Approximate lives ("c.1697", "1797?", "about", "bapt.") are left out so an estimate is never averaged as a fact.
export function exactLife(p) {
  if(/\?|\bc\.|about|bapt|buried|possibly|memorial dates/i.test(p.life))return null;const y=lifeYears(p);if(!y.born||!y.died||y.died<y.born)return null;
    // With a full date on both sides, a death before that year's birthday counts one year less.
    const day=t=>{const d=t.match(/(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4}/);return d?'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(d[2])/3*100+Number(d[1]):null};
    const [a,b]=p.life.split(/\s+[–—]\s+/).map(day);
    return {...y,age:y.died-y.born-(a!=null&&b!=null&&b<a?1:0)}}

export function familyStats(data) {
  const surname=p=>/\[|unknown|—/.test(p.name)?null:(p.name.replace(/“[^”]*”|\([^)]*\)/g,' ').replace(/\b(Sr|Jr)\.?$/,'').trim().split(/\s+/).pop()||'').replace(/[^\p{L}’-]/gu,'');
  const exact=exactLife;
  const group=(key)=>{const g=new Map();for(const p of data.people){const y=exact(p);if(!y)continue;const k=key(p);if(!k)continue;const e=g.get(k)||{name:k,ages:[]};e.ages.push(y.age);g.set(k,e)}
    return [...g.values()].map(e=>({name:e.name,count:e.ages.length,average:Math.round(e.ages.reduce((a,b)=>a+b,0)/e.ages.length*10)/10,oldest:Math.max(...e.ages)})).sort((a,b)=>b.average-a.average)};
  const tally=(items)=>{const t=new Map();for(const [k,id] of items){const e=t.get(k)||{name:k,people:[]};if(!e.people.includes(id))e.people.push(id);t.set(k,e)}return [...t.values()].sort((a,b)=>b.people.length-a.people.length||a.name.localeCompare(b.name))};
  const lived=data.people.map(p=>({p,y:exact(p)})).filter(({y})=>y).map(({p,y})=>({id:p.id,name:p.name,age:y.age,born:y.born}));
  const facts=p=>p.facts||{};
  return {
    lifespanCount:lived.length,
    averageAge:lived.length?Math.round(lived.reduce((s,l)=>s+l.age,0)/lived.length*10)/10:null,
    longest:[...lived].sort((a,b)=>b.age-a.age).slice(0,5),
    byBranch:group(p=>p.branch),
    bySurname:group(surname).filter(g=>g.count>=2),
    byCentury:group(p=>{const y=exact(p);return y?`${Math.floor(y.born/100)*100}s`:null}).sort((a,b)=>a.name.localeCompare(b.name)),
    occupations:tally(data.people.flatMap(p=>(facts(p).occupations||[]).map(o=>[o.category,p.id]))),
    jobs:data.people.flatMap(p=>(facts(p).occupations||[]).map(o=>({id:p.id,name:p.name,label:o.label,category:o.category}))),
    causes:tally(data.people.filter(p=>facts(p).cause).map(p=>[facts(p).cause.label,p.id])),
    countries:tally(data.people.flatMap(p=>(facts(p).places||[]).map(pl=>[data.places[pl.name].country,p.id]))),
    places:tally(data.people.flatMap(p=>(facts(p).places||[]).map(pl=>[pl.name,p.id]))),
    mentions:data.people.map(p=>({id:p.id,name:p.name,items:(p.sources||[]).filter(s=>mentionTypes.test(data.sources[s]?.type||'')).map(s=>({id:s,title:data.sources[s].title,url:data.sources[s].url,type:data.sources[s].type}))})).filter(m=>m.items.length).sort((a,b)=>b.items.length-a.items.length),
    evidence:tally(data.people.map(p=>[certainty(p),p.id])),
  };
}

// Splits a research note into sentences without breaking on titles, initials or dotted abbreviations such as "U.S.".
export function splitSentences(text) {
  return text.split(/(?<![\s(](?:Capt|Rev|Mrs|Mr|Dr|St|Jr|Sr|Co|Lt|Gen|vol|pp|no|c|bapt|[A-Z])\.)(?<!\.[A-Z]\.)(?<=[.!?][”’)]?)\s+(?=[\p{Lu}“‘(])/u);
}

export const eventTypes={birth:'Born',baptism:'Baptized',marriage:'Married',residence:'Lived',migration:'Moved',work:'Work',office:'Office',education:'Schooling',military:'Service',property:'Property',record:'In the records',family:'Family',death:'Died',burial:'Buried'};
const eventYear=text=>{const m=String(text||'').match(/\b(1[4-9]\d\d|20\d\d)\b/);return m?Number(m[1]):null};
// A person's dated life events: the vital dates from the card plus the events recorded with their own source.
// Birth comes first and death and burial last; everything else runs by year, with undated events after the dated ones.
export function lifeEvents(person) {
  if (person.living) return [];
  const own=(person.events||[]).map(e=>({...e,year:eventYear(e.date)})),has=type=>own.some(e=>e.type===type);
  const place=kind=>person.facts?.places?.find(p=>p.kind===kind)?.name,vital=[];
  const halves=person.life.split(/\s+[–—]\s+/);
  if (halves.length===2) {
    const clean=t=>t.split(';')[0].replace(/\(.*?\)/g,'').replace(/^(born|bapt\.?|baptized|died|buried)\s+/i,'').trim();
    const [a,b]=halves,known=t=>/\d{4}/.test(t)&&!/unknown|unconfirmed|unproved|candidate/i.test(t);
    if (known(a)) { const type=/^bapt/i.test(a.trim())?'baptism':'birth'; if (!has(type)) vital.push({type,date:clean(a),place:type==='birth'?place('born'):undefined,derived:true}); }
    if (known(b)) { const type=/buried/i.test(b)?'burial':'death'; if (!has(type)) vital.push({type,date:clean(b),place:place(type==='death'?'died':'buried'),derived:true}); }
  }
  else for (const clause of person.life.split(';')) {
    // A lifespan written as clauses ("Born 31 Mar 1723; death unknown") still gives a birth or a death.
    const c=clause.trim();
    if (!/\d{4}/.test(c)||/unknown|unconfirmed|unproved|candidate|reported|\b(by|before|bef|after|aft)\b/i.test(c)) continue;
    const type=/^born\b/i.test(c)?'birth':/^bapt/i.test(c)?'baptism':/^died\b/i.test(c)?'death':/^buried\b/i.test(c)?'burial':null;
    if (type&&!has(type)) vital.push({type,date:c.replace(/\(.*?\)/g,'').replace(/^(born|bapt\.?|baptized|died|buried)\s+/i,'').trim(),place:type==='birth'?place('born'):type==='death'?place('died'):type==='burial'?place('buried'):undefined,derived:true});
  }
  const rank=e=>e.type==='birth'?0:e.type==='death'?2:e.type==='burial'?3:1;
  return [...vital.map(e=>({...e,year:eventYear(e.date)})),...own].map((e,i)=>[e,i]).sort(([a,i],[b,j])=>rank(a)-rank(b)||(a.year??Infinity)-(b.year??Infinity)||i-j).map(([e])=>e);
}

// Number a story's sources in order of first citation, so its footnotes read 1, 2, 3 down the page.
export function storyNotes(story) {
  const order=[];
  for (const chapter of story.chapters) for (const para of chapter.paragraphs) for (const s of para) for (const sid of s.sources) if (!order.includes(sid)) order.push(sid);
  return order;
}
