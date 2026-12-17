// Page setup without inline code (the page's security policy allows only this site's own files).
(function(){
  const f = document.getElementById('fontcss');
  if (f){ if (f.sheet) f.media = 'all'; else f.addEventListener('load', () => { f.media = 'all'; }); }
  if (!window.LightweightCharts){
    const l = document.createElement('script'); l.src = 'lwc.js'; l.async = true;
    l.addEventListener('load', () => window.dispatchEvent(new Event('lwc-ready')));
    document.head.append(l);
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

{
const $ = id => document.getElementById(id);
const when = t => new Date(t*1000).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const store = {get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const OB = 53, WT_DIV_TOP = 45, RSI_DIV_TOP = 60;
const OK = '#00ffa3';
const PINK = '#ff2bd6', SUN = '#ff8a3d', SKY = '#00f0ff', VIOLET = '#9d4dff';

// ---------- data sources ----------
async function coinbaseBTC(){
  // three 300-day windows fetched at the same time
  const now = Math.floor(Date.now()/1000);
  const parts = await Promise.all([0,1,2].map(async p => {
    const end = now - p*86400*300, start = end - 86400*300;
    const r = await fetch(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${new Date(start*1000).toISOString()}&end=${new Date(end*1000).toISOString()}`, {cache:'no-store'});
    if (!r.ok) throw new Error('Coinbase HTTP ' + r.status);
    return r.json();
  }));
  const rows = parts.flat();
  const seen = new Set();
  return rows.map(x => ({time:x[0], low:x[1], high:x[2], open:x[3], close:x[4]}))
    .filter(x => !seen.has(x.time) && seen.add(x.time)).sort((a,b) => a.time-b.time);
}
async function krakenBTC(){
  const j = await fetch('https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440', {cache:'no-store'}).then(r => r.json());
  if (j.error && j.error.length) throw new Error(j.error.join(', '));
  const key = Object.keys(j.result).find(k => k !== 'last');
  return j.result[key].map(c => ({time:+c[0], open:+c[1], high:+c[2], low:+c[3], close:+c[4]}));
}
async function loadBTC(){
  // the newest candle is today's, still forming
  try { const a = await coinbaseBTC(); return {src:'Coinbase BTC-USD', all:a, closed:a.slice(0,-1)}; }
  catch(e){ const a = await krakenBTC(); return {src:'Kraken BTC/USD (Coinbase unreachable)', all:a, closed:a.slice(0,-1)}; }
}
function nyNow(){
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return {date:`${p.year}-${p.month}-${p.day}`, mins:+p.hour*60 + +p.minute};
}
async function loadQQQ(key){
  const r = await fetch('https://api.twelvedata.com/time_series?symbol=QQQ&interval=1day&outputsize=1000&apikey=' + encodeURIComponent(key || 'demo'), {cache:'no-store'});
  const j = await r.json();
  if (j.status !== 'ok' || !Array.isArray(j.values)) throw new Error(j.message || 'Twelve Data error');
  const all = j.values.map(v => ({day:v.datetime, time:Date.parse(v.datetime + 'T00:00:00Z')/1000, open:+v.open, high:+v.high, low:+v.low, close:+v.close})).sort((a,b) => a.time-b.time);
  const ny = nyNow(), last = all[all.length-1];
  const forming = last.day === ny.date && ny.mins < 16*60 + 30;
  return {src:'Twelve Data QQQ' + (key ? '' : ' (demo key)'), all, closed: forming ? all.slice(0,-1) : all};
}

// ---------- indicators (VuManChu Cipher B defaults) ----------
function ema(a, n){ const k = 2/(n+1), o = []; let p = null; for (const v of a){ p = p == null ? v : v*k + p*(1-k); o.push(p); } return o; }
// Pine-style EMA: seeded with the SMA of the first n values, empty before that
function emaPine(a, n){ const k = 2/(n+1), o = []; let p = null; a.forEach((v, i) => { if (i < n-1) return o.push(null); p = p == null ? a.slice(0, n).reduce((s,x) => s+x, 0)/n : v*k + p*(1-k); o.push(p); }); return o; }
function sma(a, n){ return a.map((_, i) => i < n-1 ? null : a.slice(i-n+1, i+1).reduce((s,v) => s+v, 0)/n); }
function rma(a, n){ const o = []; let p = null; a.forEach((v, i) => { if (i < n-1) return o.push(null); p = p == null ? a.slice(0, n).reduce((s,x) => s+x, 0)/n : (p*(n-1) + v)/n; o.push(p); }); return o; }
function waveTrend(c){
  const src = c.map(x => (x.high+x.low+x.close)/3), esa = ema(src, 9);
  const de = ema(src.map((v,i) => Math.abs(v-esa[i])), 9);
  const ci = src.map((v,i) => de[i] ? (v-esa[i])/(0.015*de[i]) : 0);
  const wt1 = ema(ci, 12);
  return {wt1, wt2: sma(wt1, 3)};
}
function rsi(c, n = 14){
  const ch = c.map((x,i) => i ? x.close - c[i-1].close : 0);
  const up = rma(ch.map(v => Math.max(v,0)), n), dn = rma(ch.map(v => Math.max(-v,0)), n);
  return up.map((u,i) => u == null ? null : dn[i] === 0 ? 100 : u === 0 ? 0 : 100 - 100/(1 + u/dn[i]));
}
function moneyFlow(c){ return sma(c.map(x => x.high - x.low ? (x.close - x.open)/(x.high - x.low)*175 : 0), 60).map(v => v == null ? null : v - 2.5); }
// VuManChu f_findDivs, bearish side: 5-bar fractal top in the indicator, confirmed 2 bars later.
// Rule: high at peak >= high at previous peak, indicator at peak < indicator at previous peak.
function bearDivs(c, s, top, name){
  const out = []; let prev = null;
  for (let i = 4; i < c.length; i++){
    const w = [s[i-4], s[i-3], s[i-2], s[i-1], s[i]];
    if (w.some(v => v == null)) continue;
    if (!(w[0] < w[2] && w[1] < w[2] && w[2] > w[3] && w[2] > w[4])) continue;
    if (top != null && w[2] < top) continue;
    const pk = {i:i-2, high:c[i-2].high, osc:w[2]};
    if (prev && pk.high >= prev.high && pk.osc < prev.osc)
      out.push({name, peak:c[pk.i].time, confirm:c[i].time, high:pk.high, prevHigh:prev.high, prevPeak:c[prev.i].time, osc:pk.osc, prevOsc:prev.osc});
    prev = pk;
  }
  return out;
}
function sellDots(c, wt){
  const {wt1, wt2} = wt, dots = []; let prev = null;
  for (let i = 30; i < c.length; i++){
    if (wt2[i] == null || wt2[i-1] == null) continue;
    const d0 = wt1[i-1]-wt2[i-1], d1 = wt1[i]-wt2[i];
    if (((d0 > 0 && d1 <= 0) || (d0 < 0 && d1 >= 0)) && d1 <= 0 && wt2[i] >= OB){
      dots.push({time:c[i].time, close:c[i].close, hit: !!prev && c[i].close >= prev.close, ref: prev ? prev.close : null});
      prev = c[i];
    }
  }
  return dots;
}

// ---------- alerts ----------
let audioCtx = null, flash = null;
function beep(){
  try{
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    [0, .25, .5].forEach(t => { const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination); g.gain.setValueAtTime(.2, audioCtx.currentTime+t); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime+t+.2); o.start(audioCtx.currentTime+t); o.stop(audioCtx.currentTime+t+.22); });
  }catch(e){}
}
let TITLE = document.title;
function fire(title, body){
  const box = $('alertBox'); box.textContent = title + ' ' + body; box.classList.add('show');
  beep();
  if ('Notification' in window && Notification.permission === 'granted'){ try{ new Notification(title, {body, requireInteraction:true}); }catch(e){} }
  clearInterval(flash); let on = false;
  flash = setInterval(() => { document.title = (on = !on) ? '🔴 BEARISH DIVERGENCE' : TITLE; }, 1000);
  setTimeout(() => { clearInterval(flash); document.title = TITLE; }, 60000);
}
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const NO_NOTIFY = IOS || /Tesla/i.test(navigator.userAgent) || !('Notification' in window);
function alertState(){
  if (NO_NOTIFY){ $('tAlerts').textContent = 'Not available in this browser. Keep the page open on your Mac for alerts.'; $('enable').hidden = true; $('test').hidden = true; return; }
  const p = 'Notification' in window ? Notification.permission : 'unsupported';
  $('tAlerts').textContent = p === 'granted' ? 'On' : p === 'denied' ? 'Notifications blocked, banner and sound only' : store.get('vmc_armed', false) ? 'Sound only' : 'Off';
}
$('enable').addEventListener('click', async () => {
  try{ audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); }catch(e){}
  store.set('vmc_armed', true);
  if ('Notification' in window && Notification.permission === 'default'){ try{ await Notification.requestPermission(); }catch(e){} }
  alertState();
});
$('test').addEventListener('click', () => fire('Test: bearish divergence', 'This is what a real alert looks like.'));

// ---------- one panel per symbol ----------
function makePanel(cfg){
  const el = $('panelTpl').content.firstElementChild.cloneNode(true);
  el.id = 'panel-' + cfg.id; $('panels').append(el);
  const q = s => el.querySelector(s);
  const fmt = n => n == null ? '—' : '$' + Number(n).toLocaleString(undefined,{minimumFractionDigits:cfg.dp, maximumFractionDigits:cfg.dp});
  q('.ptitle').textContent = cfg.title; q('.pnote').textContent = cfg.note;
  const boxes = [...el.querySelectorAll('.checks input')];
  const saved = store.get('vmc_checks_' + cfg.id, cfg.id === 'btc' ? store.get('vmc_checks', null) : null);
  if (saved) boxes.forEach(b => b.checked = !!saved[b.dataset.k]);
  const on = k => boxes.find(b => b.dataset.k === k).checked;
  boxes.forEach(b => b.addEventListener('change', () => { const o = {}; boxes.forEach(x => o[x.dataset.k] = x.checked); store.set('vmc_checks_' + cfg.id, o); lastRes ? render(lastRes, false) : tick(); }));
  if (cfg.keyed){
    q('.keybox').hidden = false; q('.key').value = store.get('vmc_tdkey', '');
    q('.key').addEventListener('change', () => { store.set('vmc_tdkey', q('.key').value.trim()); tick(); });
  }

  let pc, ps, oc, w1, w2, e50, e200, g50, g200, lines = [], framed = false, hasData = false, lastShown = null;
  // the chart library loads in parallel; numbers and the table don't wait for it
  const whenLib = cb => window.LightweightCharts ? cb() : window.addEventListener('lwc-ready', cb, {once:true});
  whenLib(() => {
    const opt = {layout:{background:{color:'transparent'}, textColor:'#b49cc8', fontFamily:'Hanken Grotesk, system-ui'}, grid:{vertLines:{color:'#160d1e'}, horzLines:{color:'#160d1e'}}, rightPriceScale:{borderColor:'#2a1838', minimumWidth:80}, timeScale:{borderColor:'#2a1838'}, autoSize:true, crosshair:{mode:0}};
    pc = LightweightCharts.createChart(q('.pchart'), opt);
    ps = pc.addCandlestickSeries({upColor:SKY, downColor:VIOLET, wickUpColor:SKY, wickDownColor:VIOLET, borderVisible:false, priceFormat:{type:'price', precision:cfg.dp, minMove:cfg.dp ? 0.01 : 1}});
    oc = LightweightCharts.createChart(q('.ochart'), opt);
    const glowOpt = {lineWidth:8, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false};
    g50 = pc.addLineSeries({...glowOpt, color:'rgba(212,36,178,.16)'});
    g200 = pc.addLineSeries({...glowOpt, color:'rgba(212,115,51,.16)'});
    e50 = pc.addLineSeries({color:'#d424b2', lineWidth:3, priceLineVisible:false, lastValueVisible:true, crosshairMarkerVisible:false, title:'EMA 50'});
    e200 = pc.addLineSeries({color:'#d47333', lineWidth:3, priceLineVisible:false, lastValueVisible:true, crosshairMarkerVisible:false, title:'EMA 200'});
    w1 = oc.addLineSeries({color:SKY, lineWidth:2, priceLineVisible:false, lastValueVisible:false});
    w2 = oc.addLineSeries({color:VIOLET, lineWidth:2, priceLineVisible:false, lastValueVisible:false});
    w2.createPriceLine({price:OB, color:PINK, lineStyle:2, lineWidth:1, axisLabelVisible:false});
    w2.createPriceLine({price:-OB, color:SUN, lineStyle:2, lineWidth:1, axisLabelVisible:false});
    let syncing = false;
    const sync = (a, b) => a.timeScale().subscribeVisibleLogicalRangeChange(r => { if (syncing || !r) return; syncing = true; b.timeScale().setVisibleLogicalRange(r); syncing = false; });
    sync(pc, oc); sync(oc, pc);
    if (lastShown) render(lastShown.res, lastShown.cached, true);
  });
  const seg = (chart, a, b) => { const l = chart.addLineSeries({color:'#ffffff', lineStyle:2, lineWidth:2, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false}); l.setData([a, b]); lines.push([chart, l]); };

  const CK = 'vmc_cache_' + cfg.id; let lastRes = null;
  async function tick(){
    let res;
    try { res = await cfg.load(cfg.keyed ? store.get('vmc_tdkey', '') : null); }
    catch(e){
      if (!hasData) q('.empty').textContent = cfg.failMsg(e);
      q('.status').textContent = cfg.failMsg(e) + ' Retrying automatically.'; return;
    }
    // keep a compact copy so the next visit can draw instantly
    const pack = a => a.map(x => [x.time, x.open, x.high, x.low, x.close]);
    store.set(CK, {src:res.src, at:Date.now(), all:pack(res.all), nClosed:res.closed.length});
    lastRes = res; render(res, false);
  }
  function renderCached(){
    const k = store.get(CK, null);
    if (!k || !k.all || !k.all.length) return;
    const all = k.all.map(x => ({time:x[0], open:x[1], high:x[2], low:x[3], close:x[4]}));
    render({src:k.src, all, closed:all.slice(0, k.nClosed), at:k.at}, true);
  }
  function render(res, cached, redraw){
    hasData = true; lastShown = {res, cached};
    const {all, closed:c} = res, live = all[all.length-1];
    const wt = waveTrend(c);
    const divs = [
      ...(on('useWt') ? bearDivs(c, wt.wt2, WT_DIV_TOP, 'WaveTrend') : []),
      ...(on('useRsi') ? bearDivs(c, rsi(c), RSI_DIV_TOP, 'RSI') : []),
      ...(on('useMfi') ? bearDivs(c, moneyFlow(c), null, 'Money flow') : []),
    ].sort((a,b) => a.confirm - b.confirm);
    const dots = sellDots(c, wt), lastDiv = divs[divs.length-1];

    q('.empty').hidden = true;
    q('.price').textContent = fmt(live.close);
    q('.last').textContent = lastDiv ? when(lastDiv.peak) : 'None in range';
    q('.ref').textContent = lastDiv ? fmt(lastDiv.high) : '—';
    const n = wt.wt1.length-1;
    const ema50 = emaPine(all.map(x => x.close), 50), ema200 = emaPine(all.map(x => x.close), 200);
    // Risk state. A confirmed bearish divergence raises risk. The all-clear comes when, after that,
    // a daily close falls below the 50-day EMA and a later daily close returns above it.
    const clears = []; let risk = null, dipped = false, di = 0;
    for (let i = 0; i < c.length; i++){
      while (di < divs.length && divs[di].confirm <= c[i].time){ risk = divs[di]; dipped = false; di++; }
      if (!risk || c[i].time <= risk.confirm || ema50[i] == null) continue;
      if (c[i].close < ema50[i]) dipped = true;
      else if (dipped){ clears.push({time:c[i].time, close:c[i].close, ema:ema50[i], div:risk}); risk = null; }
    }
    const rb = q('.risk');
    rb.className = 'risk ' + (risk ? 'elevated' : 'normal');
    rb.querySelector('.rw').textContent = risk ? 'Risk: Elevated' : 'Risk: Normal';
    rb.querySelector('.rwhy').textContent = risk
      ? `Bearish divergence confirmed ${when(risk.confirm)}. All clear after a daily close dips below the 50-day EMA and then closes back above it.`
      : clears.length ? `All clear since ${when(clears[clears.length-1].time)}, when price closed back above the 50-day EMA.` : 'No active bearish divergence.';
    const l50 = ema50[ema50.length-1], l200 = ema200[ema200.length-1];
    q('.emas').textContent = fmt(l50) + ' / ' + fmt(l200);
    q('.emanote').textContent = l50 == null || l200 == null ? '' : (live.close >= l50 ? 'Price above 50' : 'Price below 50') + ', ' + (live.close >= l200 ? 'above 200' : 'below 200') + '. ' + (l50 >= l200 ? '50 above 200' : '50 below 200') + '.';
    q('.wt').textContent = wt.wt1[n].toFixed(1) + ' / ' + (wt.wt2[n] ?? 0).toFixed(1);
    q('.status').textContent = cached
      ? `Showing saved data from ${new Date(res.at).toLocaleTimeString()} while live prices load…`
      : `Updated ${new Date().toLocaleTimeString()} from ${res.src}. Latest closed day: ${when(c[c.length-1].time)}.`;
    $('badge-' + cfg.id).textContent = fmt(live.close);

    if (ps){
      ps.setData(all);
      const d50 = ema50.map((v,i) => v == null ? null : {time:all[i].time, value:v}).filter(Boolean);
      const d200 = ema200.map((v,i) => v == null ? null : {time:all[i].time, value:v}).filter(Boolean);
      e50.setData(d50); g50.setData(d50); e200.setData(d200); g200.setData(d200);
      w1.setData(wt.wt1.map((v,i) => ({time:c[i].time, value:v})));
      w2.setData(wt.wt2.map((v,i) => v == null ? null : {time:c[i].time, value:v}).filter(Boolean));
      ps.setMarkers([
        ...divs.map(d => ({time:d.peak, position:'aboveBar', color:PINK, shape:'arrowDown', text:'Bear div' + (d.name === 'WaveTrend' ? '' : ' ' + d.name)})),
        ...dots.map(d => ({time:d.time, position:'aboveBar', color:SUN, shape:'circle'})),
        ...clears.map(k => ({time:k.time, position:'belowBar', color:OK, shape:'arrowUp', text:'All clear'})),
      ].sort((a,b) => a.time - b.time));
      w2.setMarkers(dots.map(d => ({time:d.time, position:'inBar', color:SUN, shape:'circle'})));
      lines.forEach(([ch, l]) => ch.removeSeries(l)); lines = [];
      for (const d of divs.slice(-25)){
        seg(pc, {time:d.prevPeak, value:d.prevHigh}, {time:d.peak, value:d.high});
        if (d.name === 'WaveTrend') seg(oc, {time:d.prevPeak, value:d.prevOsc}, {time:d.peak, value:d.osc});
      }
      if (!framed){ pc.timeScale().setVisibleLogicalRange({from:all.length-200, to:all.length+3}); framed = true; }
    }

    const tb = q('.log').tBodies[0]; tb.textContent = '';
    const rows = [...divs.map(d => ({t:d.confirm, d})), ...clears.map(k => ({t:k.time, k}))].sort((x,y) => y.t - x.t).slice(0, 20);
    for (const r of rows){
      const tr = tb.insertRow();
      const cells = r.d
        ? [when(r.d.peak), when(r.d.confirm), r.d.name, fmt(r.d.high), fmt(r.d.prevHigh), r.d.osc.toFixed(1) + ' vs ' + r.d.prevOsc.toFixed(1)]
        : ['—', when(r.k.time), 'All clear', fmt(r.k.close), '50 EMA ' + fmt(r.k.ema), 'Back above 50 EMA'];
      cells.forEach((v,k) => { const td = tr.insertCell(); td.textContent = v; if (k >= 3) td.className = 'n'; });
      if (r.k) tr.className = 'clear';
    }
    if (!divs.length){ const td = tb.insertRow().insertCell(); td.colSpan = 6; td.textContent = 'No bearish divergences in range for the indicators ticked.'; }

    // Alert once per new signal; nothing fires for history on first load.
    const sigs = [
      ...divs.map(d => ({t:d.confirm, title:`${cfg.short} bearish divergence (${d.name})`, body:`Daily high ${fmt(d.high)} on ${when(d.peak)} matched or beat ${fmt(d.prevHigh)} on ${when(d.prevPeak)}, while ${d.name} fell from ${d.prevOsc.toFixed(1)} to ${d.osc.toFixed(1)}.`})),
      ...clears.map(k => ({t:k.time, title:`${cfg.short} all clear`, body:`Daily close ${fmt(k.close)} on ${when(k.time)} returned above the 50-day EMA (${fmt(k.ema)}) after the bearish divergence of ${when(k.div.peak)}.`})),
      ...(on('useDot') ? dots.filter(d => d.hit).map(d => ({t:d.time, title:`${cfg.short} red sell dot at a higher or equal price`, body:`Close ${fmt(d.close)} on ${when(d.time)}, previous red dot ${fmt(d.ref)}.`})) : []),
    ];
    if (cached || redraw) return;
    const sk = cfg.id === 'btc' ? 'vmc_seen2' : 'vmc_seen_' + cfg.id;
    const seen = store.get(sk, null);
    if (seen == null){ store.set(sk, c[c.length-1].time); return; }
    const fresh = sigs.filter(s => s.t > seen);
    if (fresh.length){
      store.set(sk, Math.max(...fresh.map(s => s.t)));
      const s = fresh[fresh.length-1]; fire(s.title, s.body);
    }
  }
  renderCached();
  setTimeout(() => { tick(); setInterval(tick, cfg.every); }, store.get('vmc_tab', 'btc') === cfg.id ? 0 : 2500);
  return el;
}

const panels = {
  btc: makePanel({id:'btc', short:'BTC', title:'Bitcoin, daily', note:'Coinbase BTC-USD, the same feed as TradingView COINBASE:BTCUSD. The day closes at 7 PM Eastern.', dp:0, every:60000, load:loadBTC,
    failMsg:() => 'No Bitcoin data could load. If you are viewing this inside the Claude app or a file preview, those block live data: download the file and open it in Chrome.'}),
  qqq: makePanel({id:'qqq', short:'QQQ', title:'QQQ (Nasdaq 100), daily', note:'Invesco QQQ daily bars from Twelve Data. A day counts after the market closes; until then today’s bar shows on the chart but isn’t used for signals.', dp:2, every:15*60000, keyed:true, load:loadQQQ,
    failMsg:e => /credit|limit|key/i.test(e.message) ? 'The shared demo key is out of requests for now. Paste a free Twelve Data key above to fix it for good.' : 'No QQQ data could load. If you are viewing this inside the Claude app or a file preview, those block live data: open the file in Chrome.'}),
};
function show(id){
  for (const k in panels){ panels[k].hidden = k !== id; $('tab-' + k).setAttribute('aria-selected', k === id); }
  TITLE = id === 'qqq' ? 'Nasdaq Portfolio Hedge' : 'Crypto Portfolio Hedge';
  $('headline').textContent = TITLE; document.title = TITLE;
  $('tagline').textContent = id === 'qqq'
    ? 'Nasdaq Portfolio Hedge tracks a bearish divergence indicator on QQQ to help long-term stock market holders see when market risk may be rising and learn how hedging works.'
    : 'Crypto Portfolio Hedge tracks a bearish divergence indicator on Bitcoin to help long-term holders see when market risk may be rising and learn how hedging works.';
  store.set('vmc_tab', id);
}
['btc','qqq'].forEach(k => $('tab-' + k).addEventListener('click', () => show(k)));
show(store.get('vmc_tab', 'btc'));
// When hosted next to the daily checker, show when phone alerts last ran.
fetch('status.json', {cache:'no-store'}).then(r => r.ok ? r.json() : null).then(st => {
  if (!st) return;
  for (const k of ['btc','qqq']){
    if (!st[k] || !panels[k]) continue;
    const p = document.createElement('p'); p.className = 'sub';
    p.textContent = 'Daily signal check last ran ' + new Date(st[k].checked).toLocaleString() + ' for the day ' + st[k].lastClosedDay + '.';
    panels[k].querySelector('.status').after(p);
  }
}).catch(() => {});
alertState();
}
