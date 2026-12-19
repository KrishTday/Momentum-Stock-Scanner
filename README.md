# Momentum Stock Scanner

A minimal dark momentum stock scanner built with React and Vite. Screens equities for low-float, high relative-volume breakouts using the Polygon.io API, with an optional Finnhub float lookup and a built-in simulated mode.

![Momentum Stock Scanner preview](assets/preview.jpg)

## Features

- **Featured Breakout Chart**: Live-updating SVG sparkline with vertical volume histogram bars in muted emerald (`#4ea87b`) alongside a clickable top-4 ticker list.
- **Sortable 5-Pillar Screener**: Scores every ticker `0–5` across relative volume, total volume, gap %, price range, and float, shown as minimal 5-dot signal indicators.
- **Simulated Mode**: Works right out of the box with generated live tick data — no API key needed.
- **Live Polygon.io Mode**: Supply a key in **Criteria** to poll market snapshots every 15s (automatically falls back to comparing the two most recent completed trading sessions on free-tier `403` responses).
- **Optional Float Enrichment**: Add a Finnhub API key to pull share count as a float proxy for shortlisted tickers.
- **Custom Criteria Panel**: Adjust thresholds for RVol, volume, gap %, price range, and max float on the fly.

## Tech Stack

- **Frontend**: React, Vite, JavaScript, CSS, `lucide-react`
- **Data**: Polygon.io API, Finnhub API (optional, keys stay in-session only)

## Running Locally

```bash
git clone https://github.com/KrishTday/Momentum-Stock-Scanner.git
cd Momentum-Stock-Scanner
npm install
npm run dev
```

Open the local URL shown in your terminal (usually `http://localhost:5173`). Click **Criteria** to enter API keys or leave it in Simulated mode.
