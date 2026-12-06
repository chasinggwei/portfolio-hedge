// Portfolio Hedge daily checker.
// Runs after each daily close, finds VuManChu Cipher B regular bearish divergences
// confirmed on the day that just closed, and sends a push notification through ntfy.
//   node check.mjs btc      Bitcoin (Coinbase BTC-USD daily)
//   node check.mjs qqq      QQQ (Twelve Data daily)
//   node check.mjs test     send a test notification
// Env: NTFY_TOPIC (required to send), TWELVE_DATA_KEY (optional, demo key otherwise),
//      INDICATORS (comma list of wt,rsi,mfi; default wt), DRY_RUN=1 to print instead of sending,
//      AS_OF=YYYY-MM-DD to check a past day (testing).
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const WT_DIV_TOP = 45, RSI_DIV_TOP = 60, OB = 53;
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


const day = t => new Date(t*1000).toISOString().slice(0,10);
const money = (n, dp) => '$' + Number(n).toLocaleString('en-US', {minimumFractionDigits:dp, maximumFractionDigits:dp});

async function coinbaseBTC(){
  let rows = [], end = Math.floor(Date.now()/1000);
  for (let p = 0; p < 3; p++){
    const start = end - 86400*300;
    const r = await fetch(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${new Date(start*1000).toISOString()}&end=${new Date(end*1000).toISOString()}`, {headers:{'User-Agent':'portfolio-hedge-checker'}});
    if (!r.ok) throw new Error('Coinbase HTTP ' + r.status);
    rows = rows.concat(await r.json());
    end = start;
  }
  const seen = new Set();
  return rows.map(x => ({time:x[0], low:x[1], high:x[2], open:x[3], close:x[4]}))
    .filter(x => !seen.has(x.time) && seen.add(x.time)).sort((a,b) => a.time-b.time);
}
async function twelveQQQ(){
  const key = process.env.TWELVE_DATA_KEY || 'demo';
  const j = await fetch('https://api.twelvedata.com/time_series?symbol=QQQ&interval=1day&outputsize=1000&apikey=' + encodeURIComponent(key)).then(r => r.json());
  if (j.status !== 'ok') throw new Error('Twelve Data: ' + (j.message || 'error'));
  return j.values.map(v => ({time:Date.parse(v.datetime + 'T00:00:00Z')/1000, open:+v.open, high:+v.high, low:+v.low, close:+v.close})).sort((a,b) => a.time-b.time);
}
function nyToday(){
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return {date:`${p.year}-${p.month}-${p.day}`, mins:+p.hour*60 + +p.minute};
}

async function push(title, body, tags){
  const topic = process.env.NTFY_TOPIC;
  if (process.env.DRY_RUN || !topic){ console.log(`[${topic ? 'dry run' : 'no NTFY_TOPIC'}] ${title}\n${body}`); return; }
  const r = await fetch('https://ntfy.sh/' + encodeURIComponent(topic), {method:'POST', body, headers:{Title:title, Priority:'high', Tags:tags}});
  if (!r.ok) throw new Error('ntfy HTTP ' + r.status);
  console.log('Sent: ' + title);
}

const ASSETS = {
  btc: {name:'Bitcoin', short:'BTC', dp:0, hedge:'Hedge idea: perps on Bitcoin or options on $MSTR.',
    load: async () => { const a = await coinbaseBTC(); return a.slice(0, -1); }},          // newest candle is today's, still forming
  qqq: {name:'QQQ (Nasdaq 100)', short:'QQQ', dp:2, hedge:'Hedge idea: Nasdaq perps or options on $TQQQ.',
    load: async () => { const a = await twelveQQQ(), ny = nyToday(), last = a[a.length-1];
      return day(last.time) === ny.date && ny.mins < 16*60 + 30 ? a.slice(0, -1) : a; }},
};

async function check(id){
  const A = ASSETS[id];
  let c = await A.load();
  if (process.env.AS_OF) c = c.filter(x => day(x.time) <= process.env.AS_OF);
  const last = c[c.length-1];
  const use = (process.env.INDICATORS || 'wt').split(',').map(s => s.trim().toLowerCase());
  const wt = waveTrend(c);
  const divs = [
    ...(use.includes('wt') ? bearDivs(c, wt.wt2, WT_DIV_TOP, 'WaveTrend') : []),
    ...(use.includes('rsi') ? bearDivs(c, rsi(c), RSI_DIV_TOP, 'RSI') : []),
    ...(use.includes('mfi') ? bearDivs(c, moneyFlow(c), null, 'Money flow') : []),
  ];
  const e50 = emaPine(c.map(x => x.close), 50).at(-1), e200 = emaPine(c.map(x => x.close), 200).at(-1);
  const today = divs.filter(d => d.confirm === last.time);
  // QQQ: only alert on the day the bar closed, so weekend or holiday reruns stay quiet
  const fresh = id === 'qqq' && !process.env.AS_OF && day(last.time) !== nyToday().date ? [] : today;
  for (const d of fresh){
    await push(`${A.short} bearish divergence (${d.name})`,
      `Daily high ${money(d.high, A.dp)} on ${day(d.peak)} matched or beat ${money(d.prevHigh, A.dp)} on ${day(d.prevPeak)}, while ${d.name} fell from ${d.prevOsc.toFixed(1)} to ${d.osc.toFixed(1)}. ` +
      `Close ${money(last.close, A.dp)}; 50 EMA ${money(e50, A.dp)}, 200 EMA ${money(e200, A.dp)}. ${A.hedge}`, 'warning,chart_with_downwards_trend');
  }
  const lastDiv = divs.sort((a,b) => a.confirm - b.confirm).at(-1);
  console.log(`${A.name}: last closed day ${day(last.time)}, close ${money(last.close, A.dp)}, signals today: ${fresh.length}. Last divergence peak: ${lastDiv ? day(lastDiv.peak) : 'none'}.`);
  return {checked:new Date().toISOString(), lastClosedDay:day(last.time), close:last.close, ema50:e50, ema200:e200,
    signalsToday:fresh.length, lastDivergence: lastDiv ? {indicator:lastDiv.name, peak:day(lastDiv.peak), confirmed:day(lastDiv.confirm), high:lastDiv.high, prevHigh:lastDiv.prevHigh} : null};
}

const arg = (process.argv[2] || '').toLowerCase();
if (arg === 'test'){
  await push('Portfolio Hedge test', 'Push alerts are working. You will get one here when a daily bearish divergence confirms.', 'white_check_mark');
} else if (ASSETS[arg]){
  const res = await check(arg);
  const file = process.env.STATUS_FILE;
  if (file){
    const status = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    status[arg] = res; writeFileSync(file, JSON.stringify(status, null, 2) + '\n');
  }
} else {
  console.error('Usage: node check.mjs btc|qqq|test'); process.exit(1);
}
