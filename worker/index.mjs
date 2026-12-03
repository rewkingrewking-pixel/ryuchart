import { validateAccount, FeedError, listAccounts, listMarkets, validMarket, getTokens, history, liveFeed, nativePeriods, parseHistoryEnd } from './ctrader.mjs';
import { assets } from './assets.mjs';

const setupPath = '/pepperstone';
const api = '/api/pepperstone';
const callbackPath = api + '/callback';
const pendingCookie = '__Host-pepperstone-consent';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const cookieOptions = '; Secure; HttpOnly; SameSite=Lax; Path=/';
const messages = {
  account: 'ไม่พบบัญชีที่อนุญาตสำหรับประเภท Demo หรือ Live ที่เลือก',
  disconnected: 'ยังไม่มีการเชื่อมต่อบัญชีนี้',
  connected: 'เชื่อมต่อบัญชีแล้ว', switched: 'สลับบัญชีแล้ว', removed: 'นำบัญชีออกแล้ว',
  busy: 'กำลังต่ออายุการเชื่อมต่อ ให้ลองใหม่อีกครั้ง',
  configuration: 'พื้นที่เก็บข้อมูลสำหรับการเชื่อมต่อยังไม่พร้อม',
  credentials: 'cTrader ไม่ยอมรับ Client ID หรือ Client Secret',
  form: 'ฟอร์มเชื่อมต่อหมดอายุหรือเปิดจากอีกหน้าหนึ่ง กรุณากรอกข้อมูลแล้วลองอีกครั้ง',
  input: 'กรอก Client ID, Client Secret และเลือกประเภทบัญชี',
  scope: 'กรุณาอนุญาตเฉพาะการอ่านข้อมูลบัญชี',
  session: 'cTrader ยุติการเชื่อมต่อ ลองผูกบัญชีใหม่หากเกิดซ้ำ',
  symbol: 'ไม่พบ XAUUSD ที่เปิดใช้งานในบัญชีนี้',
  token: 'แลกสิทธิ์ cTrader ไม่สำเร็จ ตรวจ Redirect URI แล้วลองเชื่อมต่อใหม่',
  transport: 'เซิร์ฟเวอร์เว็บกราฟเปิดการเชื่อมต่อไปยัง cTrader ไม่สำเร็จ',
  upstream: 'ติดต่อ cTrader ไม่สำเร็จ ลองใหม่อีกครั้ง'
};

const responseHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
};

const escape = value => String(value).replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function toHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function chartCacheScope(user, profile) {
  // Stable across refreshes, distinct even for two site users linked to the same trading account.
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([user,profile])))));
}

async function keyFor(env) {
  const key = String(env.PEPPERSTONE_STORAGE_KEY ?? '');
  if (!/^[a-f\d]{64}$/i.test(key) || !env.DB) throw new FeedError('configuration');
  return crypto.subtle.importKey(
    'raw', Uint8Array.from(key.match(/../g), byte => parseInt(byte, 16)), 'AES-GCM', false, ['encrypt', 'decrypt']
  );
}

async function encrypt(key, user, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(user) }, key, encoder.encode(JSON.stringify(value))
  ));
  return toHex(iv) + ':' + btoa(String.fromCharCode(...bytes));
}

async function decrypt(key, user, value) {
  const [encodedIv, encoded] = value.split(':');
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: Uint8Array.from(encodedIv.match(/../g), byte => parseInt(byte, 16)),
      additionalData: encoder.encode(user) }, key, Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
  );
  return JSON.parse(decoder.decode(bytes));
}

async function readSetupForm(request, key, user, path) {
  if (Number(request.headers.get('Content-Length')) > 4096) throw new FeedError('form');
  const form = await request.formData().catch(() => null);
  const token = form?.get('formToken');
  if (typeof token !== 'string' || token.length > 512) throw new FeedError('form');
  const proof = await decrypt(key, user, token).catch(() => null);
  if (proof?.form !== path || !(proof.until > Date.now())) throw new FeedError('form');
  return form;
}

function json(value, status = 200) {
  return Response.json(value, { status, headers: responseHeaders });
}

function redirect(location, cookie) {
  const headers = new Headers({ ...responseHeaders, Location: location });
  if (cookie) headers.set('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

async function formField(auth, action) {
  const token = await encrypt(auth.key, auth.user, { form: api + action, until: Date.now() + 1800000 });
  return `<input type="hidden" name="formToken" value="${escape(token)}">`;
}

function setupShell(content, changed = false) {
  const body = `<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>บัญชี cTrader · Trade Planner</title><link rel="stylesheet" href="/ctrader-accounts.css">
<main><a href="/">← กลับไปที่กราฟ</a><h1>บัญชี cTrader</h1>${content}</main>
${changed ? '<script src="/ctrader-changed.js"></script>' : ''}</html>`;
  return new Response(body, { headers: {
    ...responseHeaders, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; form-action 'self' https://id.ctrader.com; frame-ancestors 'none'; base-uri 'none'"
  } });
}

function accountLabel(account) {
  return `${account.broker || 'Pepperstone'} · ${account.environment === 'live' ? 'Live' : 'Demo'} · ${account.traderLogin}`;
}

async function setupPage(url, profiles, message, auth) {
  const notice = message ? `<p role="status">${escape(message)}</p>` : '';
  if (!auth) return setupShell(notice);
  const [connect, select, remove] = await Promise.all(
    ['/connect', '/switch', '/disconnect'].map(action => formField(auth, action))
  );
  const rows = profiles.map(({ id, label, active }) => {
    const hidden = `<input type="hidden" name="profile" value="${escape(id)}">`;
    return `<li><div><strong>${escape(label)}</strong>${active ? '<small>กำลังใช้งาน</small>' : ''}</div>
    <div class="actions">${active ? '' : `<form method="post" action="${api}/switch">${select}${hidden}<button>ใช้บัญชีนี้</button></form>`}
    <form method="post" action="${api}/disconnect">${remove}${hidden}<button>นำบัญชีออก</button></form></div></li>`;
  }).join('');
  const active = profiles.some(row => row.active);
  return setupShell(`${notice}${rows ? `<section><h2>บัญชีที่บันทึกไว้</h2><ul>${rows}</ul>
    ${active ? `<nav aria-label="เปิดกราฟ"><a href="/">เปิดกราฟของบัญชีที่ใช้งาน</a></nav>` : ''}</section>` : ''}
    <section><h2>เพิ่มบัญชี</h2>
    <p><a href="https://openapi.ctrader.com/apps" target="_blank" rel="noopener noreferrer">ลงทะเบียนแอปที่ cTrader Open API</a> แล้วเพิ่ม Redirect URI นี้ในแอปของคุณ</p>
    <label>Redirect URI<input readonly value="${escape(url.origin + callbackPath)}"></label>
    <form method="post" action="${api}/connect" autocomplete="off">${connect}
    <label>Client ID<input name="clientId" required maxlength="120" autocapitalize="off" spellcheck="false"></label>
    <label>Client Secret<input type="password" name="clientSecret" required maxlength="256"></label>
    <label>ประเภทบัญชี<select name="environment"><option value="demo">Demo</option><option value="live">Live</option></select></label>
    <button class="primary">เชื่อมต่อผ่าน cTrader</button><small>ใช้สิทธิ์อ่านข้อมูลบัญชีและราคา</small>
    </form></section>`, ['connected','switched','removed'].includes(url.searchParams.get('result')));
}

// Move pre-profile connections on first access. The encrypted credentials keep their original user binding.
async function migrateLegacy(db, user, key) {
  const legacy = await db.prepare('SELECT credentials, refresh_lock FROM pepperstone_connections WHERE user_id = ?').bind(user).first();
  if (!legacy) return;
  if (legacy.refresh_lock > Date.now()) throw new FeedError('busy');
  const account = await decrypt(key, user, legacy.credentials);
  const id = 'demo-' + account.accountId;
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO ctrader_profiles(user_id, profile_id, credentials, active) SELECT user_id, ?, credentials, 1 FROM pepperstone_connections WHERE user_id = ? AND credentials = ? AND refresh_lock <= ?')
      .bind(id, user, legacy.credentials, Date.now()),
    db.prepare('DELETE FROM pepperstone_connections WHERE user_id = ? AND credentials = ? AND EXISTS (SELECT 1 FROM ctrader_profiles WHERE user_id = ? AND profile_id = ? AND credentials = ?)')
      .bind(user, legacy.credentials, user, id, legacy.credentials)
  ]);
}

async function savedProfiles(env, user, key) {
  const { results } = await env.DB.prepare('SELECT profile_id, credentials, active FROM ctrader_profiles WHERE user_id = ? ORDER BY active DESC, profile_id')
    .bind(user).all();
  return Promise.all(results.map(async row => ({
    id: row.profile_id, active: Boolean(row.active), label: accountLabel(await decrypt(key, user, row.credentials))
  })));
}

async function activeProfile(db, user, key, columns) {
  const query = db.prepare('SELECT ' + columns + ' FROM ctrader_profiles WHERE user_id = ? AND active = 1').bind(user);
  const row = await query.first();
  if (row) return row;
  await migrateLegacy(db, user, key);
  return query.first();
}

async function getConnection(env, user, key, profileId = null) {
  const query = 'SELECT profile_id, credentials, refresh_lock FROM ctrader_profiles WHERE user_id = ? AND ';
  const row = profileId === null ? await activeProfile(env.DB, user, key, 'profile_id, credentials, refresh_lock')
    : await env.DB.prepare(query + 'profile_id = ?').bind(user, profileId).first();
  if (!row) throw new FeedError('disconnected');
  const connection = await decrypt(key, user, row.credentials);
  connection.profile = row.profile_id;
  if (connection.expiresAt > Date.now() + 60000) return connection;

  const now = Date.now();
  const lock = now + 15000;
  const claimed = await env.DB.prepare(
    'UPDATE ctrader_profiles SET refresh_lock = ? WHERE user_id = ? AND profile_id = ? AND credentials = ? AND refresh_lock <= ?'
  ).bind(lock, user, row.profile_id, row.credentials, now).run();
  if (!claimed.meta.changes) throw new FeedError('busy');
  try {
    const tokens = await getTokens(connection, { grant_type: 'refresh_token', refresh_token: connection.refreshToken });
    Object.assign(connection, tokens);
    const updated = await env.DB.prepare(
      'UPDATE ctrader_profiles SET credentials = ?, refresh_lock = 0 WHERE user_id = ? AND profile_id = ? AND credentials = ? AND refresh_lock = ?'
    ).bind(await encrypt(key, user, connection), user, row.profile_id, row.credentials, lock).run();
    if (!updated.meta.changes) throw new FeedError('disconnected');
    return connection;
  } catch (error) {
    await env.DB.prepare('UPDATE ctrader_profiles SET refresh_lock = 0 WHERE user_id = ? AND profile_id = ? AND credentials = ? AND refresh_lock = ?')
      .bind(user, row.profile_id, row.credentials, lock).run();
    throw error;
  }
}

async function startConsent(request, env, key, user, url) {
  const form = await readSetupForm(request, key, user, api + '/connect');
  const clientId = String(form.get('clientId') ?? '').trim();
  const clientSecret = String(form.get('clientSecret') ?? '').trim();
  const environment = String(form.get('environment') || 'demo');
  if (!clientId || clientId.length > 120 || !clientSecret || clientSecret.length > 256 || !['demo','live'].includes(environment)) {
    throw new FeedError('input');
  }
  const credentials = { clientId, clientSecret, environment };
  const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const redirectUri = url.origin + callbackPath;
  const expires = Date.now() + 600000;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM pepperstone_consents WHERE expires_at <= ? OR user_id = ?').bind(Date.now(), user),
    env.DB.prepare('INSERT INTO pepperstone_consents (user_id, nonce, credentials, expires_at) VALUES (?, ?, ?, ?)')
      .bind(user, nonce, await encrypt(key, user, { ...credentials, redirectUri }), expires)
  ]);
  const consent = new URL('https://id.ctrader.com/my/settings/openapi/grantingaccess/');
  consent.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, scope: 'accounts', product: 'web', state: nonce });
  return redirect(consent.href, `${pendingCookie}=${nonce}${cookieOptions}; Max-Age=600`);
}

function clearConsent(result) {
  return redirect(setupPath + '?result=' + result, pendingCookie + '=' + cookieOptions + '; Max-Age=0');
}

async function activateGrant(env, key, user, nonce, app, account, signal) {
  const connection = { ...app, ...account };
  await validateAccount(connection, signal);
  const id = (app.environment || 'demo') + '-' + account.accountId;
  const encrypted = await encrypt(key, user, connection);
  const valid = 'EXISTS (SELECT 1 FROM pepperstone_consents WHERE user_id = ? AND nonce = ? AND expires_at > ?)';
  const proof = [user, nonce, Date.now()];
  const [, saved] = await env.DB.batch([
    env.DB.prepare('UPDATE ctrader_profiles SET active = 0 WHERE user_id = ? AND active = 1 AND ' + valid).bind(user, ...proof),
    env.DB.prepare('INSERT INTO ctrader_profiles(user_id,profile_id,credentials,active) SELECT ?,?,?,1 WHERE ' + valid +
      ' ON CONFLICT(user_id,profile_id) DO UPDATE SET credentials=excluded.credentials, active=1, refresh_lock=0')
      .bind(user, id, encrypted, ...proof),
    env.DB.prepare('DELETE FROM pepperstone_consents WHERE user_id = ? AND nonce = ?').bind(user, nonce)
  ]);
  return clearConsent(saved.meta.changes ? 'connected' : 'form');
}

async function completeConsent(request, env, key, user, url) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const nonce = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-pepperstone-consent=([a-f0-9]{64})(?:;|$)/)?.[1];
  // cTrader installations can omit the optional state echo. Each grant also requires our browser-bound nonce.
  if (!code || code.length > 2048 || !nonce || state !== null && state !== nonce) return clearConsent('token');
  const claim = crypto.randomUUID();
  const row = await env.DB.prepare(
    'UPDATE pepperstone_consents SET nonce = ? WHERE user_id = ? AND nonce = ? AND expires_at > ? RETURNING credentials'
  ).bind(claim, user, nonce, Date.now()).first();
  if (!row) return clearConsent('form');
  try {
    const { redirectUri, ...app } = await decrypt(key, user, row.credentials);
    if (redirectUri !== url.origin + callbackPath) throw new FeedError('token');
    const tokens = await getTokens(app, { grant_type: 'authorization_code', code, redirect_uri: redirectUri });
    const granted = { ...app, ...tokens };
    let accounts = await listAccounts(granted, request.signal);
    if (app.traderLogin) accounts = accounts.filter(a => a.traderLogin === app.traderLogin && /pepperstone/i.test(a.broker));
    if (!accounts.length) throw new FeedError('account');
    if (accounts.length === 1) return await activateGrant(env, key, user, claim, granted, accounts[0], request.signal);
    const saved = await env.DB.prepare('UPDATE pepperstone_consents SET credentials = ? WHERE user_id = ? AND nonce = ? AND expires_at > ?')
      .bind(await encrypt(key, user, { granted, accounts }), user, claim, Date.now()).run();
    if (!saved.meta.changes) return clearConsent('form');
    const options = accounts.map(a => `<option value="${a.accountId}">${escape(accountLabel({ ...a, environment: app.environment }))}</option>`).join('');
    return setupShell(`<section><h2>เลือกบัญชีที่อนุญาต</h2><form method="post" action="${api}/choose">
      ${await formField({ key, user }, '/choose')}<input type="hidden" name="claim" value="${claim}">
      <label>บัญชี<select name="accountId" required>${options}</select></label>
      <button class="primary">ใช้บัญชีนี้</button></form></section>`);
  } catch (error) {
    await env.DB.prepare('DELETE FROM pepperstone_consents WHERE user_id = ? AND nonce = ?').bind(user, claim).run();
    return clearConsent(Object.hasOwn(messages, error.code) ? error.code : 'upstream');
  }
}

async function chooseAccount(request, env, key, user) {
  const form = await readSetupForm(request, key, user, api + '/choose');
  const claim = String(form.get('claim'));
  const row = await env.DB.prepare('SELECT credentials FROM pepperstone_consents WHERE user_id = ? AND nonce = ? AND expires_at > ?')
    .bind(user, claim, Date.now()).first();
  if (!row) throw new FeedError('form');
  const { granted, accounts } = await decrypt(key, user, row.credentials);
  const account = accounts?.find(a => String(a.accountId) === form.get('accountId'));
  if (!account) throw new FeedError('form');
  return activateGrant(env, key, user, claim, granted, account, request.signal);
}

const streamHeaders = {
  ...responseHeaders, 'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no'
};

function eventText(event, data) {
  return 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
}

function streamError(code) {
  return new Response(eventText('feed-error', { code }), { headers: streamHeaders });
}

function stream(connection, market, timeframe, request, db, user) {
  const abort = new AbortController();
  let stop;
  let keepalive;
  const events = new ReadableStream({
    start(controller) {
      let closed = false;
      function finish(code) {
        if (closed) return;
        closed = true;
        if (code) {
          try { controller.enqueue(encoder.encode(eventText('feed-error', { code }))); } catch {}
        }
        clearInterval(keepalive);
        request.signal?.removeEventListener('abort', cancel);
        abort.abort();
        stop?.();
        try { controller.close(); } catch {}
      }
      function publish(event, data) {
        if (closed) return;
        if (controller.desiredSize != null && controller.desiredSize < -128) {
          finish();
          return;
        }
        controller.enqueue(encoder.encode(eventText(event, data)));
      }
      function cancel() { finish(); }
      controller.enqueue(encoder.encode(': connecting\n\n'));
      let pings = 0;
      let checking = false;
      keepalive = setInterval(async () => {
        publish('ping', null);
        if (++pings % 3 || checking || closed) return;
        checking = true;
        try {
          const active = await db.prepare('SELECT profile_id FROM ctrader_profiles WHERE user_id=? AND active=1').bind(user).first();
          if (active?.profile_id !== connection.profile) finish('account-changed');
        } catch { finish('upstream'); }
        finally { checking = false; }
      }, 12000);
      request.signal?.addEventListener('abort', cancel, { once: true });
      if (request.signal?.aborted) { cancel(); return; }
      publish('account', { profile: connection.profile, label: accountLabel(connection) });
      liveFeed(connection, market, timeframe, abort.signal, publish, finish).then(disconnect => {
        stop = disconnect;
        if (closed) stop();
      }, error => finish(error.code ?? 'upstream'));
    },
    cancel() {
      clearInterval(keepalive);
      abort.abort();
      stop?.();
    }
  });
  return new Response(events, { headers: streamHeaders });
}

async function handle(request, env, url, path) {
  const user = request.headers.get('oai-authenticated-user-id');
  const live = request.method === 'GET' && path === api + '/stream';
  if (!user) return live ? streamError('sign-in') : json({ code: 'sign-in' }, 401);
  let key;
  try {
    key = await keyFor(env);
    const marketRead = request.method === 'GET' && ['status','symbols','history','stream'].some(name => path === api + '/' + name);
    if (!marketRead) await migrateLegacy(env.DB, user, key);
    if (path === setupPath && request.method === 'GET') {
      const result = url.searchParams.get('result');
      return setupPage(url, await savedProfiles(env, user, key), Object.hasOwn(messages, result) ? messages[result] : '', { key, user });
    }
    if (path === api + '/connect' && request.method === 'POST') return await startConsent(request, env, key, user, url);
    if (path === callbackPath && request.method === 'GET') return await completeConsent(request, env, key, user, url);
    if (path === api + '/choose' && request.method === 'POST') return await chooseAccount(request, env, key, user);
    if (request.method === 'POST' && [api + '/switch', api + '/disconnect'].includes(path)) {
      const form = await readSetupForm(request, key, user, path);
      const id = String(form.get('profile'));
      if (path.endsWith('/switch')) {
        const selectedConnection = await getConnection(env, user, key, id);
        await validateAccount(selectedConnection, request.signal);
        const [, selected] = await env.DB.batch([
          env.DB.prepare('UPDATE ctrader_profiles SET active=0 WHERE user_id=? AND active=1 AND EXISTS (SELECT 1 FROM ctrader_profiles WHERE user_id=? AND profile_id=?)').bind(user, user, id),
          env.DB.prepare('UPDATE ctrader_profiles SET active=1 WHERE user_id=? AND profile_id=?').bind(user, id),
          env.DB.prepare('DELETE FROM pepperstone_consents WHERE user_id=? AND EXISTS (SELECT 1 FROM ctrader_profiles WHERE user_id=? AND profile_id=? AND active=1)').bind(user,user,id)
        ]);
        return redirect(setupPath + '?result=' + (selected.meta.changes ? 'switched' : 'form'));
      }
      const [removed] = await env.DB.batch([
        env.DB.prepare('DELETE FROM ctrader_profiles WHERE user_id=? AND profile_id=?').bind(user, id),
        env.DB.prepare('DELETE FROM pepperstone_consents WHERE user_id=?').bind(user)
      ]);
      return redirect(setupPath + '?result=' + (removed.meta.changes ? 'removed' : 'form'));
    }
    if (request.method === 'GET' && path === api + '/status') {
      const row = await activeProfile(env.DB, user, key, 'profile_id');
      return json({ connected: Boolean(row), profile: row?.profile_id ?? null, cacheScope: row ? await chartCacheScope(user,row.profile_id) : null });
    }
    if (request.method === 'GET' && path === api + '/symbols') {
      const connection=await getConnection(env,user,key);
      const symbols=await listMarkets(connection,request.signal);
      const active=await env.DB.prepare('SELECT profile_id FROM ctrader_profiles WHERE user_id=? AND active=1').bind(user).first();
      if (active?.profile_id!==connection.profile) return json({code:'account-changed'},409);
      return json({profile:connection.profile,cacheScope:await chartCacheScope(user,connection.profile),broker:connection.broker || 'Pepperstone',label:accountLabel(connection),symbols});
    }
    if (request.method === 'GET' && [api + '/history', api + '/stream'].includes(path)) {
      const market = url.searchParams.get('symbol') ?? 'XAUUSD';
      if (!validMarket(market)) return live ? streamError('symbol') : json({ code: 'symbol' }, 400);
      const tf = url.searchParams.get('tf');
      const seconds = live ? Number(/^([1-9]|[1-5]\d)s$/.exec(tf)?.[1] ?? 0) : 0;
      const period = Object.hasOwn(nativePeriods, tf) ? nativePeriods[tf] : 0;
      if (!seconds && !period) return live ? streamError('period') : json({ code: 'period' }, 400);
      const end = live ? undefined : parseHistoryEnd(url.searchParams.get('to'));
      if (!live && end === null) return json({ code: 'range' }, 400);
      const connection = await getConnection(env, user, key);
      const requestedProfile = url.searchParams.get('profile');
      if (requestedProfile && requestedProfile !== connection.profile) return live ? streamError('account-changed') : json({ code: 'account-changed' }, 409);
      if (live) return stream(connection, market, { period, seconds }, request, env.DB, user);
      return json(await history(connection, market, period, request.signal, end));
    }
    return json({ code: 'route' }, 404);
  } catch (error) {
    const code = error.code === 'disconnected' || Object.hasOwn(messages, error.code) ? error.code : 'upstream';
    if (code === 'form') return redirect(setupPath + '?result=form');
    if ([api + '/connect', api + '/choose', api + '/switch', api + '/disconnect'].includes(path)) return redirect(setupPath + '?result=' + code);
    if (path === setupPath) {
      return setupPage(url, [], messages[code] ?? messages.upstream);
    }
    if (live) return streamError(code);
    return json({ code }, code === 'disconnected' ? 409 : code === 'busy' ? 503 : 502);
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === setupPath || path.startsWith(api + '/')) return handle(request, env, url, path);
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const file = path === '/' ? '/index.html' : path;
    if (!Object.hasOwn(assets, file)) return new Response('Not found', { status: 404 });
    const [mime, content, etag] = assets[file];
    const headers = {
      'Content-Type': mime, 'Cache-Control': path.startsWith('/bundles/') ? 'private, max-age=31536000, immutable' : 'private, no-cache', ETag: etag,
      'X-Content-Type-Options': 'nosniff'
    };
    if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
    return new Response(request.method === 'HEAD' ? null : content, { headers });
  }
};
