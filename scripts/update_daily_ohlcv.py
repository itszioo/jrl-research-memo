"""Fetch daily OHLCV + volume bars for SPX, NDX, V, MA into web/data/market_ohlcv.json.

Uses only Python standard library. Tries Yahoo Finance v8 chart API (query1/query2)
and falls back to Stooq daily CSV. Preserves previously saved ticker records if a
single request temporarily fails.
"""

from __future__ import annotations

import argparse
import csv
from datetime import datetime, timezone
import io
import json
import math
from pathlib import Path
import sys
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = ROOT / "web" / "data" / "market_ohlcv.json"

TICKER_MAP: dict[str, dict[str, str]] = {
    "SPX": {
        "yahoo": "^GSPC",
        "stooq": "^spx",
        "unit": "Points",
        "name": "标普500指数 (S&P 500)",
    },
    "NDX": {
        "yahoo": "^NDX",
        "stooq": "^ndq",
        "unit": "Points",
        "name": "纳斯达克100指数 (Nasdaq-100)",
    },
    "V": {
        "yahoo": "V",
        "stooq": "v.us",
        "unit": "USD",
        "name": "维萨 (Visa Inc.)",
    },
    "MA": {
        "yahoo": "MA",
        "stooq": "ma.us",
        "unit": "USD",
        "name": "万事达 (Mastercard Inc.)",
    },
    "PYPL": {
        "yahoo": "PYPL",
        "stooq": "pypl.us",
        "unit": "USD",
        "name": "贝宝 (PayPal Holdings)",
    },
}

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def configure_stdout() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass


def is_valid_price(val) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val) and val > 0


def http_get_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json,text/csv,*/*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def sanitize_bars(raw_bars: list[dict], max_days: int) -> list[dict]:
    by_date: dict[str, dict] = {}
    for row in raw_bars:
        date_str = str(row.get("date", "")).strip()
        if len(date_str) != 10:
            continue
        o, h, l, c = row.get("open"), row.get("high"), row.get("low"), row.get("close")
        if not (is_valid_price(o) and is_valid_price(h) and is_valid_price(l) and is_valid_price(c)):
            continue
        vol_raw = row.get("volume")
        vol: int | None = None
        if isinstance(vol_raw, (int, float)) and not isinstance(vol_raw, bool) and math.isfinite(vol_raw) and vol_raw >= 0:
            vol = int(round(vol_raw))
        by_date[date_str] = {
            "date": date_str,
            "open": round(float(o), 2),
            "high": round(float(h), 2),
            "low": round(float(l), 2),
            "close": round(float(c), 2),
            "volume": vol,
        }
    ordered = [by_date[d] for d in sorted(by_date.keys())]
    return ordered[-max_days:] if max_days > 0 else ordered


def fetch_yahoo(host: str, symbol: str, range_str: str = "6mo") -> tuple[list[dict], str]:
    encoded = urllib.parse.quote(symbol, safe="")
    url = f"https://{host}/v8/finance/chart/{encoded}?range={range_str}&interval=1d&includePrePost=false"
    payload = json.loads(http_get_text(url))
    chart = payload.get("chart") or {}
    if chart.get("error"):
        raise RuntimeError(str(chart["error"]))
    results = chart.get("result") or []
    if not results:
        raise RuntimeError("empty chart result")
    res = results[0]
    timestamps = res.get("timestamp") or []
    quote_list = (res.get("indicators") or {}).get("quote") or []
    if not quote_list or not timestamps:
        raise RuntimeError("missing quote/timestamp arrays")
    q = quote_list[0]
    opens = q.get("open") or []
    highs = q.get("high") or []
    lows = q.get("low") or []
    closes = q.get("close") or []
    volumes = q.get("volume") or []

    rows: list[dict] = []
    for i, ts in enumerate(timestamps):
        if ts is None:
            continue
        dt_str = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
        rows.append(
            {
                "date": dt_str,
                "open": opens[i] if i < len(opens) else None,
                "high": highs[i] if i < len(highs) else None,
                "low": lows[i] if i < len(lows) else None,
                "close": closes[i] if i < len(closes) else None,
                "volume": volumes[i] if i < len(volumes) else None,
            }
        )
    short_host = host.split(".")[0]
    return rows, f"Yahoo Finance ({short_host})"


def fetch_stooq(symbol: str) -> tuple[list[dict], str]:
    encoded = urllib.parse.quote(symbol, safe="^.")
    url = f"https://stooq.com/q/d/l/?s={encoded}&i=d"
    text = http_get_text(url)
    if "No data" in text or "Date,Open,High,Low,Close" not in text:
        raise RuntimeError("stooq returned no CSV data")
    reader = csv.DictReader(io.StringIO(text))
    rows: list[dict] = []
    for r in reader:
        try:
            o = float(r["Open"])
            h = float(r["High"])
            l = float(r["Low"])
            c = float(r["Close"])
            v_str = (r.get("Volume") or "").strip()
            v = float(v_str) if v_str else None
        except (ValueError, KeyError, TypeError):
            continue
        rows.append({"date": r["Date"], "open": o, "high": h, "low": l, "close": c, "volume": v})
    return rows, "Stooq Daily CSV"


def fetch_ticker_ohlcv(ticker: str, cfg: dict[str, str], max_days: int) -> dict:
    errors: list[str] = []
    raw_rows: list[dict] = []
    source_name = ""
    used_symbol = cfg["yahoo"]

    attempts = [
        ("query1.finance.yahoo.com", lambda: fetch_yahoo("query1.finance.yahoo.com", cfg["yahoo"])),
        ("query2.finance.yahoo.com", lambda: fetch_yahoo("query2.finance.yahoo.com", cfg["yahoo"])),
        ("stooq.com", lambda: fetch_stooq(cfg["stooq"])),
    ]

    for label, fn in attempts:
        try:
            raw_rows, source_name = fn()
            if label == "stooq.com":
                used_symbol = cfg["stooq"]
            bars = sanitize_bars(raw_rows, max_days)
            if bars:
                latest = bars[-1]
                prev_close = bars[-2]["close"] if len(bars) >= 2 else None
                change_pct = (
                    round((latest["close"] - prev_close) / prev_close * 100.0, 2)
                    if prev_close and prev_close > 0
                    else None
                )
                return {
                    "ticker": ticker,
                    "name": cfg["name"],
                    "unit": cfg["unit"],
                    "source": source_name,
                    "symbol": used_symbol,
                    "latest_date": latest["date"],
                    "latest_close": latest["close"],
                    "prev_close": prev_close,
                    "change_pct": change_pct,
                    "latest_volume": latest["volume"],
                    "bars": bars,
                }
            errors.append(f"{label}: empty valid bars")
        except Exception as exc:
            errors.append(f"{label}: {exc}")

    raise RuntimeError(f"{ticker} all sources failed -> " + " | ".join(errors))


def main() -> int:
    configure_stdout()
    parser = argparse.ArgumentParser(description="Update daily OHLCV and volume JSON for the research dashboard.")
    parser.add_argument("--days", type=int, default=60, help="Maximum recent trading days to keep (default: 60)")
    parser.add_argument("--tickers", type=str, default="SPX,NDX,V,MA,PYPL", help="Comma-separated ticker list")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Output JSON path")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and print summary without writing file")
    args = parser.parse_args()

    requested = [t.strip().upper() for t in args.tickers.split(",") if t.strip()]
    existing_tickers: dict[str, dict] = {}
    if args.output.is_file():
        try:
            old_data = json.loads(args.output.read_text(encoding="utf-8"))
            if isinstance(old_data, dict) and isinstance(old_data.get("tickers"), dict):
                existing_tickers = dict(old_data["tickers"])
        except Exception:
            existing_tickers = {}

    updated_count = 0
    failed_tickers: list[str] = []

    for ticker in requested:
        cfg = TICKER_MAP.get(ticker)
        if not cfg:
            print(f"[SKIP] Unknown ticker: {ticker}")
            failed_tickers.append(ticker)
            continue
        try:
            record = fetch_ticker_ohlcv(ticker, cfg, args.days)
            existing_tickers[ticker] = record
            updated_count += 1
            vol_disp = f"{record['latest_volume']:,}" if record["latest_volume"] is not None else "N/A"
            chg_disp = f"{record['change_pct']:+.2f}%" if record["change_pct"] is not None else "N/A"
            print(
                f"[OK] {ticker:<4} | {len(record['bars']):>2} bars | "
                f"{record['latest_date']} close={record['latest_close']:.2f} ({chg_disp}) "
                f"vol={vol_disp} | {record['source']}"
            )
        except Exception as exc:
            print(f"[FAIL] {exc}")
            failed_tickers.append(ticker)

    payload = {
        "schema_version": "1.0",
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "tickers": existing_tickers,
    }

    if args.dry_run:
        print(f"[DRY-RUN] updated={updated_count}, failed={len(failed_tickers)}")
        return 0 if updated_count > 0 and not failed_tickers else 1

    if updated_count == 0:
        print("[ABORT] No tickers updated; output file unchanged.")
        return 1

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[SAVED] {args.output} ({updated_count} updated, {len(failed_tickers)} failed)")
    return 0 if not failed_tickers else 2


if __name__ == "__main__":
    sys.exit(main())
