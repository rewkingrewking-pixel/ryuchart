const hosts = { demo: 'https://demo.ctraderapi.com:5036/', live: 'https://live.ctraderapi.com:5036/' };
const tokenUrl = 'https://openapi.ctrader.com/apps/token';
const type = {
  heartbeat: 51, application: 2100, account: 2102, symbols: 2114, symbol: 2116,
  spots: 2127, spot: 2131, liveBars: 2135, history: 2137, error: 2142, ticks: 2145, accounts: 2149,
  accountDisconnect: 2164, clientDisconnect: 2148, tokenInvalidated: 2147
};
export const nativePeriods = {
  '1m': 1, '2m': 2, '3m': 3, '4m': 4, '5m': 5, '10m': 6, '15m': 7, '30m': 8,
  '1h': 9, '4h': 10, '12h': 11, '1D': 12, '1W': 13, '1M': 14
};
export const marketNames = {
  XAUUSD: ['XAUUSD', 'XAU/USD'],
  JPN225: ['JPN225', 'JP225'],
  NAS100: ['NAS100', 'US100', 'USTEC']
};

export class FeedError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export async function getTokens(connection, parameters) {
  const url = new URL(tokenUrl);
  url.search = new URLSearchParams({
    ...parameters, client_id: connection.clientId, client_secret: connection.clientSecret
  });
  const response = await fetch(url, {
    headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) throw new FeedError('token');
  const { accessToken, refreshToken, expiresIn, errorCode } = await response.json();
  if (errorCode || !accessToken || !refreshToken || !(Number(expiresIn) > 0)) {
    throw new FeedError('token');
  }
  return { accessToken, refreshToken, expiresAt: Date.now() + Number(expiresIn) * 1000 };
}

async function openSocket(signal, environment = 'demo') {
  const timeout = new AbortController();
  const cancelHandshake = () => timeout.abort();
  const timer = setTimeout(() => timeout.abort(), 9000);
  signal?.addEventListener('abort', cancelHandshake, { once: true });
  if (signal?.aborted) cancelHandshake();
  let response;
  try {
    response = await fetch(hosts[environment], {
      headers: { Upgrade: 'websocket' }, redirect: 'manual',
      signal: timeout.signal
    });
  } catch {
    throw new FeedError('transport');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancelHandshake);
  }
  const socket = response.webSocket;
  if (!socket || response.status !== 101) throw new FeedError('transport');
  socket.accept();
  const pending = new Map();
  let onSpot = () => {};
  let onClose = () => {};
  let closed = false;
  let sequence = 0;

  const send = message => socket.send(JSON.stringify(message));
  function close(code = 'upstream') {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    signal?.removeEventListener('abort', closeOnAbort);
    for (const item of pending.values()) item.reject(new FeedError(code));
    pending.clear();
    try { socket.close(1000, 'Closed'); } catch {}
    onClose(code);
  }
  const closeOnAbort = () => close();
  const heartbeat = setInterval(() => {
    try { send({ payloadType: type.heartbeat }); } catch { close(); }
  }, 9000);
  signal?.addEventListener('abort', closeOnAbort, { once: true });
  socket.addEventListener('close', () => close());
  socket.addEventListener('error', () => close());
  socket.addEventListener('message', event => {
    try {
      const { clientMsgId, payloadType, payload = {} } = JSON.parse(event.data);
      const item = pending.get(clientMsgId);
      if (payloadType === type.clientDisconnect || payloadType === type.accountDisconnect ||
          payloadType === type.tokenInvalidated) {
        close('session');
      } else if (item) {
        if (payloadType === type.error || payload.errorCode) {
          const code = payload.errorCode === 'CH_CLIENT_AUTH_FAILURE' ? 'credentials' : 'upstream';
          const error = new FeedError(code);
          if (/^[A-Z0-9_]{1,64}$/.test(payload.errorCode ?? '')) error.providerCode = payload.errorCode;
          item.reject(error);
        } else {
          item.resolve(payload);
        }
      } else if (payloadType === type.spot) {
        onSpot(payload);
      }
    } catch {
      close();
    }
  });
  if (signal?.aborted) close();
  return {
    close,
    listen(spot, disconnected) {
      onSpot = spot;
      onClose = disconnected;
    },
    request(payloadType, payload) {
      if (closed) return Promise.reject(new FeedError('upstream'));
      const id = String(++sequence);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => complete(reject, new FeedError('upstream')), 9000);
        function complete(callback, value) {
          clearTimeout(timer);
          pending.delete(id);
          callback(value);
        }
        pending.set(id, {
          resolve: value => complete(resolve, value), reject: error => complete(reject, error)
        });
        try { send({ payloadType, payload, clientMsgId: id }); }
        catch { complete(reject, new FeedError('upstream')); }
      });
    }
  };
}

export async function authenticateApp(connection, signal) {
  const socket = await openSocket(signal, connection.environment);
  try {
    await socket.request(type.application, {
      clientId: connection.clientId, clientSecret: connection.clientSecret
    });
    return socket;
  } catch (error) {
    socket.close(error.code);
    throw error;
  }
}

function accountAuth(socket, connection) {
  return socket.request(type.account, {
    ctidTraderAccountId: connection.accountId, accessToken: connection.accessToken
  });
}

function aliasSymbol(available,names) {
  return names.map(name => available.find(row => row.symbolName.toUpperCase() === name)).find(Boolean) ??
    available.find(row => names.some(name => {
      const [base, suffix] = row.symbolName.toUpperCase().split('.');
      return base === name && ['CASH', 'R', 'A', 'RAW'].includes(suffix);
    }));
}

export function validMarket(market) {
  return Object.hasOwn(marketNames,market) || (market.startsWith('symbol:') && market.length>7 && market.length<=262 && !/[\u0000-\u001f\u007f]/.test(market));
}

// Cache only the tradable-instrument directory, separately for each brokerage account.
const directories=new Map();
async function symbolDirectory(socket,connection) {
  const key=(connection.environment || 'demo')+'|'+connection.accountId;
  const cached=directories.get(key);
  if (cached && cached.until>Date.now()) return cached.rows;
  const {symbol=[]}=await socket.request(type.symbols,{ctidTraderAccountId:connection.accountId});
  const rows=symbol.filter(row=>row.enabled!==false && typeof row.symbolName==='string' && validMarket('symbol:'+row.symbolName) &&
    Number.isSafeInteger(Number(row.symbolId)) && Number(row.symbolId)>0);
  if (directories.size>=8) directories.delete(directories.keys().next().value);
  directories.set(key,{rows,until:Date.now()+120000});
  return rows;
}

export async function listMarkets(connection,signal) {
  const socket=await authenticateApp(connection,signal);
  try {
    await accountAuth(socket,connection);
    const rows=await symbolDirectory(socket,connection);
    const aliases=new Map();
    for (const [key,names] of Object.entries(marketNames)) {
      const match=aliasSymbol(rows,names);
      if (match) aliases.set(match.symbolId,key);
    }
    return rows.map(row=>({ticker:row.symbolName,name:row.description || '',alias:aliases.get(row.symbolId)}));
  } finally { socket.close(); }
}

async function findMarket(socket,connection,market) {
  const ctidTraderAccountId=connection.accountId;
  const available=await symbolDirectory(socket,connection);
  const target=Object.hasOwn(marketNames,market) ? aliasSymbol(available,marketNames[market])
    : available.find(row=>row.symbolName===market.slice(7));
  const symbolId = Number(target?.symbolId);
  if (!Number.isSafeInteger(symbolId) || symbolId < 1) throw new FeedError('symbol');
  const details = await socket.request(type.symbol, { ctidTraderAccountId, symbolId: [symbolId] });
  const digits = Number(details.symbol?.find(row => Number(row.symbolId) === symbolId)?.digits);
  if (!Number.isInteger(digits) || digits < 0 || digits > 10) throw new FeedError('symbol');
  return { symbolId, digits };
}

export async function listAccounts(connection, signal) {
  const socket = await authenticateApp(connection, signal);
  try {
    const { permissionScope, ctidTraderAccount = [] } = await socket.request(type.accounts, {
      accessToken: connection.accessToken
    });
    if (![undefined, 0, 'SCOPE_VIEW'].includes(permissionScope)) throw new FeedError('scope');
    const accounts = ctidTraderAccount.filter(row =>
      Boolean(row.isLive) === (connection.environment === 'live') &&
      Number.isSafeInteger(Number(row.ctidTraderAccountId)) && Number(row.ctidTraderAccountId) > 0
    ).map(row => ({
      accountId: Number(row.ctidTraderAccountId),
      traderLogin: String(row.traderLogin ?? row.ctidTraderAccountId),
      broker: String(row.brokerTitleShort || 'cTrader')
    }));
    if (!accounts.length) throw new FeedError('account');
    return accounts;
  } finally {
    socket.close();
  }
}

export async function validateAccount(connection, signal) {
  const socket = await authenticateApp(connection, signal);
  try {
    await accountAuth(socket, connection);
  } finally {
    socket.close();
  }
}

function price(value, digits) {
  return Number((value / 100000).toFixed(digits));
}

export function decodeBar(row, digits) {
  const time = Number(row.utcTimestampInMinutes) * 60;
  const low = Number(row.low);
  const volume = Number(row.volume);
  const [open, high, close] = ['deltaOpen', 'deltaHigh', 'deltaClose'].map(key => low + Number(row[key] ?? 0));
  if (!Number.isSafeInteger(time) || time <= 0 || ![low, open, high, close].every(Number.isSafeInteger) ||
      low <= 0 || Math.min(open, close) < low || high < Math.max(open, close) ||
      !Number.isSafeInteger(volume) || volume < 0) return null;
  return { time, open: price(open, digits), high: price(high, digits), low: price(low, digits), close: price(close, digits), volume };
}

async function fetchHistory(socket, connection, period, count = 1000, to = Date.now()) {
  const result = await socket.request(type.history, {
    ctidTraderAccountId: connection.accountId, period, symbolId: connection.symbolId,
    toTimestamp: to, count
  });
  const bars = new Map();
  for (const row of result.trendbar ?? []) {
    const bar = decodeBar(row, connection.digits);
    if (bar) bars.set(bar.time, bar);
  }
  return [...bars.values()].sort((a, b) => a.time - b.time);
}

function candlesForTicks(ticks, seconds) {
  const bars = [];
  for (const tick of ticks) {
    const bar = addBidTick(bars.at(-1), tick, seconds);
    if (bar !== bars.at(-1)) bars.push(bar);
  }
  return bars;
}

function addBidTick(bar, tick, seconds) {
  const time = Math.floor(tick.time / (seconds * 1000)) * seconds;
  const value = tick.price;
  if (bar?.time !== time) return { time, open: value, high: value, low: value, close: value, volume: 1 };
  bar.high = Math.max(bar.high, value);
  bar.low = Math.min(bar.low, value);
  bar.close = value;
  bar.volume += 1;
  return bar;
}

export function decodeTicks(rows, digits) {
  const ticks = [];
  let time;
  let bid;
  // Each page starts with an absolute timestamp and bid, followed by signed price deltas.
  for (const [index, row] of rows.entries()) {
    const offset = Number(row.timestamp);
    const change = Number(row.tick);
    time = index === 0 ? offset : time - Math.abs(offset);
    bid = index === 0 ? change : bid + change;
    if (row.timestamp == null || row.tick == null || !Number.isSafeInteger(offset) ||
        !Number.isSafeInteger(change) || !Number.isSafeInteger(time) || time <= 0 ||
        !Number.isSafeInteger(bid) || bid <= 0) break;
    ticks.push({ time, price: price(bid, digits) });
  }
  return ticks;
}

function tickSnapshot(pages, seconds, truncated) {
  const bars = candlesForTicks(pages.flat().reverse(), seconds);
  if (truncated && bars.length) bars.shift();
  return { bars: bars.slice(-600), lastTickTime: pages[0]?.[0]?.time ?? 0 };
}

async function fetchTickHistory(socket, connection, seconds, toTimestamp, maxPages, onFirstPage) {
  const bucket = seconds * 1000;
  const earliest = toTimestamp - Math.max(30 * 60, seconds * 600) * 1000;
  const fromTimestamp = Math.max(0, Math.floor(earliest / bucket) * bucket);
  const pages = [];
  let more = false;
  for (let page = 0; page < maxPages && toTimestamp >= fromTimestamp; page++) {
    const result = await socket.request(type.ticks, {
      ctidTraderAccountId: connection.accountId, symbolId: connection.symbolId,
      type: 1, fromTimestamp, toTimestamp
    });
    const ticks = decodeTicks(result.tickData ?? [], connection.digits);
    if (!ticks.length) break;
    pages.push(ticks);
    more = result.hasMore === true;
    if (!more) break;
    if (page === 0) onFirstPage(tickSnapshot(pages, seconds, true));
    toTimestamp = ticks.at(-1).time - 1;
  }
  return tickSnapshot(pages, seconds, more);
}

async function tickHistory(socket, connection, seconds, onFirstPage) {
  const now = Date.now();
  const chart = await fetchTickHistory(socket, connection, seconds, now, 4, onFirstPage);
  if (chart.lastTickTime) return chart;
  // On closed markets, use the last recorded trading minute as the history endpoint.
  const latest = (await fetchHistory(socket, connection, nativePeriods['1m'], 1)).at(-1);
  const end = latest ? Math.min(now, (latest.time + 60) * 1000 - 1) : now;
  return end < now ? fetchTickHistory(socket, connection, seconds, end, 3, onFirstPage) : chart;
}

// Cache only symbol metadata. Account authorization and candle history stay live.
const symbolMetadata = new Map();
async function marketConnection(socket, connection, market) {
  await accountAuth(socket, connection);
  if (market === 'XAUUSD' && connection.symbolId) return connection;
  const key = [connection.environment || 'demo', connection.accountId, market].join('|');
  let cached = symbolMetadata.get(key);
  if (!cached || Date.now() >= cached.until) {
    const details = await findMarket(socket, connection, market);
    cached = { details, until: Date.now() + 120000 };
    if (symbolMetadata.size >= 128) symbolMetadata.delete(symbolMetadata.keys().next().value);
    symbolMetadata.set(key, cached);
  }
  return { ...connection, ...cached.details };
}

// `to` is the end of the requested window in milliseconds; the client uses it to page back through older bars.
export function parseHistoryEnd(value, now = Date.now()) {
  if (value == null) return now;
  if (!/^\d{1,15}$/.test(value)) return null;
  const end = Number(value);
  return end > 0 && end <= now + 60000 ? end : null;
}

export async function history(connection, market, period, signal, to = Date.now()) {
  const socket = await authenticateApp(connection, signal);
  try {
    const selected = await marketConnection(socket, connection, market);
    return { bars: await fetchHistory(socket, selected, period, 1000, to), digits: selected.digits };
  } finally {
    socket.close();
  }
}

function spotQuote(event, digits) {
  const time = Number(event.timestamp);
  const bid = Number(event.bid);
  if (!Number.isSafeInteger(time) || time <= 0 || !Number.isSafeInteger(bid) || bid <= 0) return null;
  // cTrader quote timestamps may be expressed in seconds or milliseconds.
  return { time: time < 100000000000 ? time * 1000 : time, price: price(bid, digits) };
}

async function liveSeconds(socket, selected, market, seconds, signal, publish, finish) {
  const { accountId, symbolId, digits } = selected;
  let firstSpot = true;
  let lastTickTime = 0;
  let bidBar;
  let pending = [];
  function showHistory({ bars, lastTickTime: cutoff }) {
    if (signal?.aborted) return;
    for (const quote of pending) {
      if (quote.time <= cutoff) continue;
      const last = bars.at(-1);
      const next = addBidTick(last, quote, seconds);
      if (next !== last) bars.push(next);
    }
    bidBar = bars.at(-1) ?? bidBar;
    lastTickTime = Math.max(lastTickTime, cutoff);
    if (bars.length) publish('history', { bars, digits });
  }

  socket.listen(event => {
    if (Number(event.symbolId) !== symbolId) return;
    if (firstSpot) {
      firstSpot = false;
      return;
    }
    const quote = spotQuote(event, digits);
    if (!quote || quote.time < lastTickTime) return;
    lastTickTime = quote.time;
    if (pending) pending.push(quote);
    bidBar = addBidTick(bidBar, quote, seconds);
    publish('update', { bars: [bidBar], quote });
  }, finish);
  publish('ready', { digits });
  await socket.request(type.spots, {
    ctidTraderAccountId: accountId, symbolId: [symbolId], subscribeToSpotTimestamp: true
  });

  try {
    const initial = await tickHistory(socket, selected, seconds, showHistory);
    const state = initial.bars.length ? 'ready' : 'empty';
    showHistory(initial);
    publish('history-status', { state });
    if (!signal?.aborted) console.info('Pepperstone seconds history', { market, seconds, state });
  } catch (error) {
    if (!signal?.aborted) {
      publish('history-status', { state: 'unavailable' });
      console.warn('Pepperstone seconds history', {
        market, seconds, state: 'unavailable', code: error.providerCode ?? error.code ?? 'upstream'
      });
    }
  }
  pending = null;
}

export async function liveFeed(connection, market, { period, seconds }, signal, publish, finish) {
  const socket = await authenticateApp(connection, signal);
  try {
    const selected = await marketConnection(socket, connection, market);
    if (seconds) {
      await liveSeconds(socket, selected, market, seconds, signal, publish, finish);
      return () => socket.close();
    }
    const { symbolId, digits, accountId } = selected;
    const auth = { ctidTraderAccountId: accountId };
    let buffered = [];
    let firstSpot = true;
    socket.listen(event => {
      if (Number(event.symbolId) !== symbolId) return;
      const old = firstSpot;
      firstSpot = false;
      const bars = (event.trendbar ?? []).map(bar => decodeBar(bar, digits)).filter(Boolean);
      const quote = old ? null : spotQuote(event, digits);
      if (!bars.length && !quote) return;
      if (buffered) {
        if (buffered.length >= 10000) socket.close('upstream');
        else buffered.push({ bars, quote });
      } else publish('update', { bars, quote });
    }, finish);
    // Trendbar subscription depends on spot subscription. Historical bars only need account auth.
    const subscription = socket.request(type.spots, { ...auth, symbolId: [symbolId], subscribeToSpotTimestamp: true })
      .then(() => socket.request(type.liveBars, { ...auth, symbolId, period }));
    const history = fetchHistory(socket, selected, period).then(bars => {
      publish('history', { bars, digits });
    });
    await Promise.all([subscription, history]);
    for (const update of buffered) publish('update', update);
    buffered = null;
    return () => socket.close();
  } catch (error) {
    socket.close(error.code);
    throw error;
  }
}
