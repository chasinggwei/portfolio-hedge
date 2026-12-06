# Portfolio Hedge

Daily VuManChu Cipher B regular bearish divergence signals for Bitcoin and QQQ.

- `docs/` is the dashboard, served by GitHub Pages. Open it in Safari on iPhone and use Share › Add to Home Screen.
- `check.mjs` runs on a schedule (`.github/workflows/hedge-alerts.yml`) after each daily close and sends a push notification through [ntfy](https://ntfy.sh) when a divergence confirms.

## Setup

1. Settings › Secrets and variables › Actions › New repository secret: `NTFY_TOPIC` = your private ntfy topic name.
   Optional: `TWELVE_DATA_KEY` = a free Twelve Data API key for QQQ.
   Optional variable `INDICATORS` = `wt` (default), or e.g. `wt,rsi,mfi`.
2. Settings › Pages › Deploy from a branch › `main`, folder `/docs`.
3. Actions › Hedge alerts › Run workflow › `test` to send a test notification.
