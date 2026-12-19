# Momentum Stock Scanner

I built this to practice working with live market data and polling APIs on the frontend without a backend. It screens for low-float, high relative-volume breakouts using Polygon.io, lets you optionally pull float data from Finnhub, and runs in simulated mode if you just want to try it out without API keys.

![Momentum Stock Scanner preview](assets/preview.jpg)

## What it does

- **Featured breakout chart** — live SVG sparkline with volume bars paired with a top-4 list you can click through to inspect different tickers.
- **5-pillar screener** — scores each stock from `0` to `5` across relative volume, total volume, gap %, price range, and float, shown as simple dots in the Signal column.
- **Simulated mode** — works right away with fake live ticks, no keys needed.
- **Live mode (Polygon.io)** — drop a key in **Criteria** to poll real snapshots every 15s. If you're on the free tier and hit a `403`, it automatically falls back to comparing the last two completed trading days.
- **Float lookup (Finnhub)** — optional key to pull share count as a rough float proxy.
- **Tweakable criteria** — sliders for RVol, volume, gap %, price range, and max float so you can filter however you like.

## Stack

- **Frontend:** React, Vite, JavaScript, CSS, `lucide-react`
- **APIs:** Polygon.io, Finnhub (optional, keys stay in memory only)

## Running it locally

```bash
git clone https://github.com/KrishTday/Momentum-Stock-Scanner.git
cd Momentum-Stock-Scanner
npm install
npm run dev
```

Open the URL printed in your terminal (usually `http://localhost:5173`). Click **Criteria** to add API keys, or just leave it in simulated mode.
