const NOTE_KEY='family-atlas:notes:v1';
// Profiles folded into another keep their saved notes and files under the surviving ID.
const merged={HENRY:['KRANZLEAD']};
export function readNotes() {
  let notes; try {notes=JSON.parse(localStorage.getItem(NOTE_KEY)||'{}')}catch{return {}}
  for (const [id,olds] of Object.entries(merged)) for (const old of olds) if (notes[old]) {
    notes[id]=[notes[id],notes[old]].filter(Boolean).join('\n\n'); delete notes[old];
    try {saveNotes(notes)}catch{/* The merged note still shows for this visit. */}
  }
  return notes;
}
export function saveNotes(notes) { localStorage.setItem(NOTE_KEY,JSON.stringify(notes)); }
let dbPromise;
function database() {
  return dbPromise ||= new Promise((resolve,reject)=>{
    const request=indexedDB.open('family-atlas',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('attachments',{keyPath:'id'}).createIndex('personId','personId');
    request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
  });
}
export async function getAttachments(personId) {
  const lists=await Promise.all([personId,...(merged[personId]||[])].map(attachmentsFor));
  return lists.flat();
}
async function attachmentsFor(personId) {
  const db=await database();
  return new Promise((resolve,reject)=>{const tx=db.transaction('attachments','readonly'),request=tx.objectStore('attachments').index('personId').getAll(personId);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
}
export async function addAttachment(personId,file) {
  if (!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)) throw new Error('Choose a JPEG, PNG, WebP, or PDF.');
  if (file.size>20*1024*1024) throw new Error('Please choose a file smaller than 20 MB.');
  const db=await database(),item={id:crypto.randomUUID(),personId,name:file.name,type:file.type,blob:file,created:new Date().toISOString()};
  await new Promise((resolve,reject)=>{const tx=db.transaction('attachments','readwrite');tx.objectStore('attachments').put(item);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
  return item;
}
