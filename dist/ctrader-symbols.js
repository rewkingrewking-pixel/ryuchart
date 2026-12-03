'use strict';

const ctraderPrefix='CTRADER:';
const directoryState={mode:'pending',loading:false,profile:null,cacheScope:null,broker:'',codes:null,until:0,message:''};

function isAccountSymbol(code) {
  return typeof code==='string' && code.startsWith(ctraderPrefix) && code.length>ctraderPrefix.length &&
    code.length<=ctraderPrefix.length+256 && !/[\u0000-\u001f\u007f]/.test(code);
}

function registerAccountSymbol(code,name='',broker='cTrader') {
  const ticker=code.slice(ctraderPrefix.length);
  assets[code]={broker,ticker,name:name || ticker,category:'cTrader',aliases:'cTrader',
    digits:assets[code]?.digits ?? 2};
}

function requestChartAccount(name, timeout) {
  const early = window.chartStartupRequests?.get(name);
  if (early) {
    window.chartStartupRequests.delete(name);
    return early.then(response => {
      if (!response) throw new Error('unavailable');
      return response;
    });
  }
  return fetch('/api/pepperstone/'+name, {cache:'no-store', signal:AbortSignal.timeout(timeout)});
}

async function startChartWithAccount() {
  // Neither request waits for the other. The directory wins if it arrives first.
  loadSymbolDirectory();
  try {
    const response=await requestChartAccount('status',8000);
    if (!response.ok) return;
    const {connected,profile,cacheScope}=await response.json();
    if (directoryState.mode!=='pending' || !directoryState.loading || !connected || !profile) return;
    const candidates=[requestedView.get('symbol'),accountViews[profile]?.symbol,symbol,'PEPPERSTONE:XAUUSD'];
    const next=candidates.find(code=>typeof code==='string' && isPepperstoneMarket(code));
    if (isAccountSymbol(next) && !Object.hasOwn(assets,next)) registerAccountSymbol(next);
    Object.assign(directoryState,{mode:'opening',profile,cacheScope});
    symbol=next;
    loadChart();
  } catch { /* The directory can still initialize the chart. */ }
}

function marketAvailableForAccount(code) {
  if (directoryState.mode==='linked') return directoryState.codes.has(code);
  return directoryState.mode==='standalone' && Object.hasOwn(assets,code) && !isPepperstoneMarket(code);
}

function showDirectoryNotice(message) {
  $('market-symbol').textContent='…';
  $('market-data-source').textContent=message;
  $('market-data-source').title='';
  setChartLoading(false);
}

function activateDirectory(profile,broker,codes,label=broker,cacheScope=null) {
  const previous=directoryState.mode;
  const bound=previous==='opening' || previous==='linked';
  const changed=bound && (directoryState.profile!==profile || directoryState.cacheScope!==cacheScope);
  const delisted=previous==='linked' && directoryState.codes.has(symbol) && !codes?.has(symbol);
  if (changed || delisted || (previous==='opening' && !codes?.has(symbol) && (drag || stroke)) || (previous==='standalone' && profile)) {
    // Recreate chart and feed state before displaying quotes from another account.
    location.reload();
    return;
  }
  Object.assign(directoryState,{mode:profile?'linked':'standalone',profile,broker,codes,cacheScope,until:Date.now()+120000});
  document.querySelector('.ctrader-accounts').title=label ? 'สลับบัญชี cTrader · '+label : 'เชื่อมต่อหรือสลับบัญชี cTrader';
  const first=previous!=='linked' && previous!=='standalone';
  if (first && profile) {
    const prior=accountViews[profile];
    const favorites=prior?.watchlist ?? (Object.keys(accountViews).length ? [] : standaloneWatchlist);
    watchlist=favorites.filter(code=>codes.has(code));
  }
  if (codes && !codes.size) {
    stopPepperstoneFeed();
    if (data.length) showMarketBars([]);
    showDirectoryNotice(directoryState.message);
    return;
  }
  if (previous==='opening' && codes?.has(symbol) && pepperstoneFeed?.market===symbol) {
    syncAssetHeader();
    $('market-symbol').textContent=assets[symbol].ticker;
    saveMarketView();
    return;
  }
  if (!first && marketAvailableForAccount(symbol)) return;
  const candidates=[requestedView.get('symbol'),accountViews[profile]?.symbol,symbol,'PEPPERSTONE:XAUUSD',codes?.values().next().value,binanceMarket];
  const next=candidates.find(code=>typeof code==='string' && marketAvailableForAccount(code));
  if (next) changeMarket(next,interval);
}

async function loadSymbolDirectory() {
  if (directoryState.loading || Date.now()<directoryState.until) return;
  directoryState.loading=true;
  directoryState.message='กำลังโหลดรายชื่อจาก cTrader…';
  if ($('symbol-dialog').open) renderSymbols();
  try {
    const response=await requestChartAccount('symbols',20000);
    if (!response.ok) {
      const {code}=await response.json();
      if (code==='account-changed') { location.reload(); return; }
      if (code==='disconnected' || code==='sign-in') {
        directoryState.message='เชื่อมต่อบัญชี cTrader เพื่อดูสินทรัพย์ในบัญชี';
        activateDirectory(null,'',null);
        return;
      }
      throw new Error(code || 'unavailable');
    }
    const {symbols,broker,profile,label,cacheScope}=await response.json();
    const codes=new Set();
    for (const row of symbols) {
      const alias='PEPPERSTONE:'+row.alias;
      const code=Object.hasOwn(pepperstoneMarkets,alias) ? alias : ctraderPrefix+row.ticker;
      if (isAccountSymbol(code)) registerAccountSymbol(code,row.name,broker);
      else Object.assign(assets[code],{ticker:row.ticker,broker});
      codes.add(code);
    }
    for (const old of directoryState.codes ?? []) {
      if (isAccountSymbol(old) && old!==symbol && !codes.has(old)) delete assets[old];
    }
    directoryState.message=codes.size ? '' : 'บัญชีนี้ไม่มีสินทรัพย์ที่เปิดใช้งาน';
    activateDirectory(profile,broker,codes,label,cacheScope);
  } catch {
    directoryState.message='โหลดสินทรัพย์ของบัญชีไม่สำเร็จ · เปิด Symbol Search เพื่อลองใหม่';
    if (directoryState.mode==='pending') showDirectoryNotice(directoryState.message);
  } finally {
    directoryState.loading=false;
    if ($('symbol-dialog').open) renderSymbols();
  }
}
