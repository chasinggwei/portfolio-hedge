// Saves Bitcoin's full daily price history (Coinbase BTC-USD, from July 2015) to one small file,
// so the market cycle tab can draw every cycle without making dozens of requests from the browser.
//   node scripts/btc-history.mjs docs/btc-history.json
import { writeFileSync } from 'node:fs';

const out = process.argv[2] || 'docs/btc-history.json';
const DAY = 86400, START = Date.UTC(2015, 6, 20) / 1000, now = Math.floor(Date.now() / 1000);
const wait = ms => new Promise(r => setTimeout(r, ms));
const rows = new Map();
for (let s = START; s < now; s += DAY * 300) {
  const e = Math.min(s + DAY * 299, now);
  const url = `https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${new Date(s * 1000).toISOString()}&end=${new Date(e * 1000).toISOString()}`;
  let j = null;
  for (let t = 0; t < 4 && !j; t++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'portfolio-hedge' } }).catch(() => null);
    if (r && r.ok) j = await r.json(); else await wait(1500 * (t + 1));
  }
  if (!Array.isArray(j)) throw new Error('Coinbase request failed: ' + url);
  // Coinbase rows are [time, low, high, open, close, volume]; saved as [time, open, high, low, close]
  for (const x of j) rows.set(x[0], [x[0], x[3], x[2], x[1], x[4]]);
  await wait(250);
}
const today = Math.floor(now / DAY) * DAY; // today's candle is still forming
const r2 = v => Math.round(v * 100) / 100;
const candles = [...rows.values()].filter(x => x[0] < today).sort((a, b) => a[0] - b[0])
  // trim bad exchange prints: a wick more than 50% beyond the candle body (one in April 2017)
  .map(x => [x[0], r2(x[1]), r2(Math.min(x[2], Math.max(x[1], x[4]) * 1.5)), r2(Math.max(x[3], Math.min(x[1], x[4]) * 0.5)), r2(x[4])]);
if (candles.length < 3500) throw new Error('Only ' + candles.length + ' days came back, not saving');
writeFileSync(out, JSON.stringify({ src: 'Coinbase BTC-USD daily', updated: new Date().toISOString(), candles }));
console.log('Saved', candles.length, 'days to', out);
