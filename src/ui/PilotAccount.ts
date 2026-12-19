import {accountRequest} from '../game/Account';
import {restoreProfile, serializeProfile} from '../game/ProfileBackup';
import {activeProfile} from '../game/Profiles';
import './pilot-account.css';

type Account = Awaited<ReturnType<typeof accountRequest>>['account'];

export function mountAccount(host:HTMLElement, refresh:()=>void, isLocked:()=>boolean):void {
  const panel=document.createElement('details');
  panel.id='pilot-account';
  panel.hidden=true;
  panel.innerHTML=`
    <summary>Online account · local test <span id="account-user"></span></summary>
    <p id="account-lock" hidden>Finish your flight and leave multiplayer to use your account.</p>
    <fieldset>
      <form id="account-form" autocomplete="off">
        <p id="account-help">Use a test password only. There is no email recovery.</p>
        <div class="account-fields">
          <label>Username<input id="account-username" type="text" required pattern="[a-z0-9_]{3,24}"
            autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="account-rules"></label>
          <label>Password<input id="account-password" type="password" required minlength="12" maxlength="128"
            autocomplete="off" aria-describedby="account-rules account-help"></label>
        </div>
        <p id="account-rules">Use 3–24 lowercase letters, digits or underscores for the name and 12–128 characters for the password.</p>
        <div class="account-actions">
          <button type="submit" id="account-login">Sign in</button>
          <button type="button" id="account-register">Create account</button>
        </div>
      </form>
      <div id="account-signed-in" hidden>
        <p id="account-slot"></p>
        <p>One manual save. Loading creates a new pilot in this browser and keeps your existing pilots.</p>
        <div class="account-actions" id="account-actions">
          <button type="button" id="account-save">Save online</button>
          <button type="button" id="account-load">Load as new pilot</button>
          <button type="button" id="account-logout">Sign out</button>
        </div>
        <div id="account-overwrite" hidden>
          <p id="account-question"></p>
          <div class="account-actions">
            <button type="button" id="account-cancel">Cancel</button>
            <button type="button" id="account-confirm" aria-describedby="account-question">Replace save</button>
          </div>
        </div>
      </div>
    </fieldset>
    <p id="account-status" role="status" hidden></p>`;
  host.append(panel);

  const field=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>('#account-'+id)!;
  const controls=panel.querySelector('fieldset')!;
  const username=field<HTMLInputElement>('username'), password=field<HTMLInputElement>('password');
  const status=field('status'), form=field<HTMLFormElement>('form');
  const current=activeProfile();
  let account:Account=null;
  let registering=false;
  let busy=false;
  function live(){
    return panel.isConnected && panel.closest('dialog')?.open!==false && current.id===activeProfile().id;
  }
  function report(message:string,error=false){
    status.textContent=message;
    status.hidden=!message;
    status.toggleAttribute('data-error',error);
    if(error && panel.open)status.scrollIntoView({block:'nearest'});
  }
  function chooseForm(create:boolean){
    registering=create;
    field('login').textContent=create?'Create account':'Sign in';
    field('register').textContent=create?'Back to sign in':'Create account';
    password.value='';
  }
  function confirmOverwrite(show:boolean){
    field('overwrite').hidden=!show;
    field('actions').hidden=show;
    if(show){
      field('question').textContent='Replace the online save for '+account?.pilotName+' with '+current.name+'? This cannot be undone.';
      field('cancel').focus();
    }
  }
  function display(next:Account){
    account=next;
    panel.hidden=false;
    field('user').textContent=account?.username ?? '';
    form.hidden=!!account;
    field('signed-in').hidden=!account;
    confirmOverwrite(false);
    if(account){
      const when=account.updatedAt ? ' · '+new Date(account.updatedAt).toLocaleString() : '';
      field('slot').textContent=account.pilotName ? 'Online save · '+account.pilotName+when : 'No pilot saved online yet.';
      field<HTMLButtonElement>('load').disabled=!account.pilotName;
    }
  }
  function lock(){
    const locked=isLocked();
    field('lock').hidden=!locked;
    controls.disabled=busy || locked;
  }
  async function run(action:Parameters<typeof accountRequest>[0]){
    if(busy || (action!=='session' && (isLocked() || !live())))return;
    busy=true;
    lock();
    report('Connecting…');
    try{
      const body=action==='login' || action==='register'
        ? {username:username.value,password:password.value}
        : action==='save' && account
          ? {username:account.username,revision:account.revision,backup:JSON.parse(serializeProfile())}
          : undefined;
      password.value='';
      const result=await accountRequest(action,body);
      if(!live())return;
      if(!result.enabled){panel.remove();return;}
      if(action==='load'){
        if(isLocked())throw new Error('Finish your flight before loading a pilot.');
        if(!account || (result.username ?? result.account?.username)!==account.username){
          throw new Error('Account changed. Reopen the logbook before loading.');
        }
        if(!result.backup)throw new Error('No pilot saved online.');
        restoreProfile(JSON.stringify(result.backup));
        refresh();
        return;
      }
      display(result.account);
      chooseForm(false);
      if(action==='logout')username.value='';
      report(action==='save'?'Pilot saved online.':'');
    }catch(error){
      if(!live())return;
      const code=error instanceof Error && 'status' in error ? error.status : undefined;
      if(action==='session'){panel.remove();return;}
      if(action==='save' || action==='load' || code===409 || action==='logout'){
        // Only refresh metadata. A changed revision always needs another
        // deliberate confirmation, never an automatic retry of the write.
        try{
          const session=await accountRequest('session');
          if(!live())return;
          if(!session.enabled){panel.remove();return;}
          display(session.account);
        }catch{
          display(null);
        }
      }
      report(error instanceof Error ? error.message : 'Account request failed.',true);
    }finally{
      busy=false;
      lock();
    }
  }
  panel.addEventListener('toggle',()=>{
    lock();
    if(!panel.open){
      password.value='';
      confirmOverwrite(false);
    }
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    void run(registering?'register':'login');
  });
  field('register').onclick=()=>{
    chooseForm(!registering);
    report('');
    username.focus();
  };
  field('logout').onclick=()=>void run('logout');
  field('load').onclick=()=>void run('load');
  field('save').onclick=()=>{
    if(!account || isLocked())return;
    report('');
    if(account.pilotName)confirmOverwrite(true);
    else void run('save');
  };
  field('cancel').onclick=()=>{confirmOverwrite(false);field('save').focus();};
  field('confirm').onclick=()=>{if(!field('overwrite').hidden)void run('save');};
  void run('session');
}
