import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempDisposableSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccounts } from '../server/accounts.mjs';

function pilot(name, seconds) {
  const archived = { flights:0, seconds:0, score:0, kills:0, assists:0, deaths:0, rescued:0, bestKills:0 };
  const flights = [{ aircraft:'PBY Catalina', mode:'Free Flight', seconds, score:0,
    kills:0, assists:0, deaths:0, rescued:0, result:'Completed', at:1700000000000 }];
  return { format:'mayday.pilot', version:1, name, livery:'stock', log:{archived,flights} };
}

async function start(path) {
  const server = createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let accounts;
  try {
    accounts = createAccounts({path,origin});
  } catch (error) {
    server.close();
    throw error;
  }
  server.on('request',(req,res) => accounts.handle(req,res));
  return {
    // Each client models a separate browser context with its own session.
    client() {
      let cookie = '';
      return async (action, body, expected = 200) => {
        const headers = {origin};
        if (cookie) headers.cookie = cookie;
        const options = {headers};
        if (body !== undefined) {
          headers['content-type'] = 'application/json';
          options.method = 'POST';
          options.body = JSON.stringify(body);
        }
        const response = await fetch(origin+'/api/account/'+action,options);
        const setCookie = response.headers.get('set-cookie');
        if (setCookie) cookie = setCookie.split(';')[0];
        assert.equal(response.status,expected,action+' response status');
        return response.json();
      };
    },
    async close() {
      await new Promise(resolve => server.close(resolve));
      accounts.close();
    },
  };
}

test('Pilot saves remain private to each account, reject stale edits and persist on restart', async t => {
  const dir = mkdtempDisposableSync(join(tmpdir(),'mayday-accounts-'));
  const path = join(dir.path,'test.sqlite');
  let service;
  t.after(async () => {
    await service?.close();
    dir.remove();
  });
  service = await start(path);
  const first = service.client(), second = service.client(), otherDevice = service.client();
  const kea = {username:'kea_test',password:'Pacific test flight 01!'};
  const tui = {username:'tui_test',password:'Pacific test flight 02!'};
  const original = pilot('Kea',90), replacement = pilot('Kea',115), independent = pilot('Tui',65);

  await t.test('New accounts start without a save and keep independent revisions', async () => {
    assert.equal((await first('session')).account,null);
    assert.equal((await first('register',kea)).account.revision,0);
    assert.equal((await second('register',tui)).account.revision,0);
    assert.equal((await first('session')).account.username,kea.username);
    const saved = await first('save',{username:kea.username,revision:0,backup:original});
    assert.equal(saved.account.revision,1);
    assert.equal(saved.account.pilotName,original.name);
    await second('load',undefined,404);
    assert.equal((await second('save',{username:tui.username,revision:0,backup:independent})).account.revision,1);
    // A stale tab after an account change may still have a matching revision.
    await second('save',{username:kea.username,revision:1,backup:original},409);
    assert.deepEqual((await first('load')).backup,original);
    assert.deepEqual((await second('load')).backup,independent);
  });

  await t.test('A second device cannot overwrite a newer flight with a stale save', async () => {
    const signedIn = await otherDevice('login',kea);
    const stale = signedIn.account.revision;
    assert.equal(stale,1);
    assert.equal((await first('save',{username:kea.username,revision:1,backup:replacement})).account.revision,2);
    await otherDevice('save',{username:kea.username,revision:stale,backup:original},409);
    const current = await otherDevice('load');
    assert.equal(current.revision,2);
    assert.deepEqual(current.backup,replacement);
    assert.deepEqual((await second('load')).backup,independent);
  });

  await t.test('Signing out returns this browser to the anonymous state', async () => {
    assert.equal((await first('logout',{})).account,null);
    assert.equal((await first('session')).account,null);
    await first('load',undefined,401);
    await first('save',{username:kea.username,revision:2,backup:original},401);
    assert.equal((await second('session')).account.username,tui.username);
  });

  await service.close();
  service = undefined;
  service = await start(path);
  await t.test('Fresh clients can sign in after reopening the temporary database', async () => {
    for (const [account,backup,revision] of [[kea,replacement,2],[tui,independent,1]]) {
      const client = service.client();
      assert.equal((await client('login',account)).account.revision,revision);
      const current = await client('load');
      assert.equal(current.username,account.username);
      assert.equal(current.revision,revision);
      assert.deepEqual(current.backup,backup);
    }
  });
});
