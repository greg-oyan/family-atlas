import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {verifyPublishRedactions} from '../src/model.js';
import {statsHtml} from '../src/insights.js';
import {validateFamily,layoutAncestors,ancestorDistances,relationshipLabel,relativesOf,searchPeople,safeExternalUrl,fitCamera,edgeCertainty,countAncestors,lineageKeys,lifeYears,fanSlots,toGedcom, branchKeys, relationshipConfidence, familyStats, splitSentences, certainty, gedcomDate, lifeEvents, sanitizeFamily, archiveForExport } from '../src/model.js';
const data=JSON.parse(fs.readFileSync(new URL('../data/family.json',import.meta.url),'utf8'));
const redactions=JSON.parse(fs.readFileSync(new URL('../data/publish-redactions.json',import.meta.url),'utf8'));
const index=validateFamily(data);
test('Greg is connected to the supplied parents and all four grandparents',()=>{
  assert.deepEqual(index.people.get('GREG').parents,['TMO','JULIE']);
  assert.deepEqual(index.people.get('JULIE').parents,['THJ','MAH']);
  assert.deepEqual(index.people.get('TMO').parents,['DOUG','GRACE']);
  assert.equal(ancestorDistances(index).get('LUISA'),5);
});
test('every person can be the root of a finite, nonoverlapping tree',()=>{
  for(const person of data.people){
    const tree=layoutAncestors(index,person.id,12);
    assert.equal(tree.nodes.find(n=>n.depth===0).id,person.id);
    for(const node of tree.nodes){assert.ok(Number.isFinite(node.x)&&Number.isFinite(node.y));assert.ok(node.x>=0&&node.y>=0)}
    for(const depth of new Set(tree.nodes.map(n=>n.depth))){
      const row=tree.nodes.filter(n=>n.depth===depth).sort((a,b)=>a.x-b.x);
      for(let i=1;i<row.length;i++)assert.ok(row[i].x-row[i-1].x>=tree.cardWidth,`${person.id} has overlapping nodes ${row[i-1].id}/${row[i].id}`);
    }
    for(const edge of tree.edges){assert.equal(edge.parent.depth,edge.child.depth+1);assert.ok(index.people.get(edge.child.id).parents.includes(edge.parent.id));}
  }
});
test('collapsing an ancestor removes that branch without disconnecting the person',()=>{
  const full=layoutAncestors(index,'GREG',4),collapsed=layoutAncestors(index,'GREG',4,new Set(['THJ']));
  assert.ok(collapsed.nodes.some(n=>n.id==='THJ'));
  assert.ok(!collapsed.nodes.some(n=>n.id==='TBJ'));
  assert.ok(collapsed.nodes.some(n=>n.id==='GRACE'));
  assert.ok(collapsed.nodes.length<full.nodes.length);
});
test('unlinked cousin lead is not silently attached as an ancestor',()=>{
  const distances=ancestorDistances(index);
  assert.ok(!distances.has('DRDUNCAN'));
  assert.match(relationshipLabel('DRDUNCAN',distances),/unlinked/);
  assert.equal(layoutAncestors(index,'DRDUNCAN',12).nodes.length,1);
  assert.equal(edgeCertainty('KMK','HENRY'),'provisional');
  assert.equal(edgeCertainty('SUSAN','KMK'),'tentative');
});
test('family connections include spouses, children, and candidate siblings',()=>{
  const family=relativesOf('THJ',index);
  assert.ok(family.spouses.some(p=>p.id==='MAH'));
  assert.ok(family.children.includes('JULIE'));
  assert.ok(family.siblings.includes('SUSAN'));
});
test('search supports accents, multiple terms, places, and story text',()=>{
  assert.ok(searchPeople(data.people,'Damaso Soto').some(p=>p.id==='DAMASO'));
  assert.ok(searchPeople(data.people,'Gamma Phi Beta').some(p=>p.id==='JULIE'));
  assert.ok(searchPeople(data.people,'signed passport').some(p=>p.id==='TBEJ'));
  assert.equal(searchPeople(data.people,'zzzz-no-person').length,0);
});
test('invalid and cyclic imported data fails before rendering',()=>{
  const broken=structuredClone(data);broken.people[0].parents=['missing'];assert.throws(()=>validateFamily(broken),/Unknown parent/);
  const cycle=structuredClone(data);cycle.people.find(p=>p.id==='THJ').parents=['GREG'];assert.throws(()=>validateFamily(cycle),/cycle/);
});
test('external source links reject executable and malformed URLs',()=>{
  assert.equal(safeExternalUrl('javascript:alert(1)'),null);
  assert.equal(safeExternalUrl('data:text/html,hello'),null);
  assert.equal(safeExternalUrl('not a url'),null);
  assert.equal(safeExternalUrl('https://example.com/record'),'https://example.com/record');
});
test('fit keeps the full tree inside desktop and mobile canvases',()=>{
  const tree=layoutAncestors(index,'GREG',3);
  for(const [width,height] of [[1200,640],[390,450]]){
    const camera=fitCamera(tree,width,height,25);
    assert.ok(camera.x>=0&&camera.y>=0);
    assert.ok(camera.x+tree.width*camera.scale<=width);
    assert.ok(camera.y+tree.height*camera.scale<=height);
  }
});
test('document manifest has valid source and person associations',()=>{
  const docs=JSON.parse(fs.readFileSync(new URL('../data/documents.json',import.meta.url),'utf8'));
  for(const doc of docs){assert.ok(index.people.has(doc.personId));assert.ok(data.sources[doc.sourceId]);assert.ok(doc.caption);for(const id of doc.people||[]){assert.ok(index.people.has(id));assert.ok(!index.people.get(id).living)}for(const h of doc.highlights||[]){assert.ok(h.label);assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=1&&h.y+h.h<=1)}if(doc.transcript)assert.ok(doc.credit,`${doc.id} needs an image credit`);}
});

test('branches expand in place beyond the default depth without re-rooting',()=>{
  const base=layoutAncestors(index,'GREG',2);
  const ethel=base.nodes.find(n=>n.id==='DOUG');
  assert.equal(ethel.hasMore,true);
  const open=layoutAncestors(index,'GREG',2,new Set(),new Set([ethel.key]));
  assert.equal(open.nodes.find(n=>n.id==='GREG').depth,0);
  assert.ok(open.nodes.some(n=>n.id==='ARTHUR'));
  assert.equal(open.nodes.find(n=>n.id==='ARTHUR').hasMore,true);
  assert.ok(base.nodes.every(n=>open.nodes.some(o=>o.key===n.key)));
  const shut=layoutAncestors(index,'GREG',3,new Set(['GREG.0']));
  assert.ok(!shut.nodes.some(n=>n.id==='DOUG'));
});
test('lineage keys trace a card back to the root and ancestor counts match the full tree',()=>{
  const full=layoutAncestors(index,'GREG',30);
  const elder=full.nodes.find(n=>n.id==='ELDERWM');
  const ids=lineageKeys(elder.key).map(key=>full.nodes.find(n=>n.key===key).id);
  assert.equal(ids[0],'GREG');assert.equal(ids.at(-1),'ELDERWM');assert.ok(ids.includes('PATIENCE'));
  assert.equal(countAncestors(index,'GREG'),new Set(full.nodes.map(n=>n.id)).size-1);
});
test('new research keeps evidence levels distinct',()=>{
  assert.deepEqual(index.people.get('ARTHUR').parents,['CHRISTOFFER','RAGNHILD']);
  assert.equal(edgeCertainty('ARTHUR','CHRISTOFFER'),'record');
  // The Norwich town record names William among Benjamin's children; nothing read names Betsey's or the younger Peter's parents.
  assert.equal(edgeCertainty('WILLIAM69','BENJAMIN'),'record');
  assert.equal(edgeCertainty('PETER30','MATTHEW'),'record');
  assert.equal(edgeCertainty('JSTRICK','TSTRICK'),'record');
  assert.equal(edgeCertainty('EBROWN0','TBROWN'),'record');
  assert.equal(edgeCertainty('HGOODENOW','EGOODENOW'),'record');
  assert.equal(edgeCertainty('BENJAMIN','JONATHAN'),'record');
  assert.equal(edgeCertainty('JONATHAN','ELDERWM'),'record');
  assert.equal(edgeCertainty('JONATHAN','MARYB'),'provisional');
  assert.equal(edgeCertainty('EBROWN','EBROWN0'),'supported');
  assert.equal(edgeCertainty('EBROWN','APENDLETON'),'provisional');
  assert.equal(edgeCertainty('PHEBE','EBROWN'),'provisional');
  assert.equal(edgeCertainty('APENDLETON','HGOODENOW'),'provisional');
  assert.equal(edgeCertainty('EBROWN0','MNEWHALL'),'provisional');
  assert.equal(edgeCertainty('BETSEY','PETER53'),'provisional');
  assert.equal(edgeCertainty('PETER53','PETER30'),'provisional');
  assert.equal(edgeCertainty('NEWMAN','JOHNCARD'),'tentative');
  // The Iowa Henry George Kranz is a compiled match for Katherine's father, not a proved one.
  assert.equal(edgeCertainty('KMK','HENRY'),'provisional');
  assert.deepEqual(index.people.get('OLEK').parents,['KPMAELA','MARITHAMMER']);
  assert.equal(relationshipConfidence(index,'BESSE').level,'compiled');
});

test('Hood and Duncan parents are attached while the FDR physician lead stays unlinked',()=>{
  const distances=ancestorDistances(index);
  assert.deepEqual(index.people.get('MAH').parents,['HOOD','DUNCAN']);
  assert.equal(index.people.get('HOOD').name,'Douglas James Hood');
  assert.equal(index.people.get('DUNCAN').name,'Victoria Elizabeth Duncan Hood');
  assert.equal(edgeCertainty('MAH','DUNCAN'),'supported');
  assert.equal(edgeCertainty('DUNCAN','FDUNCAN'),'provisional');
  assert.equal(distances.get('GBURROUGHS'),6);
  assert.ok(!distances.has('RALPHDUNCAN'));
  assert.deepEqual(index.people.get('DRDUNCAN').parents,[]);
});
test('life years are read from free-text dates',()=>{
  assert.deepEqual(lifeYears({life:'24 May 1897 – 16 Mar 1983'}),{born:1897,died:1983});
  assert.deepEqual(lifeYears({life:'Died 1590'}),{born:null,died:1590});
  assert.deepEqual(lifeYears({life:'Dates unknown'}),{born:null,died:null});
  assert.deepEqual(lifeYears({life:'Born 1954 • North Dakota'}),{born:1954,died:null});
  assert.deepEqual(lifeYears({life:'Born c.1765–1767 – buried 25 Dec 1803'}),{born:1765,died:1803});
  assert.deepEqual(lifeYears({life:'Dates unknown; deceased by Nov 1828'}),{born:null,died:null});
  assert.deepEqual(lifeYears({life:'Born c.1801?; died by 1850; reported 1839'}),{born:1801,died:null});
  assert.deepEqual(lifeYears({life:'Dates unconfirmed; candidate 1903–1981'}),{born:null,died:null});
  assert.deepEqual(lifeYears({life:'Died about 1740; birth unproved'}),{born:null,died:1740});
  assert.deepEqual(lifeYears({life:'21 Jul 1933 • living'}),{born:1933,died:null});
  assert.deepEqual(lifeYears({life:'Before 1500 – 1568'}),{born:null,died:1568});
  assert.deepEqual(lifeYears({life:'11 Dec 1669 – after 1722'}),{born:1669,died:null});
});
test('fan slots keep a fixed place for every ancestor, known or not',()=>{
  const fan=fanSlots(index,'GREG',4);
  assert.equal(fan.slots.filter(s=>s.depth===4).length,16);
  assert.deepEqual(fan.known.slice(0,3),[1,2,4]);
  const victoria=fan.slots.find(s=>s.id==='DUNCAN');
  assert.equal(victoria.depth,3);assert.equal(victoria.slot,7);assert.equal(victoria.key,'GREG.1.1.1');
  assert.ok(fan.slots.some(s=>s.id===null));
});
test('GEDCOM export links every person and family',()=>{
  const ged=toGedcom(data);
  assert.match(ged,/^0 HEAD/);assert.match(ged,/0 TRLR\n$/);
  assert.equal(ged.match(/ INDI$/gm).length,data.people.length);
  const fam=ged.split(/^0 /m).find(b=>b.includes('HUSB @IHOOD@'));
  assert.match(fam,/WIFE @IDUNCAN@/);assert.match(fam,/CHIL @IMAH@/);
  assert.match(ged,/1 NAME Victoria Elizabeth Duncan \/Hood\//);
  assert.match(ged,/William \/Addis\/\n(1 NOTE .*\n)?1 BIRT\n2 PLAC Frampton, England\n1 BAPM\n2 DATE 10 JUN 1604/);
  assert.match(ged,/1 SUBM @SUBM1@\n0 @SUBM1@ SUBM/);
  assert.match(ged,/\/Dittmer\/ Sr\./);assert.match(ged,/1 NAME William \/Brewster\/\n1 NOTE Name as recorded: William Brewster of Scrooby/);
});

test('expanding a card opens every generation above it', () => {
  const keys=branchKeys(index,'ETHEL','GREG.0.0.1');
  const layout=layoutAncestors(index,'GREG',3,new Set(),new Set(keys));
  const above=layout.nodes.filter(n=>n.key.startsWith('GREG.0.0.1.'));
  assert.equal(above.length,countAncestors(index,'ETHEL'));
  assert.ok(above.every(n=>!n.hasMore));
  assert.ok(layout.nodes.find(n=>n.key==='GREG.0.0.0').hasMore);
});

test('the full tree packs branches together without overlapping cards', () => {
  const full=layoutAncestors(index,'GREG',20);
  const leaves=full.nodes.filter(n=>!index.people.get(n.id).parents.length).length;
  assert.ok(full.width<leaves*(full.cardWidth+12)*0.6,`width ${full.width}`);
  for (const a of full.nodes) for (const b of full.nodes) if (a!==b&&a.y===b.y) assert.ok(Math.abs(a.x-b.x)>=full.cardWidth+12-1e-6,`${a.id} overlaps ${b.id}`);
});

test('relationship confidence follows the weakest link in the chain', () => {
  const dad=relationshipConfidence(index,'TMO');
  assert.equal(dad.level,'documented'); assert.equal(dad.links.length,1); assert.equal(dad.weakest,null);
  const arthur=relationshipConfidence(index,'CHRISTOFFER');
  assert.equal(arthur.level,'documented'); assert.equal(arthur.links.length,4);
  const far=relationshipConfidence(index,'WBREWSTER_SR')||relationshipConfidence(index,'CALVIN');
  assert.notEqual(far.level,'documented'); assert.ok(far.weakest);
  const kranz=relationshipConfidence(index,'HENRY');
  assert.equal(kranz.level,'compiled'); assert.equal(kranz.weakest.parent,'HENRY'); assert.equal(kranz.firmUntil,3);
  const card=relationshipConfidence(index,'JOHNCARD');
  assert.equal(card.level,'candidate'); assert.equal(card.weakest.parent,'JOHNCARD');
  assert.equal(relationshipConfidence(index,'HAROLD'),null);
});

test('family stats are computed from dated lives and structured facts only', () => {
  const s=familyStats(data);
  assert.ok(s.lifespanCount>60&&s.lifespanCount<data.people.length);
  assert.ok(s.averageAge>40&&s.averageAge<90);
  assert.ok(s.byBranch.every(b=>b.count>0&&b.average>0));
  assert.ok(s.countries.find(c=>c.name==='Norway').people.includes('ARTHUR'));
  assert.ok(s.occupations.find(o=>o.name==='Clergy').people.includes('DOUG'));
  assert.ok(s.causes.every(c=>c.people.every(id=>index.people.get(id).facts.cause.source)));
  assert.ok(s.mentions.find(m=>m.id==='ARTHUR').items.length>=2);
  assert.ok(!s.bySurname.some(g=>['Luisa','Esther'].includes(g.name)));
  assert.equal(s.longest.find(l=>l.id==='GOTT')?.age??86,86);
  assert.equal(relationshipConfidence(index,'JOHNR').level,'documented');
});

test('stats mentions keep citation titles when a URL is omitted, empty or unsafe',()=>{
  const family=structuredClone(data);
  const source=family.sources.kranzclip;
  source.title='Test newspaper citation';
  source.url='https://example.org/citation';
  assert.match(statsHtml(family,index),/<a href="https:\/\/example.org\/citation"[^>]*>Test newspaper citation<\/a>/);
  for (const url of [undefined,'','javascript:void(0)']) {
    if (url===undefined) delete source.url;
    else source.url=url;
    const html=statsHtml(family,index);
    assert.match(html,/Test newspaper citation/);
    assert.doesNotMatch(html,/<a[^>]*>Test newspaper citation<\/a>/);
  }
});

test('GEDCOM keeps burials, lone mothers and plain surnames straight',()=>{
  const ged=toGedcom(data), block=id=>ged.split(/\n(?=0 )/).find(b=>b.startsWith(`0 @I${id}@`));
  assert.match(block('BESSE'),/1 BURI\n2 DATE 18 DEC 1751/); assert.doesNotMatch(block('BESSE'),/1 DEAT/);
  assert.match(block('OLEK'),/1 NAME Ola Kristoffersen \/Mæla\//);
  const fam=ged.split(/\n(?=0 )/).find(b=>/ FAM$/m.test(b.split('\n')[0])&&b.includes('CHIL @IABOOTH@'));
  assert.match(fam,/1 WIFE @IEWILSON@/); assert.doesNotMatch(fam,/HUSB/);
});

test('a couple sits closer together than neighbouring couples',()=>{
  const tree=layoutAncestors(index,'GREG',20), at=key=>tree.nodes.find(n=>n.key===key), step=tree.cardWidth+12;
  for (const row of new Set(tree.nodes.map(n=>n.depth))) {
    const nodes=tree.nodes.filter(n=>n.depth===row).sort((a,b)=>a.x-b.x);
    for (let i=1;i<nodes.length;i++) {
      const spouses=nodes[i-1].key.slice(0,-2)===nodes[i].key.slice(0,-2);
      assert.ok(nodes[i].x-nodes[i-1].x>=(spouses?step:step+26)-0.01,`${nodes[i-1].id} ${nodes[i].id}`);
    }
  }
  assert.equal(at('GREG.1').x-at('GREG.0').x>=step,true);
});

test('the all-generations tree still fits a small laptop window',()=>{
  const tree=layoutAncestors(index,'GREG',20), camera=fitCamera(tree,865,600);
  assert.ok(camera.x>=0&&camera.x+tree.width*camera.scale<=865,`scale ${camera.scale}`);
});
test('highlights are sourced text and the cliff fall sits on the elder Mathew Beckwith',()=>{
  assert.match(index.people.get('MBECKSR').facts.highlight,/cliff/);
  assert.equal(index.people.get('MBECKWITH').facts?.highlight,undefined);
  const bad=structuredClone(data);bad.people.find(p=>p.id==='GREG').facts={highlight:' '};
  assert.throws(()=>validateFamily(bad),/Highlight/);
});

test('no parent is impossibly young or old at a child\'s birth, or long dead',()=>{
  const problems=[];
  for (const child of data.people) {
    const born=lifeYears(child).born; if(!born) continue;
    for (const id of child.parents) {
      const parent=index.people.get(id), y=lifeYears(parent);
      if (y.born&&(born-y.born<13||born-y.born>75)) problems.push(`${parent.name} was ${born-y.born} when ${child.name} was born`);
      if (y.died&&born>y.died+1) problems.push(`${child.name} was born ${born-y.died} years after ${parent.name} died`);
    }
  }
  assert.deepEqual(problems,[]);
});
test('sentence splitting keeps dotted abbreviations whole',()=>{
  assert.deepEqual(splitSentences('Born at Øian. The U.S. Social Security index agrees. Rev. Smith said so.'),['Born at Øian.','The U.S. Social Security index agrees.','Rev. Smith said so.']);
  assert.match(splitSentences(index.people.get('ARTHUR').note)[1],/^The U\.S\. Social Security index/);
});

test('evidence grade is a stored field, not parsed from the status text',()=>{
  assert.equal(certainty(index.people.get('TMO')),'supported'); assert.equal(certainty(index.people.get('DOUG')),'supported');
  assert.equal(certainty({status:'Strong match; baptism record',evidence:'tentative'}),'tentative');
  const bad=structuredClone(data); delete bad.people[0].evidence; assert.throws(()=>validateFamily(bad),/evidence grade/);
});
test('living people carry no dates or birthplace',()=>{
  for (const p of data.people.filter(p=>p.living)) { assert.doesNotMatch(p.life,/\d/); assert.ok(!(p.facts?.places||[]).some(x=>x.kind==='born')); }
  assert.ok(index.people.get('JULIE').living&&index.people.get('THJ').living);
  const bad=structuredClone(data); bad.people.find(p=>p.id==='JULIE').life='Born 1958'; assert.throws(()=>validateFamily(bad),/Living person/);
  assert.doesNotMatch(JSON.stringify(data),/1958|21 Jul(y)? 1933|born_1933/);
});
test('the Pages build omits research and living-profile details, even over stale output',()=>{
  const output=new URL('../dist/',import.meta.url), outputData=new URL('data/',output);
  const research=new URL('RESEARCH.md',outputData);
  fs.mkdirSync(outputData,{recursive:true});
  fs.writeFileSync(research,'Stale research from an earlier build');
  execFileSync(process.execPath,['scripts/build.mjs'],{cwd:new URL('../',import.meta.url)});
  assert.equal(fs.existsSync(research),false);
  assert.equal(fs.existsSync(new URL('publish-redactions.json',outputData)),false);
  const published=JSON.parse(fs.readFileSync(new URL('family.json',outputData),'utf8'));
  const documents=JSON.parse(fs.readFileSync(new URL('documents.json',outputData),'utf8'));
  const publishedIndex=validateFamily(published);
  const {treatAsLiving,...fieldRedactions}=redactions;
  assert.deepEqual(treatAsLiving,['JOAN','STACIA']);
  const livingIds=new Set([...data.people.filter(p=>p.living===true).map(p=>p.id),...treatAsLiving]);
  const living=data.people.filter(p=>livingIds.has(p.id));
  assert.ok(living.length>0);
  for (const person of living) {
    const profile=publishedIndex.people.get(person.id);
    const {id,name,branch,evidence,parents,sex}=person;
    assert.deepEqual(profile,{id,name,life:'Living',branch,evidence,parents,living:true,...(sex===undefined?{}:{sex})});
  }
  const confidentialTask=index.people.get('JOAN').name;
  assert.ok(data.tasks.some(([title])=>title===confidentialTask));
  assert.deepEqual(published.tasks,data.tasks.filter(([title])=>title!==confidentialTask));
  const expected=structuredClone(data);
  const fields=[];
  for (const [section, records] of Object.entries(fieldRedactions)) for (const [id, entries] of Object.entries(records)) {
    const record=section==='people'?expected.people.find(p=>p.id===id):section==='dataset'?expected:expected[section][id];
    for (const [field,{sha256,value}] of Object.entries(entries)) {
      const keys=field.split('.'), key=keys.pop(), target=keys.reduce((obj,k)=>obj[k],record);
      const original=target[key], label=`${section}.${id}.${field}`;
      assert.equal(createHash('sha256').update(original).digest('hex'),sha256,label);
      assert.notEqual(value,original,label);
      fields.push({original,label});
      if (value===null) delete target[key];
      else target[key]=value;
    }
  }
  assert.ok(fields.length>0);
  for (const person of expected.people.filter(p=>!livingIds.has(p.id))) assert.deepEqual(publishedIndex.people.get(person.id),person);
  const retained=new Set([
    ...data.people.filter(p=>!livingIds.has(p.id)).flatMap(p=>[...(p.sources||[]),...(p.events||[]).flatMap(e=>e.sources)]),
    ...data.stories.flatMap(s=>s.chapters.flatMap(c=>c.paragraphs.flatMap(p=>p.flatMap(s=>s.sources)))),
    ...documents.map(d=>d.sourceId),
  ]);
  const removed=new Set(living.flatMap(p=>[...(p.sources||[]),...(p.events||[]).flatMap(e=>e.sources)]).filter(sid=>!retained.has(sid)));
  assert.ok(removed.size>0);
  for (const [sid,source] of Object.entries(expected.sources)) {
    if (removed.has(sid)) assert.ok(!Object.hasOwn(published.sources,sid));
    else assert.deepEqual(published.sources[sid],source);
  }
  assert.deepEqual(published,{...expected,people:published.people,sources:published.sources,tasks:published.tasks});
  const notes=Object.fromEntries(treatAsLiving.map(id=>[id,'Private device note']));
  const archive=archiveForExport(data,documents,notes,redactions);
  assert.deepEqual(archive,{...published,documents,personalNotes:{}});
  const gedcom=toGedcom(data,documents,redactions);
  assert.equal(gedcom,toGedcom(published,documents));
  for (const id of treatAsLiving) {
    const person=index.people.get(id);
    const record=gedcom.split(/\n(?=0 )/).find(block=>block.startsWith(`0 @I${id}@ INDI`));
    assert.match(record,/^1 NAME /m);
    assert.match(record,/^1 FAMC /m);
    assert.doesNotMatch(record,/^1 (?:BIRT|DEAT|NOTE|SOUR)\b/m);
    for (const original of [person.note,person.life,...person.life.matchAll(/\d{1,2} [A-Z][a-z]{2} \d{4}/g)].map(value=>typeof value==='string'?value:value[0])) {
      fields.push({original,label:`protected profile ${id}`});
    }
  }
  for (const sid of removed) for (const field of ['title','note','url']) {
    const original=data.sources[sid][field];
    if (original) fields.push({original,label:`removed source ${sid}.${field}`});
  }
  for (const sid of ['rachel','doriswest','grace']) {
    assert.equal(published.sources[sid].title,data.sources[sid].title);
    assert.ok(!Object.hasOwn(published.sources[sid],'url'));
  }
  const gedcomText=gedcom.replace(/\n\d+ CONC /g,'');
  const files=fs.readdirSync(output,{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile());
  const outputs=[
    ...files.map(entry=>[entry.name,fs.readFileSync(join(entry.parentPath,entry.name))]),
    ['JSON export',Buffer.from(JSON.stringify(archive))],
    ['GEDCOM export',Buffer.from(gedcomText)],
  ];
  for (const {original,label} of fields) for (const [destination,bytes] of outputs) {
    assert.ok(!bytes.includes(original)||!original, `${destination} retains ${label}`);
    assert.ok(!bytes.includes(JSON.stringify(original).slice(1,-1))||!original, `${destination} retains escaped ${label}`);
    assert.ok(!bytes.includes(original.replace(/\s+/g,' ').trim())||!original, `${destination} retains normalized ${label}`);
  }
  assert.doesNotThrow(()=>familyStats(published));
});
test('redaction review rejects stale or unknown fields but accepts an empty map',async()=>{
  const {id,note}=data.people.find(p=>p.note);
  const entry={sha256:createHash('sha256').update(note).digest('hex'),value:'Public replacement'};
  const map={people:{[id]:{note:entry}}};
  await verifyPublishRedactions(data,{});
  await verifyPublishRedactions(data,map);
  const changed=structuredClone(data);
  changed.people.find(p=>p.id===id).note+=' Updated since review.';
  await assert.rejects(verifyPublishRedactions(changed,map),/must be reviewed/);
  await assert.rejects(verifyPublishRedactions(data,{people:{[id]:{absent:entry}}}),/Invalid publication redaction/);
  await assert.rejects(verifyPublishRedactions(data,{treatAsLiving:['absent']}),/Invalid publication living profile IDs/);
});
test('JSON and GEDCOM exports omit private details and keep shared citations',()=>{
  const living={id:'LIVING_ID',name:'Living Example',life:'Born 1972',living:true,parents:['D'],birthYear:1972,birthDate:'1972-01-01',deathDate:'2025-01-02',birthplace:'Private place',places:['Private place'],status:'Born in 1972',note:'Private research note',facts:{occupations:[{label:'Private occupation'}]},sources:['private','shared','story','doc']};
  const deceased={id:'D',name:'Deceased Example',life:'Deceased',parents:[],status:'Documented',note:'Public research note',facts:{occupations:[{label:'Public occupation'}]},sources:['shared']};
  const sources=Object.fromEntries(['private','shared','story','doc','unlinked'].map(id=>[id,{type:'Record',title:id+' citation'}]));
  const documents=[{sourceId:'doc'}], stories=[{chapters:[{paragraphs:[[{sources:['story']}]]}]}];
  const tasks=[['Family record','Find a record for Living Example, born 1972.'],['Public lead','Find a record for Deceased Example.']];
  const research={
    LIVING_ID:{note:'Private record keyed by ID'},
    birth:{personId:'LIVING_ID',note:'Private record with personId'},
    census:{people:[{id:'LIVING_ID'}],note:'Private record with nested reference'},
    public:{ids:['D'],note:'Public record'},
  };
  const family={people:[living,deceased],couples:[],sources,stories,tasks,research};
  const notes={LIVING_ID:'Private device note',D:'Public device note'};
  const original=structuredClone({family,notes});
  const json=JSON.parse(JSON.stringify(archiveForExport(family,documents,notes)));
  assert.deepEqual(json.people,[{id:'LIVING_ID',name:'Living Example',life:'Living',living:true,parents:['D']},deceased]);
  assert.deepEqual(json.tasks,[tasks[1]]);
  assert.deepEqual(json.research,{public:research.public});
  assert.deepEqual(archiveForExport({...family,research:Object.values(research)},documents,notes).research,[research.LIVING_ID,research.public]);
  assert.deepEqual(json.personalNotes,{D:'Public device note'});
  assert.deepEqual(json.sources,{shared:sources.shared,story:sources.story,doc:sources.doc,unlinked:sources.unlinked});
  assert.deepEqual(json.documents,documents);
  const ged=toGedcom(family,documents);
  const livingRecord=ged.split(/\n(?=0 )/).find(record=>record.startsWith('0 @ILIVING_ID@ INDI'));
  assert.match(livingRecord,/^0 @ILIVING_ID@ INDI\n1 NAME Living \/Example\/\n1 FAMC @F\d+@$/);
  const privateDetails=/1972|2025-01-02|Private place|Private record|Private research note|Private occupation|private citation/;
  assert.doesNotMatch(JSON.stringify(json),privateDetails);
  assert.doesNotMatch(ged,privateDetails);
  assert.match(ged,/1 OCCU Public occupation\n1 NOTE Evidence: Documented\. Public research note\n1 SOUR @S1@/);
  for (const id of ['shared','story','doc','unlinked']) assert.ok(ged.includes(`1 TITL ${id} citation`));
  assert.deepEqual({family,notes},original);
  assert.deepEqual(archiveForExport({...family,people:[deceased]},documents,{}).sources,sources);
  assert.deepEqual(archiveForExport(family,documents,{}).personalNotes,{});
});
test('GEDCOM exports a validated deceased profile with no sources',()=>{
  const person={id:'D',name:'Deceased Example',life:'Deceased',parents:[],evidence:'record',status:'Documented',note:'Research note'};
  const family={people:[person],couples:[],sources:{}};
  validateFamily(family);
  const ged=toGedcom(family);
  assert.match(ged,/0 @ID@ INDI\n1 NAME Deceased \/Example\/\n1 NOTE Evidence: Documented\. Research note\n0 TRLR/);
});
test('no two sources share a link',()=>{
  const urls=Object.values(data.sources).map(s=>s.url).filter(Boolean); assert.equal(new Set(urls).size,urls.length);
});
test('GEDCOM keeps full dates, places and source citations',()=>{
  assert.equal(gedcomDate('c.1814'),'ABT 1814'); assert.equal(gedcomDate('Bapt. 17 Jun 1792'),'17 JUN 1792'); assert.equal(gedcomDate('after 1900'),'AFT 1900'); assert.equal(gedcomDate('Oct 1844'),'OCT 1844');
  const ged=toGedcom(data), block=id=>ged.split(/\n(?=0 )/).find(b=>b.startsWith(`0 @I${id}@`));
  assert.match(block('RAGNHILD'),/1 BIRT\n2 DATE 6 JAN 1850\n2 PLAC Skogn, Norway/); assert.match(block('RAGNHILD'),/1 DEAT\n2 DATE 6 NOV 1915/);
  assert.match(block('RAGNHILD'),/1 RESI\n2 PLAC Northville, South Dakota/); assert.match(block('RAGNHILD'),/1 SOUR @S\d+@/);
  assert.equal(ged.match(/^0 @S\d+@ SOUR$/gm).length,Object.keys(sanitizeFamily(data).sources).length);
  for (const line of ged.split('\n')) assert.ok(line.length<=255);
  assert.doesNotMatch(block('JULIE'),/DATE|BIRT/);
});

test('map views zoom about a point, cluster nearby places and round-trip through the URL', async () => {
  const { mapBox, zoomMapBox, panMapBox, parseMapBox, formatMapBox, mapBoxRegion, clusterPlaces, mapHtml } = await import('../src/insights.js');
  const all = mapBox('all');
  assert.equal(mapBoxRegion(all), 'all');
  assert.equal(mapBoxRegion(parseMapBox(formatMapBox(mapBox('california')))), 'california');
  assert.equal(parseMapBox('nonsense'), null);
  const centred = zoomMapBox(all, .5);
  assert.equal(centred.span, all.span / 2);
  assert.equal(centred.lon, all.lon);
  // Zooming about the left edge keeps the west edge where it was.
  const left = zoomMapBox(all, .5, 0, .5);
  assert.ok(Math.abs((left.lon - left.span / 2) - (all.lon - all.span / 2)) < 1e-9);
  assert.equal(zoomMapBox(all, 100).span, 175);
  assert.equal(zoomMapBox(all, .0001).span, 1.5);
  assert.ok(panMapBox(centred, .5, 0).lon < centred.lon);
  const spots = [{ name: 'a', px: 0, py: 0, ids: new Set(['1']) }, { name: 'b', px: 3, py: 0, ids: new Set(['2']) }, { name: 'c', px: 50, py: 0, ids: new Set(['3']) }];
  assert.deepEqual(clusterPlaces(spots, 10).map(c => c.spots.length), [2, 1]);
  assert.deepEqual(clusterPlaces(spots, 10, 'b').map(c => c.spots.length), [1, 1, 1]);
  const wide = mapHtml(data, index, 'all'), near = mapHtml(data, index, 'newengland');
  assert.match(wide, /class="map-dot cluster/);
  assert.ok((near.match(/data-place="/g) || []).length > 5);
  const place = Object.keys(data.places)[0];
  assert.match(mapHtml(data, index, 'all', place), /data-place-close/);
});

test('life events are ordered, sourced and withheld for living people', async () => {
  const { lifeEvents, eventTypes } = await import('../src/model.js');
  const arthur = lifeEvents(index.people.get('ARTHUR'));
  assert.equal(arthur[0].type, 'birth');
  assert.equal(arthur.at(-1).type, 'death');
  const years = arthur.filter(e => e.year && !['birth', 'death', 'burial'].includes(e.type)).map(e => e.year);
  assert.deepEqual(years, [...years].sort((a, b) => a - b));
  assert.ok(arthur.some(e => e.type === 'migration' && e.date === '4 Jun 1902' && e.sources.includes('emig1902')));
  for (const p of data.people) for (const e of p.events || []) {
    assert.ok(eventTypes[e.type], `${p.id} ${e.type}`);
    assert.ok(e.sources.length && e.sources.every(s => p.sources.includes(s)), `${p.id} event sources`);
  }
  for (const p of data.people.filter(p => p.living)) assert.deepEqual(lifeEvents(p), []);
  // A recorded baptism or burial replaces the one derived from the card dates.
  const ragnhild = lifeEvents(index.people.get('RAGNHILD'));
  assert.equal(ragnhild.filter(e => e.type === 'burial').length, 1);
  const bad = structuredClone(data);
  bad.people.find(p => p.id === 'ARTHUR').events[0].sources = ['nosuch'];
  assert.throws(() => validateFamily(bad), /not one of that person/);
});

test('stories cite a source for every sentence and number footnotes in reading order', async () => {
  const { storyNotes } = await import('../src/model.js');
  const { storiesHtml } = await import('../src/insights.js');
  const story = data.stories.find(s => s.id === 'josefa-soto');
  const notes = storyNotes(story);
  assert.equal(notes[0], story.chapters[0].paragraphs[0][0].sources[0]);
  assert.equal(new Set(notes).size, notes.length);
  const html = storiesHtml(data, index, 'josefa-soto');
  assert.equal((html.match(/<li id="note-/g) || []).length, notes.length);
  assert.match(html, /href="#note-1"/);
  const bad = structuredClone(data);
  bad.stories[0].chapters[0].paragraphs[0][0].sources = [];
  assert.throws(() => validateFamily(bad), /needs a source/);
  const living = structuredClone(data);
  living.stories[0].people.push('GREG');
  assert.throws(() => validateFamily(living), /living person/);
});

test('GEDCOM carries stored life events with date, place and source', () => {
  const ged=toGedcom(data), block=id=>ged.split(/\n(?=0 )/).find(b=>b.startsWith(`0 @I${id}@`));
  const arthur=block('ARTHUR');
  assert.match(arthur,/1 EVEN\n2 TYPE Moved\n2 DATE 4 JUN 1902\n2 PLAC Northville, South Dakota\n2 NOTE [^\n]+\n(2 CONC [^\n]+\n)*2 SOUR @S\d+@/);
  const stored=data.people.flatMap(p=>(p.events||[]).filter(e=>!['birth','baptism','death','burial'].includes(e.type)));
  assert.equal((ged.match(/^1 (EVEN|RESI|EDUC|PROP)\n2 (TYPE|DATE|PLAC|NOTE)/gm)||[]).length>=stored.length,true);
});

test('GEDCOM keeps recorded vital events: burial date and place, death text and citation', () => {
  const ged=toGedcom(data), block=id=>ged.split(/\n(?=0 )/).find(b=>b.startsWith(`0 @I${id}@`));
  assert.match(block('EBROWN'),/1 BAPM\n2 DATE 14 AUG 1698\n2 PLAC Stonington, Connecticut/);
  assert.match(block('EBROWN'),/1 BIRT\n2 DATE 4 MAY 1698/);
  assert.match(block('ERALPH'),/1 BURI\n2 DATE 15 NOV 1943\n2 PLAC Independence, Missouri\n2 NOTE Buried at Mt\. Washington Cemetery\.\n2 SOUR @S\d+@/);
  assert.match(block('FDUNCAN'),/1 DEAT\n2 DATE 18 JAN 1933\n2 PLAC Kansas City, Missouri\n2 NOTE Died at General Hospital[^\n]+\n2 SOUR @S\d+@/);
  assert.equal((block('FDUNCAN').match(/^1 DEAT$/gm)||[]).length,1);
});

test('a lifespan written as clauses still yields a birth event', () => {
  const hannah=lifeEvents(index.people.get('HANNAHBORDEN'));
  assert.deepEqual(hannah.filter(e=>e.type==='birth').map(e=>e.date),['31 Mar 1723']);
  assert.equal(lifeEvents(index.people.get('GIL')).some(e=>e.type==='death'&&e.derived),false);
});
