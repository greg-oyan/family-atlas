import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateFamily} from '../src/model.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),out=path.join(root,'dist');
const data=JSON.parse(fs.readFileSync(path.join(root,'data/family.json'),'utf8'));validateFamily(data);
const documents=JSON.parse(fs.readFileSync(path.join(root,'data/documents.json'),'utf8'));
for(const doc of documents){if(!data.people.some(p=>p.id===doc.personId)||!data.sources[doc.sourceId])throw Error(`Document ${doc.id} has an unknown person or source`);if(!/^https:\/\//.test(doc.asset)&&!fs.existsSync(path.join(root,doc.asset)))throw Error(`Missing document asset ${doc.asset}`);for(const id of doc.people||[])if(!data.people.some(p=>p.id===id))throw Error(`Document ${doc.id} names unknown person ${id}`);for(const h of doc.highlights||[])if(!h.label||[h.x,h.y,h.w,h.h].some(v=>!(v>=0&&v<=1))||h.x+h.w>1||h.y+h.h>1)throw Error(`Document ${doc.id} has a highlight outside the page`)}
fs.mkdirSync(out,{recursive:true});
for(const entry of ['index.html','src','data','public'])fs.cpSync(path.join(root,entry),path.join(out,entry),{recursive:true});
console.log(`Built Family Atlas: ${data.people.length} profiles, ${Object.keys(data.sources).length} references, ${documents.length} documents. Static output: dist/`);
