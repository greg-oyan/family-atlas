import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=process.argv.includes('--dist')?path.join(base,'dist'):base;
const port=Number(process.env.PORT)||5178;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.md':'text/markdown; charset=utf-8','.pdf':'application/pdf'};
const server=http.createServer((req,res)=>{
  const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: https:; connect-src 'self'; frame-src blob:; object-src 'none'; base-uri 'self'; form-action 'none'"};
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,headers);return res.end('Method not allowed')}
  let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname)}catch{res.writeHead(400,headers);return res.end('Invalid path')}
  if(pathname.includes('\\')||pathname.split('/').some(segment=>segment.startsWith('.'))){res.writeHead(403,headers);return res.end('Forbidden')}
  const target=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!target.startsWith(root+path.sep)){res.writeHead(403,headers);return res.end('Forbidden')}
  fs.stat(target,(err,stat)=>{if(err||!stat.isFile()){res.writeHead(404,headers);return res.end('Not found')}res.writeHead(200,{...headers,'Content-Type':types[path.extname(target)]||'application/octet-stream','Content-Length':stat.size});if(req.method==='HEAD')return res.end();fs.createReadStream(target).on('error',()=>res.destroy()).pipe(res)});
});
server.listen(port,'127.0.0.1',()=>console.log(`Family Atlas is ready at http://127.0.0.1:${port}\nServing ${root}\nPress Ctrl+C to stop.`));
server.on('error',err=>{console.error(err.code==='EADDRINUSE'?`Port ${port} is already in use. Set PORT to another port.`:err.message);process.exitCode=1});
