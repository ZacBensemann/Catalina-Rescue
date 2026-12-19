export interface AccountState {
  enabled:boolean;
  account:{username:string,revision:number,updatedAt:number|null,pilotName:string|null}|null;
  backup?:unknown;
  revision?:number;
  username?:string;
}
export async function accountRequest(
  action:'session'|'login'|'register'|'logout'|'save'|'load',body?:object
):Promise<AccountState>{
  if(!document.querySelector('meta[name="local-pilot-accounts"]') ||
      !['localhost','127.0.0.1'].includes(location.hostname))return {enabled:false,account:null};
  const read=action==='session'||action==='load';
  const response=await fetch('/api/account/'+action,{
    method:read?'GET':'POST',credentials:'same-origin',mode:'same-origin',cache:'no-store',
    redirect:'error',signal:AbortSignal.timeout(15000),
    headers:read?{}:{'Content-Type':'application/json'},
    body:read?undefined:JSON.stringify(body??{})
  });
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'Account request failed.'),{status:response.status});
  return {enabled:true,account:null,...result};
}
