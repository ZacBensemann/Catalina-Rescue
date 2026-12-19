import {isIP} from 'node:net';
import {openAccountStore} from './account-store.mjs';
import {validateBackup} from './backup.mjs';

const routes=new Map([
  ['session','GET'],['load','GET'],['register','POST'],
  ['login','POST'],['logout','POST'],['save','POST']
]);

class RequestError extends Error {
  constructor(status,message){super(message);this.status=status;}
}

async function readJson(req,limit){
  if(!/^application\/json(?:\s*;\s*charset="?utf-8"?)?$/i.test(req.headers['content-type']||''))
    throw new RequestError(415,'Send JSON data.');
  const oversized=new RequestError(413,'Request too large.');
  if(Number(req.headers['content-length'])>limit)throw oversized;
  let size=0;
  const chunks=[];
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>limit)throw oversized;
    chunks.push(chunk);
  }
  try{
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if(data && typeof data==='object' && !Array.isArray(data))return data;
  }catch{}
  throw new RequestError(400,'Invalid JSON request.');
}

function clientAddress(req){
  const fly=req.headers['fly-client-ip'];
  if(process.env.FLY_APP_NAME && typeof fly==='string' && isIP(fly))return fly;
  return req.socket.remoteAddress;
}

function publicSession(row){
  if(!row)return {enabled:true,account:null};
  const {username,revision,updatedAt,pilotName}=row;
  return {enabled:true,account:{username,revision,updatedAt,pilotName}};
}

export function createAccounts({path,origin}){
  const url=new URL(origin);
  const secure=url.protocol==='https:';
  if(!secure && !(url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
    throw Error('Accounts require HTTPS outside localhost.');
  const cookieName=secure?'__Host-mayday':'mayday';
  const store=openAccountStore(path);
  const limits=new Map();
  // Entries are inserted in expiry order. Bound memory even with arbitrary names.
  function throttle(key,max){
    const now=Date.now();
    for(const [k,item] of limits){
      if(item.until>now)break;
      limits.delete(k);
    }
    let item=limits.get(key);
    if(!item && limits.size<10000){
      item={count:0,until:now+60000};
      limits.set(key,item);
    }
    if(!item || ++item.count>max)throw new RequestError(429,'Too many attempts. Try again in a minute.');
  }

  async function handle(req,res){
    function send(status,body){
      if(!req.complete){
        res.setHeader('Connection','close');
        req.resume();
      }
      res.writeHead(status,{
        'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'
      });
      res.end(JSON.stringify(body));
    }
    function setCookie(token){
      res.setHeader('Set-Cookie',cookieName+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+
        (token?2592000:0)+(secure?'; Secure':''));
    }
    try{
      const route=req.url.split('?')[0].slice('/api/account/'.length);
      if(!routes.has(route))throw new RequestError(404,'Unknown account action.');
      if(routes.get(route)!==req.method){
        res.setHeader('Allow',routes.get(route));
        throw new RequestError(405,'Incorrect request method.');
      }
      const post=req.method==='POST';
      if((post || req.headers.origin!==undefined) && req.headers.origin!==url.origin)
        throw new RequestError(403,'Open the game directly to access your account.');
      const ip=clientAddress(req);
      throttle('requests:'+ip,180);
      const cookie=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='));
      const token=cookie?.slice(cookieName.length+1);
      const body=post?await readJson(req,route==='save'?1048576:4096):null;
      if(route==='login' || route==='register'){
        const {username,password}=body;
        if(typeof username!=='string' || !/^[a-z0-9_]{3,24}$/.test(username))
          throw new RequestError(400,'Use 3–24 lowercase letters, digits or underscores.');
        if(typeof password!=='string' || !password.isWellFormed() || [...password].length<12 || [...password].length>128)
          throw new RequestError(400,'Use a password of 12–128 characters.');
        throttle('auth:'+ip,20);
        throttle('user:'+username,10);
        throttle('global',120);
        const next=await store[route](username,password);
        if(!next){
          if(route==='register')throw new RequestError(409,'Username unavailable.');
          throw new RequestError(401,'Incorrect username or password.');
        }
        if(token)store.logout(token);
        setCookie(next);
        return send(200,publicSession(store.session(next)));
      }
      if(route==='logout'){
        if(token)store.logout(token);
        setCookie('');
        return send(200,publicSession(null));
      }
      const row=token?store.session(token):null;
      if(route==='session')return send(200,publicSession(row));
      if(!row)throw new RequestError(401,'Sign in again to access your pilot.');
      if(route==='load'){
        const backup=store.load(row.id);
        if(!backup)throw new RequestError(404,'No pilot saved yet.');
        return send(200,{backup,revision:row.revision,username:row.username});
      }
      // Another tab may have signed into a different account at the same revision.
      if(body.username!==row.username)throw new RequestError(409,'Account changed. Check who is signed in.');
      if(!Number.isSafeInteger(body.revision) || body.revision<0)
        throw new RequestError(400,'Invalid save revision.');
      let backup;
      try{backup=validateBackup(body.backup);}
      catch{throw new RequestError(400,'Invalid pilot backup.');}
      if(!store.save(row.id,body.revision,backup))
        throw new RequestError(409,'A newer pilot save exists. Check it before saving again.');
      return send(200,publicSession(store.session(token)));
    }catch(error){
      if(res.destroyed || res.headersSent)return;
      if(error instanceof RequestError){
        if(error.status===429)res.setHeader('Retry-After','60');
        return send(error.status,{error:error.message});
      }
      if(error?.code==='AUTH_BUSY')return send(503,{error:'Sign-in is busy. Try again shortly.'});
      return send(500,{error:'Account service unavailable.'});
    }
  }
  return {handle,close:()=>store.close()};
}
