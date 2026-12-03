import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function fixture(t) {
  const root = new URL('../', import.meta.url);
  const dir = await mkdtemp(join(tmpdir(), 'ctrader-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const file of ['index.mjs','ctrader.mjs']) await copyFile(new URL('worker/' + file, root), join(dir, file));
  await writeFile(join(dir, 'assets.mjs'), 'export const assets = {};');
  const {default: app} = await import(pathToFileURL(join(dir, 'index.mjs')));
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const migration of ['0000_pepperstone','0001_ctrader_profiles']) {
    sql.exec(await readFile(new URL('drizzle/' + migration + '.sql', root), 'utf8'));
  }
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return { bind(...args) { return {
        first: () => stmt.get(...args),
        all: () => ({results: stmt.all(...args)}),
        run: () => ({meta: stmt.run(...args)})
      }; } };
    },
    batch(statements) {
      sql.exec('BEGIN');
      try { const result = statements.map(s => s.run()); sql.exec('COMMIT'); return result; }
      catch (err) { sql.exec('ROLLBACK'); throw err; }
    }
  };
  const env = {DB, PEPPERSTONE_STORAGE_KEY:'ab'.repeat(32)};
  const call = (path, {user = 'alice', form, cookie} = {}) => {
    const headers = new Headers();
    if (user) headers.set('oai-authenticated-user-id', user);
    if (cookie) headers.set('Cookie',cookie);
    const req = new Request('https://chart.example' + path, {
      headers, method: form ? 'POST' : 'GET', body: form ? new URLSearchParams(form) : undefined
    });
    return app.fetch(req, env);
  };
  return {sql, call, env};
}

const setup = '/pepperstone';
const api = '/api/pepperstone';
function proof(html, action) {
  return html.match(new RegExp('action="' + api + '/' + action + '"[^>]*>\\s*<input type="hidden" name="formToken" value="([^"]+)"'))[1];
}
const location = response => response.headers.get('Location');

test('owner can add, choose, switch and remove read-only Demo and Live accounts without mixing owners or replacing a good grant on failure',async t => {
  const {sql,call} = await fixture(t);
  let deny = false;
  const hosts = [];
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).startsWith('https://openapi.ctrader.com/apps/token')) {
      return Response.json({accessToken:'test-access', refreshToken:'test-refresh', expiresIn:3600});
    }
    hosts.push(String(url));
    const live = String(url).includes('//live.');
    const accounts = (live ? [90,91] : [30]).map(id => ({
      ctidTraderAccountId:id, traderLogin:id + 100, isLive:live, brokerTitleShort:'Example Broker'
    }));
    const socket = new EventTarget();
    socket.accept = socket.close = () => {};
    socket.send = data => {
      const {clientMsgId,payloadType} = JSON.parse(data);
      const payload = payloadType === 2149 ? {permissionScope:0,ctidTraderAccount:accounts}
        : payloadType === 2114 ? {symbol:[{symbolId:1,symbolName:live?'LIVE-EUR':'DEMO-GOLD'}]}
        : deny && payloadType === 2102 ? {errorCode:'DENIED'} : {};
      queueMicrotask(() => socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({clientMsgId,payloadType:payloadType+1,payload})})));
    };
    return {status:101, webSocket:socket};
  });
  const page = async user => (await call(setup,{user})).text();
  async function authorize(environment) {
    const token = proof(await page(),'connect');
    const grant = await call(api+'/connect',{form:{formToken:token,clientId:'test-id',clientSecret:'test-secret',environment}});
    const grantUrl = new URL(location(grant));
    assert.equal(grantUrl.searchParams.get('scope'),'accounts');
    assert.equal(grantUrl.searchParams.get('redirect_uri'),'https://chart.example'+api+'/callback');
    const cookie=grant.headers.get('Set-Cookie').split(';')[0];
    return call(api+'/callback?code=test-code&state='+grantUrl.searchParams.get('state'),{cookie});
  }
  const status = async user => (await call(api+'/status',{user})).json();
  const directory=async user=>(await call(api+'/symbols',{user})).json();
  assert.equal((await call(setup,{user:null})).status,401);
  assert.match(location(await authorize('demo')),/result=connected/);
  assert.equal((await status()).profile,'demo-30');
  deny=true;
  assert.match(location(await authorize('demo')),/result=upstream/);
  assert.equal((await status()).profile,'demo-30');
  deny=false;
  const choices = await (await authorize('live')).text();
  assert.match(choices,/Example Broker · Live · 191/);
  const form = {claim:choices.match(/name="claim" value="([^"]+)"/)[1], formToken:proof(choices,'choose'), accountId:'707'};
  assert.match(location(await call(api+'/choose',{form})),/result=form/);
  form.accountId='91';
  assert.match(location(await call(api+'/choose',{form})),/result=connected/);
  assert.equal((await status()).profile,'live-91');
  const liveDirectory=await directory();
  assert.equal(liveDirectory.profile,'live-91');
  assert.equal(liveDirectory.cacheScope,(await status()).cacheScope);
  assert.match(liveDirectory.cacheScope,/^[0-9a-f]{64}$/);
  assert.deepEqual(liveDirectory.symbols.map(s=>s.ticker),['LIVE-EUR']);
  assert.equal((await directory('bob')).code,'disconnected');
  assert.match(location(await call(api+'/choose',{form})),/result=form/);
  const html = await page();
  assert.match(html,/Example Broker · Demo · 130/);
  assert.doesNotMatch(html,/test-secret|test-access|test-refresh/);
  assert.ok(sql.prepare('SELECT credentials FROM ctrader_profiles').all().every(row => !row.credentials.includes('test-')));
  const change = {formToken:proof(html,'switch'),profile:'demo-30'};
  assert.match(location(await call(api+'/switch',{user:'bob',form:change})),/result=form/);
  assert.equal((await status('bob')).connected,false);
  assert.doesNotMatch(await page('bob'),/Example Broker/);
  deny=true;
  assert.match(location(await call(api+'/switch',{form:change})),/result=upstream/);
  assert.equal((await status()).profile,'live-91');
  deny=false;
  assert.match(location(await call(api+'/switch',{form:change})),/result=switched/);
  assert.equal((await status()).profile,'demo-30');
  const demoDirectory=await directory();
  assert.equal(demoDirectory.profile,'demo-30');
  assert.equal(demoDirectory.cacheScope,(await status()).cacheScope);
  assert.notEqual(demoDirectory.cacheScope,liveDirectory.cacheScope);
  assert.deepEqual(demoDirectory.symbols.map(s=>s.ticker),['DEMO-GOLD']);
  assert.equal((await call(api+'/history?symbol=XAUUSD&tf=1h&profile=live-91')).status,409);
  assert.match(location(await call(api+'/disconnect',{form:{formToken:proof(html,'disconnect'),profile:'live-91'}})),/result=removed/);
  assert.equal((await status()).profile,'demo-30');
  assert.ok(hosts.includes('https://live.ctraderapi.com:5036/'));
  assert.ok(hosts.includes('https://demo.ctraderapi.com:5036/'));
});

test('an existing encrypted single-account connection becomes the active demo profile on first read',async t => {
  const {sql,env,call} = await fixture(t);
  const key = await crypto.subtle.importKey('raw',Buffer.from(env.PEPPERSTONE_STORAGE_KEY,'hex'),'AES-GCM',false,['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from('alice')},key,
    Buffer.from(JSON.stringify({accountId:42,traderLogin:'605',clientSecret:'original-test-secret'})));
  const credentials = Buffer.from(iv).toString('hex')+':'+Buffer.from(cipher).toString('base64');
  sql.prepare('INSERT INTO pepperstone_connections(user_id,credentials) VALUES(?,?)').run('alice',credentials);
  assert.equal((await (await call(api+'/status')).json()).profile,'demo-42');
  assert.match(await (await call(setup)).text(),/Pepperstone · Demo · 605/);
  assert.equal(sql.prepare('SELECT credentials FROM ctrader_profiles').get().credentials,credentials);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM pepperstone_connections').get().n,0);
});
