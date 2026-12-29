// Page setup without inline code (the page's security policy allows only this site's own files).
(function(){
  const f = document.getElementById('fontcss');
  if (f){ if (f.sheet) f.media = 'all'; else f.addEventListener('load', () => { f.media = 'all'; }); }
  if (!window.LightweightCharts){
    const l = document.createElement('script'); l.src = 'lwc.js'; l.async = true;
    l.addEventListener('load', () => window.dispatchEvent(new Event('lwc-ready')));
    document.head.append(l);
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
    // when a new version takes over, reload once so it shows straight away
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded){ reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', {updateViaCache:'none'}).then(r => r.update()).catch(() => {});
  }
})();

{
const $ = id => document.getElementById(id);
const when = t => new Date(t*1000).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const store = {get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const OB = 53, WT_DIV_TOP = 45, RSI_DIV_TOP = 60;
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

// ---------- Bitcoin market cycle (four-year halving cycle) ----------
const cycle = (() => {
  const DAY = 86400, ts = s => Date.parse(s + 'T00:00:00Z')/1000;
  const HALVINGS = ['2016-07-09', '2020-05-11', '2024-04-20'].map(ts);
  const NEXT_HALVING = ts('2028-04-15'); // block 1,050,000, estimated from the block rate
  // the 2012 cycle comes before Coinbase's data (approximate Bitstamp figures)
  const EARLY = {halving:ts('2012-11-28'), top:{time:ts('2013-12-04'), price:1163}, low:{time:ts('2015-01-14'), price:152}};
  // Wyckoff's four market stages
  const COL = {acc:'255,138,61', up:'0,255,163', dist:'255,214,10', down:'255,43,214'};
  const NAME = {acc:'Accumulation', up:'Markup', dist:'Distribution', down:'Markdown'};
  const SHORT = {acc:'Accum.', up:'Up', dist:'Dist.', down:'Down'};
  const NOTE = {acc:'Price bases after the cycle low while long-term buyers build positions.', up:'Price trends higher from the base into the cycle top.', dist:'Price tops out in a wide range near the cycle high while early buyers sell.', down:'Price trends lower from the top toward the next cycle low.'};
  const money = n => '$' + Math.round(n).toLocaleString();
  const days = (a, b) => Math.round((b - a)/DAY);
  const mean = a => a.reduce((s, x) => s + x, 0)/a.length;
  let hist = null, live = [], started = false, chart, cs, bs, framed = false, segsShown = [];
  // stage names written across the top of each shaded block, kept in place as the chart moves
  function placeLabels(){
    const box = $('cyLabels'); if (!chart || !box) return; box.textContent = '';
    const ts = chart.timeScale(), W = $('cyChart').clientWidth - 80;
    for (const g of segsShown){
      const x1 = ts.timeToCoordinate(g.a), x2 = ts.timeToCoordinate(g.b - DAY);
      if (x1 == null || x2 == null || x2 < 0 || x1 > W) continue;
      const a = Math.max(0, x1), b = Math.min(W, x2); if (b - a < 30) continue;
      const l = document.createElement('div'); l.className = 'stl ph-' + g.k + (g.proj ? ' proj' : '');
      l.style.left = a + 'px'; l.style.width = (b - a) + 'px'; l.textContent = b - a < 118 ? SHORT[g.k] : NAME[g.k]; l.title = NAME[g.k];
      box.append(l);
    }
  }

  function analyse(c){
    const last = c[c.length-1], now = last.time;
    const cyc = HALVINGS.map((h, k) => {
      const next = HALVINGS[k+1] ?? NEXT_HALVING, cur = k === HALVINGS.length-1;
      const seg = c.filter(x => x.time >= h && x.time < next);
      if (!seg.length) return null;
      // the top is the highest high within about 2.5 years of the halving (a later pre-halving rally
      // can go higher, as in March 2024, but belongs to the next cycle)
      const topSeg = seg.filter(x => x.time <= h + 900*DAY);
      const top = topSeg.reduce((a, x) => x.high > a.high ? x : a);
      const after = seg.filter(x => x.time > top.time);
      const low = after.length ? after.reduce((a, x) => x.low < a.low ? x : a) : null;
      const o = {halving:h, next, cur, top:{time:top.time, price:top.high}, low: low && {time:low.time, price:low.low}};
      // finished cycles are settled; for this one, call the top once price is well off it for months,
      // and the low once it has held for two months with price well above it
      o.topIn = !cur || (now - top.time >= 120*DAY && last.close <= top.high*0.8);
      o.lowIn = !cur || (o.topIn && low && now - low.time >= 60*DAY && last.close >= low.low*1.25);
      return o;
    }).filter(Boolean);
    const up = cyc.filter(x => x.topIn).map(x => days(x.halving, x.top.time));
    const down = cyc.filter(x => x.lowIn).map(x => days(x.top.time, x.low.time));
    // fall back to the 2016 and 2020 cycle averages if the full history hasn't loaded
    const avgUp = up.length ? Math.round(mean(up)) : 537, avgDown = down.length ? Math.round(mean(down)) : 370;
    const cur = cyc[cyc.length-1];
    // Stages, measured the same way for every cycle:
    //   Accumulation  cycle low until the next halving (or until price doubles off the low, if later)
    //   Markup        from there until price first trades within 25% of the coming cycle top
    //   Distribution  the topping range: the time price spends within 25% of the cycle top
    //   Markdown      from the last close within 25% of the top down to the cycle low
    const segs = [], add = (k, a, b, proj) => { if (b > a) segs.push({k, a, b, proj:!!proj}); };
    const firstAt = (a, b, f) => { const x = c.find(x => x.time > a && x.time <= b && f(x)); return x ? x.time : null; };
    const lastAt = (a, b, f) => { let r = null; for (const x of c) if (x.time >= a && x.time <= b && f(x)) r = x.time; return r; };
    let lowT = EARLY.low.time, lowP = EARLY.low.price;
    for (const y of cyc){
      const lvl = y.top.price*0.75;
      const distA = y.topIn ? firstAt(lowT, y.top.time, x => x.high >= lvl) ?? y.top.time : null;
      const upA = Math.min(Math.max(y.halving, firstAt(lowT, now, x => x.close >= lowP*2) ?? now), distA ?? now, now);
      add('acc', lowT, upA); 
      if (!y.topIn){ add('up', upA, now); break; }
      add('up', upA, distA);
      const endT = y.low && y.lowIn ? y.low.time : now;
      const distB = lastAt(y.top.time, endT, x => x.close >= lvl) ?? y.top.time;
      add('dist', distA, distB); add('down', distB, endT);
      if (!y.lowIn) break;
      lowT = y.low.time; lowP = y.low.price;
    }
    const stage = segs[segs.length-1].k;
    // what the timing would look like if past cycles repeated
    let t0 = now;
    if (stage === 'down'){ const e = Math.max(now, cur.top.time + avgDown*DAY); add('down', now, e, true); t0 = e; }
    if (stage !== 'up'){ add('acc', t0, NEXT_HALVING, true); add('up', NEXT_HALVING, NEXT_HALVING + (avgUp - 120)*DAY, true); add('dist', NEXT_HALVING + (avgUp - 120)*DAY, NEXT_HALVING + (avgUp + 60)*DAY, true); }
    else { const e = Math.max(now, cur.halving + (avgUp - 120)*DAY); add('up', now, e, true); add('dist', e, e + 180*DAY, true); add('down', e + 180*DAY, e + 180*DAY + avgDown*DAY, true); }
    const stageAt = t => { const g = segs.find(g => t >= g.a && t < g.b) || (t === now ? segs.find(g => g.b === now) : null); return g ? g.k : t < segs[0].a ? 'acc' : null; };
    return {cyc, cur, segs, stage, stageAt, avgUp, avgDown, now, last};
  }

  function render(){
    const map = new Map();
    for (const x of hist || []) map.set(x.time, x);
    for (const x of live) map.set(x.time, x);
    const c = [...map.values()].sort((a, b) => a.time - b.time);
    if (c.length < 400) return;
    const A = analyse(c), {cur, stage, last, now, avgUp, avgDown} = A;
    $('cyEmpty').hidden = true;
    $('badge-cycle').textContent = NAME[stage];
    const P = $('cyPhase'); P.textContent = NAME[stage]; P.className = 'v ph-' + stage;
    const since = A.segs.filter(g => !g.proj).pop();
    $('cyPhaseNote').textContent = 'Since ' + when(since.a) + '. ' + NOTE[stage];
    const len = days(cur.halving, NEXT_HALVING), d = days(cur.halving, now);
    $('cyDay').textContent = 'Day ' + d.toLocaleString();
    $('cyDayNote').textContent = 'Of about ' + len.toLocaleString() + ' since the ' + when(cur.halving) + ' halving, ' + Math.round(d/len*100) + '% of the way to the next one.';
    $('cyTop').textContent = money(cur.top.price);
    $('cyTopNote').textContent = when(cur.top.time) + ', ' + days(cur.halving, cur.top.time) + ' days after the halving. Price now ' + Math.round((1 - last.close/cur.top.price)*100) + '% below it.';
    if (cur.low){
      $('cyLowK').textContent = cur.lowIn ? 'Cycle low' : 'Cycle low so far';
      $('cyLow').textContent = money(cur.low.price);
      $('cyLowNote').textContent = when(cur.low.time) + ', ' + days(cur.top.time, cur.low.time) + ' days after the top. Price now ' + Math.round((last.close/cur.low.price - 1)*100) + '% above it.';
    } else { $('cyLow').textContent = '—'; $('cyLowNote').textContent = ''; }
    $('cyNext').textContent = 'About ' + new Date(NEXT_HALVING*1000).toLocaleDateString(undefined, {month:'short', year:'numeric', timeZone:'UTC'});
    $('cyNextNote').textContent = 'Roughly ' + days(now, NEXT_HALVING).toLocaleString() + ' days away. The exact date depends on block times.';
    $('cyStatus').textContent = 'In past cycles the top came about ' + avgUp + ' days after the halving and the low about ' + avgDown + ' days after the top. Price now ' + money(last.close) + '.' + (hist ? '' : ' Full history is still loading, so only the last few years show.');

    // progress bar for this cycle
    const bar = $('cyBar'); bar.textContent = '';
    const span = NEXT_HALVING - cur.halving, pct = t => Math.max(0, Math.min(100, (t - cur.halving)/span*100));
    for (const g of A.segs){
      const w = pct(g.b) - pct(g.a); if (w <= 0) continue;
      const s = document.createElement('div'); s.className = 'seg ' + g.k + (g.proj ? ' proj' : ''); s.style.width = w + '%'; s.textContent = w > 11 ? NAME[g.k] : ''; s.title = NAME[g.k] + (g.proj ? ' (if past timing repeats)' : ''); bar.append(s);
    }
    const m = document.createElement('div'); m.className = 'now'; m.style.left = pct(now) + '%';
    const ml = document.createElement('span'); ml.textContent = 'Today'; m.append(ml); bar.append(m);
    const e1 = document.createElement('div'); e1.className = 'end l'; e1.textContent = 'Halving ' + when(cur.halving);
    const e2 = document.createElement('div'); e2.className = 'end r'; e2.textContent = 'Next halving'; bar.append(e1, e2);

    // table of cycles
    const tb = $('cyTable').tBodies[0]; tb.textContent = '';
    const rows = [{halving:EARLY.halving, top:EARLY.top, low:EARLY.low, topIn:true, lowIn:true, approx:true}, ...A.cyc];
    for (const y of rows.reverse()){
      const tr = tb.insertRow(), ap = y.approx ? '≈ ' : '';
      const showTop = y.topIn || y.cur;
      [when(y.halving), showTop ? when(y.top.time) + (y.topIn ? '' : ' (so far)') : '—', showTop ? ap + money(y.top.price) : '—', showTop ? days(y.halving, y.top.time) + ' days' : '—',
       y.low && y.topIn ? when(y.low.time) + (y.lowIn ? '' : ' (so far)') : '—', y.low && y.topIn ? ap + money(y.low.price) : '—', y.low && y.topIn ? days(y.top.time, y.low.time) + ' days' : '—',
       y.low && y.topIn ? '−' + Math.round((1 - y.low.price/y.top.price)*100) + '%' : '—']
        .forEach((v, k) => { const td = tr.insertCell(); td.textContent = v; if (k === 2 || k === 3 || k >= 5) td.className = 'n'; });
    }

    if (!cs) return;
    // future days carry only the projected shading
    const future = [];
    for (let t = last.time + DAY; t <= NEXT_HALVING + avgUp*DAY; t += DAY) future.push(t);
    cs.setData([...c, ...future.map(time => ({time}))]);
    bs.setData([...c.map(x => x.time), ...future].map(t => { const p = A.stageAt(t); if (!p) return {time:t}; const col = `rgba(${COL[p]},${t > now ? .06 : .15})`; return {time:t, value:1, topColor:col, bottomColor:col, lineColor:'rgba(0,0,0,0)'}; }));
    segsShown = A.segs; placeLabels();
    const mk = [];
    for (const y of A.cyc){
      if (map.has(y.halving)) mk.push({time:y.halving, position:'belowBar', color:SUN, shape:'circle', text:'Halving'});
      if (y.topIn) mk.push({time:y.top.time, position:'aboveBar', color:PINK, shape:'arrowDown', text:'Top ' + money(y.top.price)});
      if (y.lowIn && y.low) mk.push({time:y.low.time, position:'belowBar', color:'#00ffa3', shape:'arrowUp', text:'Low ' + money(y.low.price)});
    }
    if (!cur.lowIn && cur.low && cur.topIn) mk.push({time:cur.low.time, position:'belowBar', color:'#00ffa3', shape:'arrowUp', text:'Low so far'});
    cs.setMarkers(mk.sort((a, b) => a.time - b.time));
    if (!framed && hist){ chart.timeScale().fitContent(); framed = true; }
  }

  function start(){
    if (started) return; started = true;
    // wicks more than 50% beyond the candle body are bad exchange prints (one in April 2017) and are trimmed
    fetch('btc-history.json').then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))
      .then(j => { hist = j.candles.map(x => ({time:x[0], open:x[1], high:Math.min(x[2], Math.max(x[1], x[4])*1.5), low:Math.max(x[3], Math.min(x[1], x[4])*0.5), close:x[4]})); render(); })
      .catch(() => { $('cyEmpty').textContent = live.length ? '' : 'Bitcoin price history could not load. Check the connection and reload.'; render(); });
    const go = () => {
      chart = LightweightCharts.createChart($('cyChart'), {layout:{background:{color:'transparent'}, textColor:'#b49cc8', fontFamily:'Hanken Grotesk, system-ui'}, grid:{vertLines:{color:'#160d1e'}, horzLines:{color:'#160d1e'}}, rightPriceScale:{borderColor:'#2a1838', minimumWidth:80, mode:1, scaleMargins:{top:0.1, bottom:0.05}}, timeScale:{borderColor:'#2a1838', minBarSpacing:0.05}, autoSize:true, crosshair:{mode:0}});
      // an area pinned to the top of its own hidden scale paints the phase shading without overlapping bars
      bs = chart.addAreaSeries({priceScaleId:'phase', priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false, lineWidth:1, lineVisible:false, autoscaleInfoProvider:() => ({priceRange:{minValue:0, maxValue:1}})});
      chart.priceScale('phase').applyOptions({scaleMargins:{top:0, bottom:0}, visible:false});
      cs = chart.addCandlestickSeries({upColor:SKY, downColor:VIOLET, wickUpColor:SKY, wickDownColor:VIOLET, borderVisible:false, priceFormat:{type:'price', precision:0, minMove:1}});
      chart.timeScale().subscribeVisibleLogicalRangeChange(() => requestAnimationFrame(placeLabels));
      if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(placeLabels)).observe($('cyChart'));
      render();
    };
    window.LightweightCharts ? go() : window.addEventListener('lwc-ready', go, {once:true});
  }
  return {start, live(all){ live = all; if (started) render(); }};
})();

// ---------- shared: candle chart with Wyckoff stage shading and labels ----------
const STAGE = {
  COL:{acc:'255,138,61', up:'0,255,163', dist:'255,214,10', down:'255,43,214'},
  NAME:{acc:'Accumulation', up:'Markup', dist:'Distribution', down:'Markdown'},
  SHORT:{acc:'Accum.', up:'Up', dist:'Dist.', down:'Down'},
};
function stageChart(chartId, labelsId, dp){
  const DAY = 86400; let chart, cs, bs, segs = [], pending = null, framed = false;
  function place(){
    const box = $(labelsId); if (!chart) return; box.textContent = '';
    const ts = chart.timeScale(), W = $(chartId).clientWidth - 80;
    for (const g of segs){
      const x1 = ts.timeToCoordinate(g.a), x2 = ts.timeToCoordinate(g.b - DAY);
      if (x1 == null || x2 == null || x2 < 0 || x1 > W) continue;
      const a = Math.max(0, x1), b = Math.min(W, x2); if (b - a < 30) continue;
      const l = document.createElement('div'); l.className = 'stl ph-' + g.k + (g.proj ? ' proj' : '');
      l.style.left = a + 'px'; l.style.width = (b - a) + 'px'; l.textContent = b - a < 118 ? STAGE.SHORT[g.k] : STAGE.NAME[g.k]; l.title = STAGE.NAME[g.k];
      box.append(l);
    }
  }
  function draw(d){
    if (!chart){ pending = d; return; }
    const {candles, stageAt, now, markers, future = [], fit} = d;
    cs.setData([...candles, ...future.map(time => ({time}))]);
    bs.setData([...candles.map(x => x.time), ...future].map(t => { const p = stageAt(t); if (!p) return {time:t}; const col = `rgba(${STAGE.COL[p]},${t > now ? .06 : .15})`; return {time:t, value:1, topColor:col, bottomColor:col, lineColor:'rgba(0,0,0,0)'}; }));
    cs.setMarkers(markers.sort((a, b) => a.time - b.time));
    segs = d.segs; place();
    if (!framed && fit){ chart.timeScale().fitContent(); framed = true; }
  }
  const go = () => {
    chart = LightweightCharts.createChart($(chartId), {layout:{background:{color:'transparent'}, textColor:'#b49cc8', fontFamily:'Hanken Grotesk, system-ui'}, grid:{vertLines:{color:'#160d1e'}, horzLines:{color:'#160d1e'}}, rightPriceScale:{borderColor:'#2a1838', minimumWidth:80, mode:1, scaleMargins:{top:0.1, bottom:0.05}}, timeScale:{borderColor:'#2a1838', minBarSpacing:0.05}, autoSize:true, crosshair:{mode:0}});
    bs = chart.addAreaSeries({priceScaleId:'phase', priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false, lineWidth:1, lineVisible:false, autoscaleInfoProvider:() => ({priceRange:{minValue:0, maxValue:1}})});
    chart.priceScale('phase').applyOptions({scaleMargins:{top:0, bottom:0}, visible:false});
    cs = chart.addCandlestickSeries({upColor:SKY, downColor:VIOLET, wickUpColor:SKY, wickDownColor:VIOLET, borderVisible:false, priceFormat:{type:'price', precision:dp, minMove:dp ? 0.01 : 1}});
    chart.timeScale().subscribeVisibleLogicalRangeChange(() => requestAnimationFrame(place));
    if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(place)).observe($(chartId));
    if (pending) draw(pending);
  };
  window.LightweightCharts ? go() : window.addEventListener('lwc-ready', go, {once:true});
  return {draw};
}

// ---------- Nasdaq market cycle (bull and bear markets in QQQ) ----------
const nqCycle = (() => {
  const DAY = 86400, money = n => '$' + Number(n).toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2});
  const days = (a, b) => Math.round((b - a)/DAY), mean = a => a.length ? a.reduce((s, x) => s + x, 0)/a.length : null;
  const NOTE = {acc:'Price bases after the bear market low, before a 20% rise confirms a new bull market.', up:'Price trends higher in a bull market.', dist:'Price tops out in a range within 5% of the bull market high.', down:'Price falls in a bear market, 20% or more from its high.'};
  let hist = null, live = [], started = false, view = null;

  // Bear markets: a close 20% or more below the highest close, lasting until price closes at a new high.
  function bears(c){
    const out = []; let peak = c[0], trough = c[0], inBear = false;
    for (const x of c){
      if (x.close > peak.close){
        if (inBear) out.push({top:peak, low:trough, recovered:x.time});
        peak = x; trough = x; inBear = false;
      } else {
        if (x.close < trough.close) trough = x;
        if (x.close <= peak.close*0.8) inBear = true;
      }
    }
    return {list:out, open: inBear ? {top:peak, low:trough} : null, peak, trough};
  }

  function analyse(c){
    const last = c[c.length-1], now = last.time, B = bears(c);
    const all = [...B.list, ...(B.open ? [B.open] : [])];
    const segs = [], add = (k, a, b) => { if (b > a) segs.push({k, a, b}); };
    const firstAt = (a, b, f) => { const x = c.find(x => x.time > a && x.time <= b && f(x)); return x ? x.time : null; };
    const lastAt = (a, b, f) => { let r = null; for (const x of c) if (x.time >= a && x.time <= b && f(x)) r = x.time; return r; };
    let from = c[0].time, low = null;
    for (const b of all){
      // the bull leg from the last low (or the start of the data) up to this bear's top
      const upA = low ? firstAt(low.time, b.top.time, x => x.close >= low.close*1.2) ?? b.top.time : from;
      if (low) add('acc', low.time, upA);
      const distA = firstAt(upA - 1, b.top.time, x => x.close >= b.top.close*0.95) ?? b.top.time;
      add('up', upA, distA);
      const endT = b === B.open ? now : b.low.time;
      const distB = lastAt(b.top.time, endT, x => x.close >= b.top.close*0.95) ?? b.top.time;
      add('dist', distA, distB); add('down', distB, endT);
      low = b.low; from = b.low.time;
    }
    if (!B.open){
      // the current bull market
      const upA = low ? firstAt(low.time, now, x => x.close >= low.close*1.2) ?? now : from;
      if (low) add('acc', low.time, upA);
      add('up', upA, now);
    }
    const stage = segs[segs.length-1].k;
    const stageAt = t => { const g = segs.find(g => t >= g.a && t < g.b) || (t === now ? segs[segs.length-1] : null); return g ? g.k : null; };
    return {c, last, now, B, segs, stage, stageAt};
  }

  function render(){
    const map = new Map();
    for (const x of hist || []) map.set(x.time, x);
    for (const x of live) map.set(x.time, x);
    const c = [...map.values()].sort((a, b) => a.time - b.time);
    if (c.length < 300) return;
    const A = analyse(c), {last, now, B, stage} = A;
    $('nqEmpty').hidden = true;
    $('badge-nqcycle').textContent = STAGE.NAME[stage];
    const P = $('nqPhase'); P.textContent = STAGE.NAME[stage]; P.className = 'v ph-' + stage;
    $('nqPhaseNote').textContent = 'Since ' + when(A.segs[A.segs.length-1].a) + '. ' + NOTE[stage];
    const hi = B.peak, lastBear = B.list[B.list.length-1];
    $('nqHigh').textContent = money(hi.close);
    $('nqHighNote').textContent = 'Highest close, on ' + when(hi.time) + '. Price now ' + (last.close >= hi.close ? 'at the high.' : Math.round((1 - last.close/hi.close)*1000)/10 + '% below it.');
    if (B.open){
      $('nqBullK').textContent = 'Bear market low so far';
      $('nqBull').textContent = money(B.open.low.close);
      $('nqBullNote').textContent = when(B.open.low.time) + ', ' + Math.round((1 - B.open.low.close/B.open.top.close)*100) + '% below the ' + when(B.open.top.time) + ' high.';
    } else if (lastBear){
      $('nqBullK').textContent = 'Bull market age';
      $('nqBull').textContent = days(lastBear.low.time, now).toLocaleString() + ' days';
      $('nqBullNote').textContent = 'Since the ' + when(lastBear.low.time) + ' low of ' + money(lastBear.low.close) + '. Price now ' + Math.round((last.close/lastBear.low.close - 1)*100) + '% above it.';
    }
    $('nqLine').textContent = money(hi.close*0.8);
    $('nqLineNote').textContent = B.open ? 'Already crossed. A close above ' + money(hi.close) + ' would end this bear market.' : 'A close 20% below the high would start a bear market (Markdown).';
    const drops = B.list.map(b => 1 - b.low.close/b.top.close), lens = B.list.map(b => days(b.top.time, b.low.time)), recs = B.list.map(b => days(b.low.time, b.recovered));
    $('nqAvg').textContent = '−' + Math.round(mean(drops)*100) + '%';
    $('nqAvgNote').textContent = 'Over about ' + Math.round(mean(lens)) + ' days, averaging the ' + B.list.length + ' bear markets since ' + new Date(c[0].time*1000).getUTCFullYear() + '. Getting back to a new high took about ' + Math.round(mean(recs)) + ' more days.';
    $('nqStatus').textContent = 'Price now ' + money(last.close) + '. Bear markets and highs are measured on daily closes.' + (hist ? '' : ' Full history is still loading, so only the last few years show.');

    const tb = $('nqTable').tBodies[0]; tb.textContent = '';
    for (const b of [...B.list, ...(B.open ? [{...B.open, open:true}] : [])].reverse()){
      const tr = tb.insertRow();
      [when(b.top.time), money(b.top.close), when(b.low.time) + (b.open ? ' (so far)' : ''), money(b.low.close), '−' + Math.round((1 - b.low.close/b.top.close)*100) + '%', days(b.top.time, b.low.time) + ' days', b.open ? '—' : days(b.low.time, b.recovered) + ' days']
        .forEach((v, k) => { const td = tr.insertCell(); td.textContent = v; if (k === 1 || k >= 3) td.className = 'n'; });
    }

    const mk = [];
    for (const b of B.list){
      mk.push({time:b.top.time, position:'aboveBar', color:PINK, shape:'arrowDown', text:'Top ' + money(b.top.close)});
      mk.push({time:b.low.time, position:'belowBar', color:'#00ffa3', shape:'arrowUp', text:'Low ' + money(b.low.close)});
    }
    if (B.open){ mk.push({time:B.open.top.time, position:'aboveBar', color:PINK, shape:'arrowDown', text:'Top ' + money(B.open.top.close)}); mk.push({time:B.open.low.time, position:'belowBar', color:'#00ffa3', shape:'arrowUp', text:'Low so far'}); }
    else mk.push({time:hi.time, position:'aboveBar', color:SKY, shape:'circle', text:'High so far'});
    view.draw({candles:c, segs:A.segs, stageAt:A.stageAt, now, markers:mk, fit:!!hist});
  }

  function start(){
    if (started) return; started = true;
    view = stageChart('nqChart', 'nqLabels', 2);
    fetch('qqq-history.json').then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))
      .then(j => { hist = j.candles.map(x => ({time:x[0], open:x[1], high:x[2], low:x[3], close:x[4]})); render(); })
      .catch(() => { if (!live.length) $('nqEmpty').textContent = 'Nasdaq price history could not load. Check the connection and reload.'; render(); });
  }
  return {start, live(all){ live = all; if (started) render(); }};
})();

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
    if (cfg.onData) cfg.onData(res);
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
    for (const d of divs.slice(-15).reverse()){
      const tr = tb.insertRow();
      [when(d.peak), when(d.confirm), d.name, fmt(d.high), fmt(d.prevHigh), d.osc.toFixed(1) + ' vs ' + d.prevOsc.toFixed(1)]
        .forEach((v,k) => { const td = tr.insertCell(); td.textContent = v; if (k >= 3) td.className = 'n'; });
    }
    if (!divs.length){ const td = tb.insertRow().insertCell(); td.colSpan = 6; td.textContent = 'No bearish divergences in range for the indicators ticked.'; }

    // Alert once per new signal; nothing fires for history on first load.
    const sigs = [
      ...divs.map(d => ({t:d.confirm, title:`${cfg.short} bearish divergence (${d.name})`, body:`Daily high ${fmt(d.high)} on ${when(d.peak)} matched or beat ${fmt(d.prevHigh)} on ${when(d.prevPeak)}, while ${d.name} fell from ${d.prevOsc.toFixed(1)} to ${d.osc.toFixed(1)}.`})),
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
  btc: makePanel({id:'btc', short:'BTC', title:'Bitcoin, daily', note:'Coinbase BTC-USD, the same feed as TradingView COINBASE:BTCUSD. The day closes at 7 PM Eastern.', dp:0, every:60000, load:loadBTC, onData:res => cycle.live(res.all),
    failMsg:() => 'No Bitcoin data could load. If you are viewing this inside the Claude app or a file preview, those block live data: download the file and open it in Chrome.'}),
  qqq: makePanel({id:'qqq', short:'QQQ', title:'QQQ (Nasdaq 100), daily', note:'Invesco QQQ daily bars from Twelve Data. A day counts after the market closes; until then today’s bar shows on the chart but isn’t used for signals.', dp:2, every:15*60000, keyed:true, load:loadQQQ, onData:res => nqCycle.live(res.all),
    failMsg:e => /credit|limit|key/i.test(e.message) ? 'The shared demo key is out of requests for now. Paste a free Twelve Data key above to fix it for good.' : 'No QQQ data could load. If you are viewing this inside the Claude app or a file preview, those block live data: open the file in Chrome.'}),
};
panels.cycle = $('panel-cycle'); panels.nqcycle = $('panel-nqcycle');
function show(id){
  if (!panels[id]) id = 'btc';
  for (const k in panels){ panels[k].hidden = k !== id; $('tab-' + k).setAttribute('aria-selected', k === id); }
  TITLE = id === 'qqq' || id === 'nqcycle' ? 'Nasdaq Portfolio Hedge' : 'Crypto Portfolio Hedge';
  $('headline').textContent = TITLE; document.title = TITLE;
  $('tagline').textContent = id === 'qqq'
    ? 'Nasdaq Portfolio Hedge tracks a bearish divergence indicator on QQQ to help long-term stock market holders see when market risk may be rising and learn how hedging works.'
    : id === 'nqcycle'
    ? 'Nasdaq Portfolio Hedge maps the Nasdaq’s bull and bear markets on daily QQQ candles to show which stage of the cycle the market may be in.'
    : id === 'cycle'
    ? 'Crypto Portfolio Hedge maps Bitcoin’s four-year halving cycle on daily candles to show which phase of the cycle the market may be in.'
    : 'Crypto Portfolio Hedge tracks a bearish divergence indicator on Bitcoin to help long-term holders see when market risk may be rising and learn how hedging works.';
  if (id === 'cycle') cycle.start();
  if (id === 'nqcycle') nqCycle.start();
  store.set('vmc_tab', id);
}
['btc','qqq','cycle','nqcycle'].forEach(k => $('tab-' + k).addEventListener('click', () => show(k)));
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
