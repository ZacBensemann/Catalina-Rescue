// One HTTP listener behind a TLS reverse proxy. Room ownership stays in this process.
import {createReadStream,readFileSync,readdirSync,statSync} from 'node:fs';
import {pipeline} from 'node:stream';
import {extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {createRelayServer} from './relay.mjs';

const port = Number(process.env.PORT || 8080);
const origin = new URL(process.env.PUBLIC_ORIGIN || `http://127.0.0.1:${port}`);
const local = ['localhost','127.0.0.1'].includes(origin.hostname);
if (!local && origin.protocol !== 'https:') throw Error('Set PUBLIC_ORIGIN to the HTTPS game origin.');

// Account testing is opt-in and loopback only. The production container omits the store.
let accounts;
if(local && process.argv.includes('--local-accounts')){
  const {createAccounts}=await import('./accounts.mjs');
  accounts=createAccounts({path:process.env.MAYDAY_TEST_DB||'.mayday-test.sqlite',origin:origin.origin});
}

const root = new URL('../dist/',import.meta.url);
const types = {'.glb':'model/gltf-binary','.txt':'text/plain; charset=utf-8','.mp3':'audio/mpeg','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.bin':'application/octet-stream'};
const files = new Map();
// Only serve build outputs registered here. Request paths never reach the filesystem.
function register(path,immutable){
  const type = types[extname(path)];
  if(!type)return;
  let data = readFileSync(new URL(path,root));
  if(path==='index.html'){
    const meta=accounts?'<meta name="local-pilot-accounts" content="1">':'';
    data=Buffer.from(data.toString().replace('<head>','<head><meta name="crew-same-origin" content="1">'+meta));
  }
  const gzip = type==='image/jpeg' || type==='audio/mpeg' ? null : gzipSync(data);
  files.set('/'+path,{data,gzip,type,immutable});
}
register('index.html',false);
register('tasman.bin',false);
register('queenstown.bin',false);
register('wanaka.bin',false);
register('milford.bin',false);
register('terrain-credits.txt',false);
register('detail-fx-notices.txt',false);
for(const name of readdirSync(new URL('assets/',root)))register('assets/'+name,true);
files.set('/',files.get('/index.html'));

// This optional environment is much larger than the rest of the build.
// Stream the one registered URL on demand instead of pinning it in relay RAM.
const skyPath='/lighting/noordhoek_sunset_4k.hdr';
const skyURL=new URL(skyPath.slice(1),root);
const sky=statSync(skyURL,{throwIfNoEntry:false});
function serveSky(req,res){
  if(!['GET','HEAD'].includes(req.method))return res.writeHead(405,{Allow:'GET, HEAD'}).end();
  const tag=`W/"${sky.size}-${Math.trunc(sky.mtimeMs)}"`;
  res.setHeader('ETag',tag);
  res.setHeader('Cache-Control','public, max-age=86400');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  if(req.headers['if-none-match']===tag)return res.writeHead(304).end();
  res.writeHead(200,{'Content-Type':'image/vnd.radiance','Content-Length':sky.size});
  if(req.method==='HEAD')return res.end();
  pipeline(createReadStream(skyURL),res,err=>{if(err && !res.destroyed)res.destroy(err);});
}

function serveGame(req,res){
  if(accounts && req.url.startsWith('/api/account/')){
    if(req.headers.host!==origin.host)return res.writeHead(403).end();
    return accounts.handle(req,res);
  }
  const path=req.url.split('?')[0];
  if(path===skyPath && sky?.isFile())return serveSky(req,res);
  const file=files.get(path);
  if(!file)return res.writeHead(404).end();
  if(!['GET','HEAD'].includes(req.method))return res.writeHead(405,{Allow:'GET, HEAD'}).end();
  const zipped=file.gzip && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] || '');
  const body=zipped ? file.gzip : file.data;
  res.setHeader('Vary','Accept-Encoding');
  if(zipped)res.setHeader('Content-Encoding','gzip');
  res.writeHead(200,{
    'Content-Type':file.type,'Content-Length':body.length,
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Cache-Control':file.immutable?'public, max-age=31536000, immutable':'no-cache'
  });
  res.end(req.method==='HEAD'?undefined:body);
}

createRelayServer({serveGame,allowedOrigin:origin.origin})
  .listen(port,local?'127.0.0.1':'0.0.0.0',()=>console.log('Game and crew relay:',origin.origin));
