// Saves about 20 years of QQQ daily prices (Twelve Data) to one small file for the Nasdaq cycle tab.
//   TWELVE_DATA_KEY=... node scripts/qqq-history.mjs docs/qqq-history.json
import { writeFileSync } from 'node:fs';

const out = process.argv[2] || 'docs/qqq-history.json';
const key = process.env.TWELVE_DATA_KEY || 'demo';
const url = 'https://api.twelvedata.com/time_series?symbol=QQQ&interval=1day&outputsize=5000&order=ASC&apikey=' + encodeURIComponent(key);
const j = await fetch(url).then(r => r.json());
if (j.status !== 'ok' || !Array.isArray(j.values)) throw new Error('Twelve Data: ' + (j.message || 'no data'));
const r2 = v => Math.round(+v * 100) / 100;
const candles = j.values.map(v => [Date.parse(v.datetime + 'T00:00:00Z') / 1000, r2(v.open), r2(v.high), r2(v.low), r2(v.close)])
  .sort((a, b) => a[0] - b[0]);
if (candles.length < 2500) throw new Error('Only ' + candles.length + ' days came back, not saving');
writeFileSync(out, JSON.stringify({ src: 'Twelve Data QQQ daily', updated: new Date().toISOString(), candles }));
console.log('Saved', candles.length, 'days to', out, 'from', j.values[0].datetime);
