import { useState, useEffect, useMemo, useRef, memo } from "react";
import { Settings2, Key } from "lucide-react";

async function parsePolygonError(res) {
  const status = res.status;
  try {
    const j = await res.json();
    return { status, message: j.message || j.error || JSON.stringify(j) };
  } catch {
    return { status, message: await res.text() };
  }
}

async function fetchPolygonSnapshot(apiKey) {
  const url = `https://api.polygon.io/v2/snapshot/locale/us/markets/stocks/tickers?apiKey=${apiKey}`;
  const res = await fetch(url);
  if (!res.ok) {
    const { status, message } = await parsePolygonError(res);
    const err = new Error(message);
    err.status = status;
    throw err;
  }
  const json = await res.json();
  return (json.tickers || [])
    .filter((t) => t.day && t.prevDay && t.day.c > 0 && t.prevDay.v > 0)
    .map((t) => {
      const price = t.day.c || t.min?.c || 0;
      const prevClose = t.prevDay.c || price;
      const volume = t.day.v || 0;
      return {
        symbol: t.ticker,
        sector: "Equity",
        price: +price.toFixed(2),
        prevClose: +prevClose.toFixed(2),
        change: +(t.todaysChangePerc ?? 0).toFixed(2),
        gap: +(t.todaysChangePerc ?? 0).toFixed(2),
        volume,
        avgVol: t.prevDay.v,
        rvol: +(volume / t.prevDay.v).toFixed(2),
        float: null,
        high: t.day.h || price,
        low: t.day.l || price,
        lastTick: 0,
        history: buildHistory(prevClose, price, 24),
        bars: buildBars(28),
      };
    });
}

async function fetchGroupedDay(apiKey, date) {
  const dateStr = date.toISOString().slice(0, 10);
  const res = await fetch(
    `https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks/${dateStr}?adjusted=true&apiKey=${apiKey}`
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    const { message } = await parsePolygonError(res);
    throw new Error(message);
  }
  const json = await res.json();
  return json.results && json.results.length ? json.results : null;
}

async function fetchGroupedFallback(apiKey) {
  const cursor = new Date();
  const sessions = [];
  for (let i = 0; i < 10 && sessions.length < 2; i++) {
    cursor.setDate(cursor.getDate() - 1);
    const results = await fetchGroupedDay(apiKey, new Date(cursor));
    if (results) sessions.push(results);
  }
  if (sessions.length < 2) throw new Error("Couldn't find two recent trading sessions.");
  const [latest, prior] = sessions;
  const priorByTicker = new Map(prior.map((r) => [r.T, r]));
  return latest
    .filter((r) => priorByTicker.has(r.T) && r.c > 0 && priorByTicker.get(r.T).v > 0)
    .map((r) => {
      const p = priorByTicker.get(r.T);
      const volume = r.v || 0;
      const change = +(((r.c - p.c) / p.c) * 100).toFixed(2);
      return {
        symbol: r.T,
        sector: "Equity",
        price: +r.c.toFixed(2),
        prevClose: +p.c.toFixed(2),
        change,
        gap: change,
        volume,
        avgVol: p.v,
        rvol: +(volume / p.v).toFixed(2),
        float: null,
        high: r.h || r.c,
        low: r.l || r.c,
        lastTick: 0,
        history: buildHistory(p.c, r.c, 24),
        bars: buildBars(28),
      };
    });
}

async function enrichFloat(candidates, finnhubKey) {
  return Promise.all(
    candidates.map(async (s) => {
      try {
        const res = await fetch(
          `https://finnhub.io/api/v2/stock/profile2?symbol=${s.symbol}&token=${finnhubKey}`
        );
        if (!res.ok) return s;
        const j = await res.json();
        const shares = j.shareOutstanding;
        return typeof shares === "number" ? { ...s, float: +shares.toFixed(1) } : s;
      } catch {
        return s;
      }
    })
  );
}

const SECTORS = ["Biotech", "Mining", "Tech", "Energy", "Semis", "Shipping", "Fintech", "Retail"];
const SYLL = ["AX", "BI", "CN", "DR", "EL", "FX", "GN", "HR", "IO", "KV", "LX", "MN", "NV", "OP", "QR", "RT", "SL", "TV", "UX", "VN"];

function buildHistory(start, end, points = 24) {
  const arr = [];
  let cur = start;
  for (let i = 0; i < points - 1; i++) {
    const progress = (i + 1) / points;
    const target = start + (end - start) * progress;
    const wobble = (Math.random() - 0.5) * Math.max(0.08, Math.abs(end - start) * 0.45);
    cur = Math.max(0.1, +(target + wobble).toFixed(2));
    arr.push(cur);
  }
  arr.push(+end.toFixed(2));
  return arr;
}

function buildBars(count = 28) {
  return Array.from({ length: count }, (_, i) => {
    const boost = i > count * 0.65 ? 0.35 : 0;
    return Math.min(1, Math.max(0.14, 0.2 + Math.random() * 0.65 + boost));
  });
}

function randSymbol(used) {
  let s;
  do {
    const len = 3 + Math.floor(Math.random() * 2);
    s = "";
    while (s.length < len) s += SYLL[Math.floor(Math.random() * SYLL.length)];
    s = s.slice(0, len);
  } while (used.has(s));
  used.add(s);
  return s;
}

function seedStock(used) {
  const price = +(2 + Math.random() * 18).toFixed(2);
  const float = +(0.3 + Math.random() * 60).toFixed(1);
  const avgVol = Math.round(50_000 + Math.random() * 900_000);
  const rvolBase = Math.random() < 0.35 ? 3 + Math.random() * 9 : 0.4 + Math.random() * 2.5;
  const volume = Math.round(avgVol * rvolBase);
  const gap = Math.random() < 0.42 ? 2 + Math.random() * 34 : -6 + Math.random() * 12;
  const change = gap + (Math.random() - 0.4) * 5;
  const prevClose = +(price / (1 + change / 100)).toFixed(2);
  return {
    symbol: randSymbol(used),
    sector: SECTORS[Math.floor(Math.random() * SECTORS.length)],
    price,
    prevClose,
    change: +change.toFixed(2),
    gap: +gap.toFixed(2),
    volume,
    avgVol,
    rvol: +(volume / avgVol).toFixed(2),
    float,
    high: +(price * (1 + Math.random() * 0.08)).toFixed(2),
    low: +(price * (1 - Math.random() * 0.08)).toFixed(2),
    lastTick: 0,
    history: buildHistory(prevClose, price, 24),
    bars: buildBars(28),
  };
}

function jitter(s) {
  const priceMove = s.price * (Math.random() - 0.47) * 0.018;
  const price = Math.max(0.5, +(s.price + priceMove).toFixed(2));
  const change = +(((price - s.prevClose) / s.prevClose) * 100).toFixed(2);
  const volAdd = Math.round(s.avgVol * (0.002 + Math.random() * 0.02) * (s.rvol > 3 ? 3 : 1));
  const volume = s.volume + volAdd;
  const history = [...s.history.slice(-23), price];
  const bars = [...s.bars.slice(-27), Math.min(1, Math.max(0.15, volAdd / (s.avgVol * 0.04 + 1)))];
  return {
    ...s,
    price,
    change,
    volume,
    rvol: +(volume / s.avgVol).toFixed(2),
    high: Math.max(s.high, price),
    low: Math.min(s.low, price),
    lastTick: priceMove >= 0 ? 1 : -1,
    history,
    bars,
  };
}

function genUniverse(n) {
  const used = new Set();
  return Array.from({ length: n }, () => seedStock(used));
}

const DEFAULT_CRITERIA = {
  minRvol: 5,
  minVolume: 500_000,
  minGap: 10,
  priceMin: 2,
  priceMax: 20,
  maxFloat: 20,
};

function fmtVol(v) {
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(2) + "M";
  if (v >= 1_000) return (v / 1_000).toFixed(0) + "K";
  return String(v);
}

function scoreOf(s, c) {
  let n = 0;
  if (s.rvol >= c.minRvol) n++;
  if (s.volume >= c.minVolume) n++;
  if (s.gap >= c.minGap) n++;
  if (s.price >= c.priceMin && s.price <= c.priceMax) n++;
  if (s.float != null && s.float <= c.maxFloat) n++;
  return n;
}

const Sparkline = memo(function Sparkline({ data, positive = true, width = 76, height = 24, strokeWidth = 1.4 }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(0.0001, max - min);
  const pad = 2;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const color = positive ? "#4ea87b" : "#c96f7b";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: "block", overflow: "visible" }}>
      <polyline fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" points={pts} />
    </svg>
  );
});

const HeroChart = memo(function HeroChart({ stock }) {
  if (!stock) return null;
  const data = stock.history || [stock.prevClose, stock.price];
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(0.01, max - min);
  const w = 440;
  const h = 140;
  const pts = data
    .map((v, i) => {
      const x = (i / Math.max(1, data.length - 1)) * w;
      const y = h - 10 - ((v - min) / span) * (h - 24);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const lastX = w;
  const lastY = h - 10 - ((data[data.length - 1] - min) / span) * (h - 24);
  const positive = stock.change >= 0;
  const accent = positive ? "#4ea87b" : "#c96f7b";
  const bars = stock.bars || buildBars(28);

  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <span style={{ fontSize: 13.5, fontWeight: 400, letterSpacing: "0.02em", color: "#ededec" }}>
            {stock.symbol}
          </span>
          <span style={{ fontSize: 12, color: "#666662", marginLeft: 8 }}>/ {stock.sector}</span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span style={{ fontSize: 18, fontWeight: 400, color: "#ededec" }}>${stock.price.toFixed(2)}</span>
          <span style={{ fontSize: 12.5, color: accent }}>
            {positive ? "+" : ""}{stock.change.toFixed(2)}%
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: 150, display: "block" }} preserveAspectRatio="none">
        <polyline fill="none" stroke={accent} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" points={pts} />
        <circle cx={lastX} cy={lastY} r="3" fill={accent} />
      </svg>

      <div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 34 }}>
          {bars.map((b, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${Math.round(b * 100)}%`,
                background: i > bars.length - 7 ? "rgba(78, 168, 123, 0.55)" : "rgba(237, 237, 236, 0.14)",
                borderRadius: 1,
              }}
            />
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 11, color: "#666662" }}>
          <span>LOW ${min.toFixed(2)}</span>
          <span>VOL {fmtVol(stock.volume)} · RVOL {stock.rvol.toFixed(2)}×</span>
          <span>HIGH ${max.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
});

const CRITERIA_KEY = "mss-criteria";

function loadCriteria() {
  try {
    const raw = localStorage.getItem(CRITERIA_KEY);
    if (!raw) return DEFAULT_CRITERIA;
    return { ...DEFAULT_CRITERIA, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CRITERIA;
  }
}

export default function ExplosiveScanner() {
  const [stocks, setStocks] = useState(() => genUniverse(40));
  const [criteria, setCriteria] = useState(loadCriteria);
  const [live, setLive] = useState(true);
  const [sortKey, setSortKey] = useState("score");
  const [sortDir, setSortDir] = useState("desc");
  const [showSettings, setShowSettings] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("all"); // all | top | gainers
  const [polygonKey, setPolygonKey] = useState("");
  const [finnhubKey, setFinnhubKey] = useState("");
  const [liveStatus, setLiveStatus] = useState("idle");
  const [liveError, setLiveError] = useState("");
  const tickRef = useRef(0);

  const useLiveData = polygonKey.trim().length > 0;

  useEffect(() => {
    if (!live || useLiveData) return;
    const id = setInterval(() => {
      tickRef.current += 1;
      setStocks((prev) => {
        const next = prev.map((s) => (Math.random() < 0.55 ? jitter(s) : s));
        if (tickRef.current % 12 === 0) {
          const used = new Set(next.map((s) => s.symbol));
          const idx = Math.floor(Math.random() * next.length);
          next[idx] = seedStock(used);
        }
        return next;
      });
    }, 1500);
    return () => clearInterval(id);
  }, [live, useLiveData]);

  useEffect(() => {
    if (!live || !useLiveData) return;
    let cancelled = false;

    async function poll() {
      setLiveStatus("loading");
      try {
        let snapshot;
        let mode = "live";
        try {
          snapshot = await fetchPolygonSnapshot(polygonKey.trim());
        } catch (err) {
          if (err.status === 403) {
            mode = "eod";
            snapshot = await fetchGroupedFallback(polygonKey.trim());
          } else {
            throw err;
          }
        }
        snapshot = snapshot.filter((s) => s.price >= 1 && s.price <= 50 && s.volume >= 50000);
        if (finnhubKey.trim()) {
          const shortlist = snapshot.filter(
            (s) =>
              s.rvol >= criteria.minRvol &&
              s.volume >= criteria.minVolume &&
              s.gap >= criteria.minGap &&
              s.price >= criteria.priceMin &&
              s.price <= criteria.priceMax
          );
          const enriched = await enrichFloat(shortlist.slice(0, 40), finnhubKey.trim());
          const byName = new Map(enriched.map((s) => [s.symbol, s]));
          snapshot = snapshot.map((s) => byName.get(s.symbol) || s);
        }
        if (!cancelled) {
          setStocks(snapshot);
          setLiveStatus(mode === "eod" ? "eod" : "ok");
          setLiveError("");
        }
      } catch (err) {
        if (!cancelled) {
          setLiveStatus("error");
          setLiveError(err.message || "Fetch failed");
        }
      }
    }

    poll();
    const intervalMs = liveStatus === "eod" ? 5 * 60_000 : 15_000;
    const id = setInterval(poll, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [live, useLiveData, polygonKey, finnhubKey, criteria.minRvol, criteria.minVolume, criteria.minGap, criteria.priceMin, criteria.priceMax, liveStatus === "eod"]);

  const scored = useMemo(() => stocks.map((s) => ({ ...s, score: scoreOf(s, criteria) })), [stocks, criteria]);
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return scored.filter((s) => {
      if (s.score < 1) return false;
      if (viewMode === "top" && s.score < 5) return false;
      if (viewMode === "gainers" && s.change <= 0) return false;
      if (q && !s.symbol.toUpperCase().includes(q) && !s.sector.toUpperCase().includes(q)) return false;
      return true;
    });
  }, [scored, searchQuery, viewMode]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a, b) => {
      const dir = sortDir === "desc" ? -1 : 1;
      if (sortKey === "symbol") return a.symbol.localeCompare(b.symbol) * dir;
      return ((a[sortKey] ?? -Infinity) - (b[sortKey] ?? -Infinity)) * dir;
    });
    return arr;
  }, [filtered, sortKey, sortDir]);

  const topFour = sorted.slice(0, 4);
  const featured = sorted.find((s) => s.symbol === selectedSymbol) || topFour[0] || scored[0];
  const explosiveCount = filtered.filter((s) => s.score === 5).length;

  function toggleSort(key) {
    if (sortKey === key) setSortDir(sortDir === "desc" ? "asc" : "desc");
    else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  function updateCriterion(key, value) {
    setCriteria((c) => {
      const next = { ...c, [key]: value };
      try { localStorage.setItem(CRITERIA_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }

  function resetCriteria() {
    setCriteria(DEFAULT_CRITERIA);
    try { localStorage.removeItem(CRITERIA_KEY); } catch {}
  }

  const border = "rgba(255, 255, 255, 0.08)";
  const borderStrong = "rgba(255, 255, 255, 0.18)";
  const emerald = "#4ea87b";
  const rose = "#c96f7b";
  const muted = "#666662";
  const secondary = "#9a9a95";

  const statusText = !live
    ? "Paused"
    : useLiveData
    ? liveStatus === "error"
      ? "Error"
      : liveStatus === "loading"
      ? "Syncing"
      : liveStatus === "eod"
      ? "EOD"
      : "Live"
    : "Simulated";

  const columns = [
    { key: "symbol", label: "Symbol", align: "left" },
    { key: "price", label: "Price", align: "right" },
    { key: "change", label: "Change", align: "right" },
    { key: "gap", label: "Gap", align: "right" },
    { key: "volume", label: "Volume", align: "right" },
    { key: "rvol", label: "RVol", align: "right" },
    { key: "float", label: "Float", align: "right" },
    { key: "score", label: "Signal", align: "right" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", color: "#ededec", padding: "32px 20px 64px" }}>
      <div style={{ maxWidth: 1020, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
        {/* Main Editorial Card */}
        <div
          style={{
            background: "#111111",
            border: `1px solid ${border}`,
            borderRadius: 10,
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <header
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
              padding: "14px 20px",
              borderBottom: `1px solid ${border}`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span style={{ fontSize: 13, color: "#ededec", fontWeight: 400, letterSpacing: "-0.01em" }}>
                Momentum Stock Scanner
              </span>
              <span
                style={{
                  fontSize: 12,
                  color: !live ? muted : liveStatus === "error" ? rose : muted,
                }}
              >
                {statusText}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter ticker..."
                aria-label="Filter ticker"
                style={{
                  width: 130,
                  background: "#0a0a0a",
                  color: "#ededec",
                  border: `1px solid ${border}`,
                  borderRadius: 6,
                  padding: "5px 9px",
                  fontSize: 12,
                  outline: "none",
                }}
              />
              {[["all", "All"], ["top", "5/5"], ["gainers", "Gainers"]].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id)}
                  style={{
                    background: viewMode === id ? "rgba(237,237,236,0.08)" : "transparent",
                    color: viewMode === id ? "#ededec" : muted,
                    border: `1px solid ${viewMode === id ? borderStrong : border}`,
                    borderRadius: 6,
                    padding: "5px 9px",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setLive((v) => !v)}
                style={{
                  background: "transparent",
                  color: secondary,
                  border: `1px solid ${border}`,
                  borderRadius: 6,
                  padding: "5px 11px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {live ? "Pause" : "Resume"}
              </button>
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  background: showSettings ? "rgba(237,237,236,0.08)" : "transparent",
                  color: showSettings ? "#ededec" : secondary,
                  border: `1px solid ${showSettings ? borderStrong : border}`,
                  borderRadius: 6,
                  padding: "5px 11px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                <Settings2 size={13} /> Criteria
              </button>
            </div>
          </header>

          {/* Hero Split: Chart + Top 4 */}
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)",
              borderBottom: `1px solid ${border}`,
            }}
          >
            <div style={{ padding: "22px 24px", borderRight: `1px solid ${border}`, minWidth: 0 }}>
              <HeroChart stock={featured} />
            </div>

            <div style={{ display: "flex", flexDirection: "column" }}>
              {topFour.map((s, idx) => {
                const isSelected = featured?.symbol === s.symbol;
                const pos = s.change >= 0;
                return (
                  <button
                    key={s.symbol}
                    type="button"
                    onClick={() => setSelectedSymbol(s.symbol)}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr auto auto",
                      alignItems: "center",
                      gap: 14,
                      padding: "16px 20px",
                      textAlign: "left",
                      background: isSelected ? "rgba(237, 237, 236, 0.04)" : "transparent",
                      border: "none",
                      borderBottom: idx < topFour.length - 1 ? `1px solid ${border}` : "none",
                      cursor: "pointer",
                      flex: 1,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 400, color: "#ededec", letterSpacing: "0.01em" }}>
                        {s.symbol}
                      </div>
                      <div style={{ fontSize: 11.5, color: muted, marginTop: 2 }}>
                        {s.sector} · ${s.price.toFixed(2)}
                      </div>
                    </div>
                    <Sparkline data={s.history} positive={pos} width={68} height={22} />
                    <span
                      style={{
                        fontSize: 12.5,
                        color: pos ? emerald : rose,
                        minWidth: 56,
                        textAlign: "right",
                      }}
                    >
                      {pos ? "+" : ""}{s.change.toFixed(2)}%
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Expandable Criteria Panel */}
          {showSettings && (
            <section
              style={{
                padding: "18px 20px",
                background: "#0d0d0d",
                borderBottom: `1px solid ${border}`,
                display: "grid",
                gap: 16,
              }}
            >
              <div>
                <div style={{ fontSize: 10.5, letterSpacing: "0.08em", color: muted, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                  <Key size={12} /> LIVE API KEYS (IN-SESSION ONLY)
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                  <input
                    type="password"
                    placeholder="Polygon.io API key"
                    value={polygonKey}
                    onChange={(e) => setPolygonKey(e.target.value)}
                    style={{
                      background: "#111111",
                      border: `1px solid ${border}`,
                      borderRadius: 6,
                      color: "#ededec",
                      fontSize: 12.5,
                      padding: "8px 11px",
                      outline: "none",
                    }}
                  />
                  <input
                    type="password"
                    placeholder="Finnhub API key (optional float)"
                    value={finnhubKey}
                    onChange={(e) => setFinnhubKey(e.target.value)}
                    style={{
                      background: "#111111",
                      border: `1px solid ${border}`,
                      borderRadius: 6,
                      color: "#ededec",
                      fontSize: 12.5,
                      padding: "8px 11px",
                      outline: "none",
                    }}
                  />
                </div>
                {liveError && <p style={{ fontSize: 12, color: rose, marginTop: 8 }}>{liveError}</p>}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={resetCriteria}
                  style={{
                    background: "transparent",
                    color: secondary,
                    border: `1px solid ${border}`,
                    borderRadius: 6,
                    padding: "4px 10px",
                    fontSize: 11.5,
                    cursor: "pointer",
                  }}
                >
                  Reset criteria
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
                {[
                  { key: "minRvol", label: "Min RVol", suffix: "×", min: 1, max: 20, step: 0.5 },
                  { key: "minVolume", label: "Min Volume", suffix: "", min: 50000, max: 5000000, step: 50000 },
                  { key: "minGap", label: "Min Gap", suffix: "%", min: 0, max: 50, step: 1 },
                  { key: "priceMin", label: "Price Min", suffix: "$", min: 0.5, max: 20, step: 0.5 },
                  { key: "priceMax", label: "Price Max", suffix: "$", min: 2, max: 50, step: 0.5 },
                  { key: "maxFloat", label: "Max Float", suffix: "M", min: 1, max: 50, step: 1 },
                ].map((f) => (
                  <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11, color: muted }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>{f.label.toUpperCase()}</span>
                      <span style={{ color: "#ededec" }}>
                        {f.key === "minVolume" ? fmtVol(criteria[f.key]) : criteria[f.key]}
                        {f.suffix}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      value={criteria[f.key]}
                      onChange={(e) => updateCriterion(f.key, parseFloat(e.target.value))}
                      style={{ accentColor: emerald }}
                    />
                  </label>
                ))}
              </div>
            </section>
          )}

          {/* Full Screener Table */}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 680 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${border}` }}>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      onClick={() => toggleSort(col.key)}
                      style={{
                        textAlign: col.align,
                        padding: "11px 18px",
                        fontSize: 10.5,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        fontWeight: 400,
                        color: sortKey === col.key ? "#ededec" : muted,
                        cursor: "pointer",
                        userSelect: "none",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {col.label}
                      {sortKey === col.key ? (sortDir === "desc" ? " ↓" : " ↑") : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.slice(0, 18).map((s) => {
                  const pos = s.change >= 0;
                  const gapPos = s.gap >= 0;
                  const selected = featured?.symbol === s.symbol;
                  return (
                    <tr
                      key={s.symbol}
                      onClick={() => setSelectedSymbol(s.symbol)}
                      style={{
                        borderBottom: `1px solid ${border}`,
                        background: selected ? "rgba(237,237,236,0.035)" : "transparent",
                        cursor: "pointer",
                      }}
                    >
                      <td style={{ padding: "11px 18px", textAlign: "left" }}>
                        <span style={{ color: "#ededec", fontWeight: 400 }}>{s.symbol}</span>
                        <span style={{ color: muted, marginLeft: 8, fontSize: 11.5 }}>{s.sector}</span>
                      </td>
                      <td style={{ padding: "11px 18px", textAlign: "right", color: "#ededec" }}>
                        ${s.price.toFixed(2)}
                      </td>
                      <td style={{ padding: "11px 18px", textAlign: "right", color: pos ? emerald : rose }}>
                        {pos ? "+" : ""}{s.change.toFixed(2)}%
                      </td>
                      <td style={{ padding: "11px 18px", textAlign: "right", color: gapPos ? secondary : rose }}>
                        {gapPos ? "+" : ""}{s.gap.toFixed(2)}%
                      </td>
                      <td style={{ padding: "11px 18px", textAlign: "right", color: secondary }}>
                        {fmtVol(s.volume)}
                      </td>
                      <td style={{ padding: "11px 18px", textAlign: "right", color: s.rvol >= criteria.minRvol ? "#ededec" : secondary }}>
                        {s.rvol.toFixed(2)}×
                      </td>
                      <td style={{ padding: "11px 18px", textAlign: "right", color: secondary }}>
                        {s.float != null ? `${s.float.toFixed(1)}M` : "—"}
                      </td>
                      <td style={{ padding: "11px 18px", textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: 3 }}>
                          {Array.from({ length: 5 }).map((_, i) => (
                            <span
                              key={i}
                              style={{
                                width: 5,
                                height: 5,
                                borderRadius: "50%",
                                background: i < s.score ? (s.score === 5 ? emerald : "#9a9a95") : "rgba(255,255,255,0.1)",
                              }}
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ padding: 28, textAlign: "center", color: muted }}>
                      No tickers matching current criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <footer style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 12, color: muted }}>
          <span>
            {sorted.length} active setups · {explosiveCount} meeting all 5 pillars
          </span>
          <span>
            {useLiveData ? "Polygon.io / Finnhub" : "Simulated tick data — add Polygon.io key in Criteria"}
          </span>
        </footer>
      </div>
    </div>
  );
}
