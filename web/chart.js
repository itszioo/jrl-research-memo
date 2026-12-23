(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var OHLCV_URL = "./data/market_ohlcv.json";

  // Scenario chart geometry
  var VIEW_W = 760;
  var VIEW_H = 320;
  var PAD = { top: 34, right: 24, bottom: 44, left: 68 };

  // K-line + Volume geometry
  var K_W = 920;
  var K_H = 400;
  var K_PAD = { left: 68, right: 24 };
  var PRICE_TOP = 26;
  var PRICE_BOTTOM = 256;
  var VOL_TOP = 278;
  var VOL_BOTTOM = 358;
  var DATE_Y = 380;

  var COLOR_UP = "#166534";
  var COLOR_DOWN = "#9b1c1c";
  var COLOR_MA5 = "#4f79ad";
  var COLOR_MA10 = "#b45309";

  var DEFAULT_GROWTH = 2;
  var DEFAULT_MARGIN = 1.0;
  var PROJECTION_STEPS = 3;
  var WARNING_RATIO = 0.9;

  var state = {
    currentStock: null,
    growthPct: DEFAULT_GROWTH,
    marginFactor: DEFAULT_MARGIN,
    activeMode: "scenario",
    klineDays: 40,
    ohlcvData: null,
    ohlcvLoaded: false,
    ohlcvError: "",
    activeKlineDate: null,
    activeScenarioPeriod: null,
    listenersBound: false
  };

  var els = {
    modeKlineBtn: document.getElementById("chart-mode-kline"),
    modeScenarioBtn: document.getElementById("chart-mode-scenario"),
    klineView: document.getElementById("kline-view"),
    scenarioView: document.getElementById("scenario-view"),
    klineSvg: document.getElementById("kline-chart-svg"),
    klineStage: document.getElementById("kline-stage"),
    klineTooltip: document.getElementById("kline-tooltip"),
    klineOhlcBar: document.getElementById("kline-ohlc-bar"),
    klineFootnote: document.getElementById("kline-footnote"),
    rangeButtons: Array.prototype.slice.call(document.querySelectorAll(".kline-range-btn")),

    svg: document.getElementById("scenario-chart-svg"),
    stage: document.getElementById("chart-stage"),
    tooltip: document.getElementById("chart-tooltip"),
    subtitle: document.getElementById("chart-metric-subtitle"),
    growthLabel: document.getElementById("chart-growth-label"),
    growthSlider: document.getElementById("chart-growth-slider"),
    growthValue: document.getElementById("chart-growth-value"),
    marginLabel: document.getElementById("chart-margin-label"),
    marginSlider: document.getElementById("chart-margin-slider"),
    marginValue: document.getElementById("chart-margin-value"),
    resetBtn: document.getElementById("chart-reset-btn"),
    summary: document.getElementById("chart-projection-summary"),
    formula: document.getElementById("chart-formula-text")
  };

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    return el;
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function fmtNum(val) {
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return "—";
    }
    var abs = Math.abs(val);
    return val.toLocaleString("en-US", {
      minimumFractionDigits: abs >= 100 ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  function fmtVolume(vol) {
    if (typeof vol !== "number" || !Number.isFinite(vol) || vol < 0) {
      return "—";
    }
    if (vol >= 1e9) {
      return (vol / 1e9).toFixed(2) + "B";
    }
    if (vol >= 1e6) {
      return (vol / 1e6).toFixed(2) + "M";
    }
    if (vol >= 1e3) {
      return (vol / 1e3).toFixed(1) + "K";
    }
    return String(Math.round(vol));
  }

  function i18nT(key) {
    return window.ResearchI18n ? window.ResearchI18n.t(key) : key;
  }

  function i18nLang() {
    return window.ResearchI18n ? window.ResearchI18n.getLang() : "zh";
  }

  function parseMetricMeta(pt) {
    var raw = "";
    if (window.ResearchI18n && pt) {
      raw = String(window.ResearchI18n.pick(pt, "metric_name") || "").trim();
    } else if (pt && typeof pt.metric_name === "string") {
      raw = pt.metric_name.trim();
    }
    if (!raw) {
      raw = i18nLang() === "en" ? "Historical Metric" : "历史指标";
    }
    var match = raw.match(/\(([^)]+)\)\s*$/);
    if (match) {
      return {
        full: raw,
        unit: match[1].trim()
      };
    }
    return {
      full: raw,
      unit: ""
    };
  }

  function nextPeriodLabel(lastPeriod, step) {
    var text = typeof lastPeriod === "string" ? lastPeriod.trim() : "";
    var monthMatch = text.match(/^(\d{4})-(\d{2})$/);
    if (monthMatch) {
      var year = parseInt(monthMatch[1], 10);
      var month = parseInt(monthMatch[2], 10) + step;
      while (month > 12) {
        month -= 12;
        year += 1;
      }
      return year + "-" + String(month).padStart(2, "0") + "E";
    }

    var fyQuarterMatch = text.match(/^FY(\d{2,4})-?Q([1-4])$/i);
    if (fyQuarterMatch) {
      var fyYear = parseInt(fyQuarterMatch[1], 10);
      var fyQ = parseInt(fyQuarterMatch[2], 10) + step;
      while (fyQ > 4) {
        fyQ -= 4;
        fyYear += 1;
      }
      var fyYearStr = fyQuarterMatch[1].length === 2 ? String(fyYear).padStart(2, "0") : String(fyYear);
      return "FY" + fyYearStr + "-Q" + fyQ + "E";
    }

    var quarterMatch = text.match(/^(\d{4})-?Q([1-4])$/i);
    if (quarterMatch) {
      var qYear = parseInt(quarterMatch[1], 10);
      var qNum = parseInt(quarterMatch[2], 10) + step;
      while (qNum > 4) {
        qNum -= 4;
        qYear += 1;
      }
      return qYear + "-Q" + qNum + "E";
    }

    return "+" + step + "期";
  }

  function detectSeriesCadence(stock) {
    var series = stock && Array.isArray(stock.series) ? stock.series : [];
    var firstPeriod = "";
    for (var i = 0; i < series.length; i += 1) {
      if (series[i] && typeof series[i].period === "string" && series[i].period.trim()) {
        firstPeriod = series[i].period.trim();
        break;
      }
    }
    if (/^\d{4}-\d{2}$/.test(firstPeriod)) {
      return "monthly";
    }
    if (/^(?:FY)?\d{2,4}-?Q[1-4]$/i.test(firstPeriod)) {
      return "quarterly";
    }
    return "generic";
  }

  function getDefaultGrowthForStock(stock) {
    var cadence = detectSeriesCadence(stock);
    if (cadence === "monthly") return 1;
    if (cadence === "quarterly") return 3;
    return DEFAULT_GROWTH;
  }

  function isIndexStock(stock) {
    var ticker = stock && typeof stock.ticker === "string" ? stock.ticker.trim().toUpperCase() : "";
    return ticker === "SPX" || ticker === "NDX" || detectSeriesCadence(stock) === "monthly";
  }

  function updateSliderLabels(stock) {
    var isIdx = isIndexStock(stock);
    var cadence = detectSeriesCadence(stock);
    if (els.growthLabel) {
      if (isIdx) {
        els.growthLabel.textContent = i18nT("growthLabelMonthly");
      } else if (cadence === "quarterly") {
        els.growthLabel.textContent = i18nT("growthLabelQuarterly");
      } else {
        els.growthLabel.textContent = i18nT("growthLabel");
      }
    }
    if (els.marginLabel) {
      if (isIdx) {
        els.marginLabel.textContent = i18nT("marginLabelIndex");
      } else if (cadence === "quarterly") {
        els.marginLabel.textContent = i18nT("marginLabelEquity");
      } else {
        els.marginLabel.textContent = i18nT("marginLabel");
      }
    }
  }

  function formatGrowthOutput(pct) {
    return (pct > 0 ? "+" : "") + pct + "%";
  }

  function syncControlInputs() {
    if (els.growthSlider) {
      els.growthSlider.value = String(state.growthPct);
    }
    if (els.growthValue) {
      els.growthValue.textContent = formatGrowthOutput(state.growthPct);
    }
    if (els.marginSlider) {
      els.marginSlider.value = state.marginFactor.toFixed(2);
    }
    if (els.marginValue) {
      els.marginValue.textContent = state.marginFactor.toFixed(2) + "×";
    }
  }

  function computeNiceTicks(minRaw, maxRaw, count) {
    var span = maxRaw - minRaw;
    if (span <= 0 || !Number.isFinite(span)) {
      span = Math.abs(maxRaw) * 0.1 || 10;
    }
    var paddedMin = minRaw - span * 0.12;
    var paddedMax = maxRaw + span * 0.14;
    if (minRaw >= 0 && paddedMin < 0) {
      paddedMin = 0;
    }

    var roughStep = (paddedMax - paddedMin) / (count - 1);
    var mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
    var norm = roughStep / mag;
    var niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    var step = niceNorm * mag;

    var start = Math.floor(paddedMin / step) * step;
    var end = Math.ceil(paddedMax / step) * step;

    var ticks = [];
    for (var v = start; v <= end + step * 0.001; v += step) {
      ticks.push(v);
    }
    if (ticks.length < 2) {
      ticks = [start, start + step];
    }

    return {
      min: ticks[0],
      max: ticks[ticks.length - 1],
      ticks: ticks
    };
  }

  function computeMovingAverage(bars, period) {
    var result = [];
    var sum = 0;
    for (var i = 0; i < bars.length; i += 1) {
      sum += bars[i].close;
      if (i >= period) {
        sum -= bars[i - period].close;
      }
      result.push(i >= period - 1 ? sum / period : null);
    }
    return result;
  }

  function hideKlineTooltip() {
    state.activeKlineDate = null;
    if (els.klineTooltip) {
      els.klineTooltip.hidden = true;
      clearNode(els.klineTooltip);
    }
  }

  function updateOhlcReadout(bar, prevClose, unit) {
    if (!els.klineOhlcBar || !bar) {
      return;
    }
    var chgText = "—";
    if (typeof prevClose === "number" && prevClose > 0) {
      var chg = ((bar.close - prevClose) / prevClose) * 100;
      chgText = (chg > 0 ? "+" : "") + chg.toFixed(2) + "%";
    }
    clearNode(els.klineOhlcBar);

    var parts = [
      { label: i18nT("ohlcDate"), val: bar.date },
      { label: i18nT("ohlcOpen"), val: fmtNum(bar.open) },
      { label: i18nT("ohlcHigh"), val: fmtNum(bar.high) },
      { label: i18nT("ohlcLow"), val: fmtNum(bar.low) },
      { label: i18nT("ohlcClose"), val: fmtNum(bar.close) + (unit ? " " + unit : "") },
      { label: i18nT("ohlcChg"), val: chgText, cls: bar.close >= bar.open ? "is-up" : "is-down" },
      { label: i18nT("ohlcVol"), val: fmtVolume(bar.volume) }
    ];

    parts.forEach(function (part) {
      var span = document.createElement("span");
      span.className = "kline-ohlc-item";
      var k = document.createElement("span");
      k.className = "kline-ohlc-k";
      k.textContent = part.label + " ";
      var v = document.createElement("strong");
      v.className = "kline-ohlc-v" + (part.cls ? " " + part.cls : "");
      v.textContent = part.val;
      span.appendChild(k);
      span.appendChild(v);
      els.klineOhlcBar.appendChild(span);
    });
  }

  function showKlineTooltip(bar, prevClose, xSvg, ySvg, unit) {
    if (!els.klineTooltip) {
      return;
    }
    clearNode(els.klineTooltip);

    var chgText = "";
    if (typeof prevClose === "number" && prevClose > 0) {
      var chg = ((bar.close - prevClose) / prevClose) * 100;
      chgText = " (" + (chg > 0 ? "+" : "") + chg.toFixed(2) + "%)";
    }

    var head = document.createElement("div");
    head.className = "chart-tooltip-period";
    head.textContent = bar.date + chgText;

    var closeLine = document.createElement("div");
    closeLine.className = "chart-tooltip-value tabular-num";
    closeLine.textContent = i18nT("ohlcClose") + " " + fmtNum(bar.close) + (unit ? " " + unit : "");

    var ohlLine = document.createElement("div");
    ohlLine.className = "chart-tooltip-delta tabular-num";
    ohlLine.textContent = i18nT("ohlcOpen") + " " + fmtNum(bar.open) + " / " + i18nT("ohlcHigh") + " " + fmtNum(bar.high) + " / " + i18nT("ohlcLow") + " " + fmtNum(bar.low);

    var volLine = document.createElement("div");
    volLine.className = "chart-tooltip-delta tabular-num";
    volLine.textContent = i18nT("ohlcVol") + " " + (bar.volume !== null ? bar.volume.toLocaleString("en-US") : "—");

    els.klineTooltip.appendChild(head);
    els.klineTooltip.appendChild(closeLine);
    els.klineTooltip.appendChild(ohlLine);
    els.klineTooltip.appendChild(volLine);

    var yPct = (ySvg / K_H) * 100;
    var placeBelow = yPct < 30;
    if (els.klineStage && els.klineStage.scrollWidth > els.klineStage.clientWidth) {
      var stageSvgW = els.klineSvg ? (els.klineSvg.getBoundingClientRect().width || els.klineStage.scrollWidth) : els.klineStage.scrollWidth;
      var rawPx = (xSvg / K_W) * stageSvgW;
      var minPx = els.klineStage.scrollLeft + 92;
      var maxPx = els.klineStage.scrollLeft + els.klineStage.clientWidth - 92;
      var clampedPx = minPx <= maxPx ? Math.max(minPx, Math.min(maxPx, rawPx)) : rawPx;
      els.klineTooltip.style.left = clampedPx + "px";
    } else {
      var xPct = (xSvg / K_W) * 100;
      var clampedX = Math.max(16, Math.min(84, xPct));
      els.klineTooltip.style.left = clampedX + "%";
    }
    els.klineTooltip.style.top = (placeBelow ? yPct + 6 : yPct - 4) + "%";
    els.klineTooltip.style.transform = placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)";
    els.klineTooltip.hidden = false;
  }

  function renderKlineEmpty(message) {
    clearNode(els.klineSvg);
    hideKlineTooltip();
    var text = createSvgEl("text", {
      x: K_W / 2,
      y: K_H / 2,
      "text-anchor": "middle",
      "dominant-baseline": "middle",
      fill: "#6b7280",
      "font-size": "13.5",
      "font-family": "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    });
    text.textContent = message;
    els.klineSvg.appendChild(text);

    if (els.klineOhlcBar) {
      els.klineOhlcBar.textContent = message;
    }
    if (els.klineFootnote) {
      els.klineFootnote.textContent = "更新命令：在项目根目录运行 python scripts/update_daily_ohlcv.py";
    }
  }

  function drawKline() {
    if (!els.klineSvg) {
      return;
    }
    clearNode(els.klineSvg);
    hideKlineTooltip();

    var stock = state.currentStock;
    var ticker = stock && typeof stock.ticker === "string" ? stock.ticker : "";

    if (!state.ohlcvLoaded) {
      renderKlineEmpty("正在加载本地日线行情数据 market_ohlcv.json…");
      return;
    }

    var record = state.ohlcvData && state.ohlcvData.tickers && state.ohlcvData.tickers[ticker];
    if (!record || !Array.isArray(record.bars) || record.bars.length === 0) {
      var msg = state.ohlcvError
        ? "暂未读取到日线数据（" + state.ohlcvError + "），请先运行 scripts/update_daily_ohlcv.py"
        : ticker + " 暂无日线 K 线数据，请运行 python scripts/update_daily_ohlcv.py";
      renderKlineEmpty(msg);
      return;
    }

    var fullBars = record.bars;
    var fullMa5 = computeMovingAverage(fullBars, 5);
    var fullMa10 = computeMovingAverage(fullBars, 10);

    var sliceCount = Math.min(state.klineDays, fullBars.length);
    var startIdx = fullBars.length - sliceCount;
    var bars = fullBars.slice(startIdx);
    var ma5 = fullMa5.slice(startIdx);
    var ma10 = fullMa10.slice(startIdx);
    var unit = record.unit || "";

    if (els.subtitle && state.activeMode === "kline") {
      els.subtitle.textContent = i18nLang() === "en"
        ? "Last " + bars.length + " trading days · Cutoff " + record.latest_date + " · " + (record.source || "")
        : "最近 " + bars.length + " 个交易日 · 截止 " + record.latest_date + " · " + (record.source || "");
    }

    // Price domain
    var minP = bars[0].low;
    var maxP = bars[0].high;
    var maxVol = 0;
    bars.forEach(function (b, i) {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
      if (ma5[i] !== null) {
        if (ma5[i] < minP) minP = ma5[i];
        if (ma5[i] > maxP) maxP = ma5[i];
      }
      if (ma10[i] !== null) {
        if (ma10[i] < minP) minP = ma10[i];
        if (ma10[i] > maxP) maxP = ma10[i];
      }
      if (typeof b.volume === "number" && b.volume > maxVol) {
        maxVol = b.volume;
      }
    });

    var priceAxis = computeNiceTicks(minP, maxP, 5);
    var plotW = K_W - K_PAD.left - K_PAD.right;
    var priceH = PRICE_BOTTOM - PRICE_TOP;
    var volH = VOL_BOTTOM - VOL_TOP;
    var slotW = plotW / bars.length;
    var bodyW = Math.max(3, Math.min(16, slotW * 0.62));

    function xCenter(i) {
      return K_PAD.left + (i + 0.5) * slotW;
    }

    function yPrice(val) {
      var ratio = (val - priceAxis.min) / (priceAxis.max - priceAxis.min || 1);
      return PRICE_TOP + (1 - ratio) * priceH;
    }

    function yVol(val) {
      if (maxVol <= 0 || typeof val !== "number" || val <= 0) {
        return VOL_BOTTOM;
      }
      return VOL_BOTTOM - (val / maxVol) * volH;
    }

    // Unit caption
    if (unit) {
      var unitEl = createSvgEl("text", {
        x: K_PAD.left - 10,
        y: PRICE_TOP - 8,
        "text-anchor": "end",
        fill: "#6b7280",
        "font-size": "10.5",
        "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
      });
      unitEl.textContent = unit;
      els.klineSvg.appendChild(unitEl);
    }

    // Price horizontal gridlines & labels
    priceAxis.ticks.forEach(function (tickVal) {
      var y = yPrice(tickVal);
      els.klineSvg.appendChild(createSvgEl("line", {
        x1: K_PAD.left,
        y1: y.toFixed(1),
        x2: K_PAD.left + plotW,
        y2: y.toFixed(1),
        stroke: "#e5ebf1",
        "stroke-width": "1"
      }));
      var lbl = createSvgEl("text", {
        x: K_PAD.left - 10,
        y: (y + 3.5).toFixed(1),
        "text-anchor": "end",
        fill: "#6b7280",
        "font-size": "10.5",
        "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
      });
      lbl.textContent = tickVal.toLocaleString("en-US", {
        maximumFractionDigits: Math.abs(tickVal) >= 100 ? 0 : 2
      });
      els.klineSvg.appendChild(lbl);
    });

    // Volume pane header & border
    els.klineSvg.appendChild(createSvgEl("line", {
      x1: K_PAD.left,
      y1: VOL_TOP - 8,
      x2: K_PAD.left + plotW,
      y2: VOL_TOP - 8,
      stroke: "#d8dfe8",
      "stroke-width": "1"
    }));
    var volLabel = createSvgEl("text", {
      x: K_PAD.left - 10,
      y: VOL_TOP + 6,
      "text-anchor": "end",
      fill: "#6b7280",
      "font-size": "10",
      "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
    });
    volLabel.textContent = maxVol > 0 ? fmtVolume(maxVol) : "VOL";
    els.klineSvg.appendChild(volLabel);

    var volCaption = createSvgEl("text", {
      x: K_PAD.left + 4,
      y: VOL_TOP + 6,
      "text-anchor": "start",
      fill: "#8a94a6",
      "font-size": "9.5"
    });
    volCaption.textContent = i18nT("volCaption");
    els.klineSvg.appendChild(volCaption);

    // Volume baseline
    els.klineSvg.appendChild(createSvgEl("line", {
      x1: K_PAD.left,
      y1: VOL_BOTTOM,
      x2: K_PAD.left + plotW,
      y2: VOL_BOTTOM,
      stroke: "#b8c4d4",
      "stroke-width": "1"
    }));

    // X-axis date ticks (evenly spaced, ~6 labels)
    var tickStep = Math.max(1, Math.ceil((bars.length - 1) / 5));
    for (var ti = 0; ti < bars.length; ti += tickStep) {
      var tx = xCenter(ti);
      var dText = createSvgEl("text", {
        x: tx.toFixed(1),
        y: DATE_Y,
        "text-anchor": "middle",
        fill: "#6b7280",
        "font-size": "10",
        "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
      });
      dText.textContent = bars[ti].date.slice(5);
      els.klineSvg.appendChild(dText);
    }
    if ((bars.length - 1) % tickStep !== 0 && bars.length > 1) {
      var lastX = xCenter(bars.length - 1);
      var lastText = createSvgEl("text", {
        x: lastX.toFixed(1),
        y: DATE_Y,
        "text-anchor": "middle",
        fill: "#102a43",
        "font-size": "10",
        "font-weight": "600",
        "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
      });
      lastText.textContent = bars[bars.length - 1].date.slice(5);
      els.klineSvg.appendChild(lastText);
    }

    // Candles + volume bars
    bars.forEach(function (b, i) {
      var cx = xCenter(i);
      var isUp = b.close >= b.open;
      var color = isUp ? COLOR_UP : COLOR_DOWN;

      // Wick
      els.klineSvg.appendChild(createSvgEl("line", {
        x1: cx.toFixed(1),
        y1: yPrice(b.high).toFixed(1),
        x2: cx.toFixed(1),
        y2: yPrice(b.low).toFixed(1),
        stroke: color,
        "stroke-width": "1.2"
      }));

      // Body
      var yOpen = yPrice(b.open);
      var yClose = yPrice(b.close);
      var topY = Math.min(yOpen, yClose);
      var bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      els.klineSvg.appendChild(createSvgEl("rect", {
        x: (cx - bodyW / 2).toFixed(1),
        y: topY.toFixed(1),
        width: bodyW.toFixed(1),
        height: bodyH.toFixed(1),
        fill: color
      }));

      // Volume bar
      if (typeof b.volume === "number" && b.volume > 0 && maxVol > 0) {
        var vy = yVol(b.volume);
        var vh = Math.max(1, VOL_BOTTOM - vy);
        els.klineSvg.appendChild(createSvgEl("rect", {
          x: (cx - bodyW / 2).toFixed(1),
          y: vy.toFixed(1),
          width: bodyW.toFixed(1),
          height: vh.toFixed(1),
          fill: color,
          "fill-opacity": "0.68"
        }));
      }
    });

    // MA5 & MA10 polylines
    function buildMaPolyline(values, strokeColor) {
      var segments = [];
      var current = [];
      values.forEach(function (val, i) {
        if (typeof val === "number" && Number.isFinite(val)) {
          current.push(xCenter(i).toFixed(1) + "," + yPrice(val).toFixed(1));
        } else if (current.length > 1) {
          segments.push(current.join(" "));
          current = [];
        } else {
          current = [];
        }
      });
      if (current.length > 1) {
        segments.push(current.join(" "));
      }
      segments.forEach(function (pts) {
        els.klineSvg.appendChild(createSvgEl("polyline", {
          points: pts,
          fill: "none",
          stroke: strokeColor,
          "stroke-width": "1.35",
          "stroke-linejoin": "round",
          "stroke-linecap": "round"
        }));
      });
    }

    buildMaPolyline(ma5, COLOR_MA5);
    buildMaPolyline(ma10, COLOR_MA10);

    // Crosshair line (hidden by default)
    var crosshair = createSvgEl("line", {
      x1: "0",
      y1: PRICE_TOP,
      x2: "0",
      y2: VOL_BOTTOM,
      stroke: "#7399c6",
      "stroke-width": "1",
      "stroke-dasharray": "3 3",
      visibility: "hidden"
    });
    els.klineSvg.appendChild(crosshair);

    // Full-height interactive hit targets per trading day
    var lastBar = bars[bars.length - 1];
    var lastPrevClose = fullBars.length >= 2 ? fullBars[fullBars.length - 2].close : null;
    updateOhlcReadout(lastBar, lastPrevClose, unit);

    bars.forEach(function (b, i) {
      var cx = xCenter(i);
      var prevIdx = startIdx + i - 1;
      var prevClose = prevIdx >= 0 ? fullBars[prevIdx].close : null;
      var hit = createSvgEl("rect", {
        x: (K_PAD.left + i * slotW).toFixed(1),
        y: PRICE_TOP,
        width: slotW.toFixed(1),
        height: VOL_BOTTOM - PRICE_TOP,
        fill: "transparent",
        class: "chart-hit-target",
        tabindex: "0",
        role: "button",
        "aria-label": b.date + " 收盘 " + fmtNum(b.close) + " 成交量 " + fmtVolume(b.volume)
      });

      function onEnter() {
        state.activeKlineDate = b.date;
        crosshair.setAttribute("x1", cx.toFixed(1));
        crosshair.setAttribute("x2", cx.toFixed(1));
        crosshair.setAttribute("visibility", "visible");
        updateOhlcReadout(b, prevClose, unit);
        showKlineTooltip(b, prevClose, cx, yPrice(b.high), unit);
      }

      function onLeave() {
        crosshair.setAttribute("visibility", "hidden");
        updateOhlcReadout(lastBar, lastPrevClose, unit);
        hideKlineTooltip();
      }

      hit.addEventListener("mouseenter", onEnter);
      hit.addEventListener("focus", onEnter);
      hit.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (state.activeKlineDate === b.date && els.klineTooltip && !els.klineTooltip.hidden) {
          onLeave();
        } else {
          onEnter();
        }
      });
      hit.addEventListener("mouseleave", onLeave);
      hit.addEventListener("blur", onLeave);
      els.klineSvg.appendChild(hit);
    });

    if (els.klineFootnote) {
      var updatedAt = (state.ohlcvData && state.ohlcvData.updated_at) || "—";
      els.klineFootnote.textContent = i18nLang() === "en"
        ? "Source: " + (record.source || "Yahoo Finance / Stooq") +
          " (" + (record.symbol || ticker) + ") · " + bars.length + " trading days · Fetched: " + updatedAt +
          " · Refresh: python scripts/update_daily_ohlcv.py"
        : "数据源：" + (record.source || "Yahoo Finance / Stooq") +
          "（" + (record.symbol || ticker) + "）· 展示 " + bars.length + " 个交易日 · 抓取时间：" + updatedAt +
          " · 手动更新命令：python scripts/update_daily_ohlcv.py";
    }
  }

  // Scenario projection chart (Phase 3)
  function hideTooltip() {
    state.activeScenarioPeriod = null;
    if (els.tooltip) {
      els.tooltip.hidden = true;
      clearNode(els.tooltip);
    }
  }

  function showTooltip(point, xSvg, ySvg, unit) {
    if (!els.tooltip || !els.stage) {
      return;
    }

    clearNode(els.tooltip);

    var head = document.createElement("div");
    head.className = "chart-tooltip-period";
    head.textContent = point.period + " · " + (point.kind === "actual" ? i18nT("actualTag") : i18nT("scenarioTag"));

    var valLine = document.createElement("div");
    valLine.className = "chart-tooltip-value tabular-num";
    valLine.textContent = fmtNum(point.value) + (unit ? " " + unit : "");

    els.tooltip.appendChild(head);
    els.tooltip.appendChild(valLine);

    if (typeof point.deltaPct === "number" && Number.isFinite(point.deltaPct)) {
      var deltaLine = document.createElement("div");
      deltaLine.className = "chart-tooltip-delta tabular-num";
      var dSign = point.deltaPct > 0 ? "+" : "";
      deltaLine.textContent = i18nT("vsLatest") + dSign + point.deltaPct.toFixed(2) + "%";
      els.tooltip.appendChild(deltaLine);
    }

    var xPct = (xSvg / VIEW_W) * 100;
    var yPct = (ySvg / VIEW_H) * 100;
    var clampedX = Math.max(16, Math.min(84, xPct));
    var placeBelow = yPct < 26;

    els.tooltip.style.left = clampedX + "%";
    els.tooltip.style.top = (placeBelow ? yPct + 6 : yPct - 4) + "%";
    els.tooltip.style.transform = placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)";
    els.tooltip.hidden = false;
  }

  function renderEmptyState(message) {
    clearNode(els.svg);
    hideTooltip();
    var text = createSvgEl("text", {
      x: VIEW_W / 2,
      y: VIEW_H / 2,
      "text-anchor": "middle",
      "dominant-baseline": "middle",
      fill: "#6b7280",
      "font-size": "13.5",
      "font-family": "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    });
    text.textContent = message;
    els.svg.appendChild(text);

    if (els.summary) {
      clearNode(els.summary);
    }
    if (els.formula) {
      els.formula.textContent = "情景推演公式：当前标的暂无可用的历史序列数据。";
    }
  }

  function updateSummaryAndFormula(lastActual, finalProjected, warningValue, unit) {
    if (els.summary) {
      clearNode(els.summary);
      var deltaPct = lastActual !== 0 ? ((finalProjected - lastActual) / lastActual) * 100 : 0;
      var sign = deltaPct > 0 ? "+" : "";

      var row1 = document.createElement("div");
      row1.className = "chart-summary-row";
      var k1 = document.createElement("span");
      k1.className = "chart-summary-label";
      k1.textContent = i18nT("latestActual");
      var v1 = document.createElement("span");
      v1.className = "chart-summary-value tabular-num";
      v1.textContent = fmtNum(lastActual) + (unit ? " " + unit : "");
      row1.appendChild(k1);
      row1.appendChild(v1);

      var row2 = document.createElement("div");
      row2.className = "chart-summary-row";
      var k2 = document.createElement("span");
      k2.className = "chart-summary-label";
      k2.textContent = i18nT("periodProjectedPrefix") + PROJECTION_STEPS + i18nT("periodProjectedSuffix");
      var v2 = document.createElement("span");
      v2.className = "chart-summary-value tabular-num" + (finalProjected < warningValue ? " is-warning" : " is-scenario");
      v2.textContent = fmtNum(finalProjected) + " (" + sign + deltaPct.toFixed(1) + "%)";
      row2.appendChild(k2);
      row2.appendChild(v2);

      els.summary.appendChild(row1);
      els.summary.appendChild(row2);
    }

    if (els.formula) {
      var cadence = detectSeriesCadence(state.currentStock);
      var unitSuffixZh = cadence === "monthly" ? " / 月" : (cadence === "quarterly" ? " / 季" : " / 期");
      var unitSuffixEn = cadence === "monthly" ? " per mo" : (cadence === "quarterly" ? " per qtr" : " per period");
      var gText = state.growthPct >= 0 ? "+ " + state.growthPct + "%" : "- " + Math.abs(state.growthPct) + "%";
      els.formula.textContent = i18nLang() === "en"
        ? "Projected = Latest Actual (" + fmtNum(lastActual) + ") × (1 " + gText + unitSuffixEn + ")^n × " +
          state.marginFactor.toFixed(2) + " (n = 1, 2, 3; Warning Line = Peak × 0.90 = " +
          fmtNum(warningValue) + (unit ? " " + unit : "") + ")"
        : "情景推演值 = 最近一期实际值 (" + fmtNum(lastActual) + ") × (1 " + gText + unitSuffixZh + ")^n × " +
          state.marginFactor.toFixed(2) + "（n = 1, 2, 3；红色警戒参考线 = 阶段高点 × 0.90 = " +
          fmtNum(warningValue) + (unit ? " " + unit : "") + "）";
    }
  }

  function drawScenario() {
    if (!els.svg) {
      return;
    }

    clearNode(els.svg);
    hideTooltip();

    var stock = state.currentStock;
    if (!stock || !Array.isArray(stock.series)) {
      renderEmptyState("暂无历史序列数据");
      return;
    }

    var actualPoints = [];
    stock.series.forEach(function (pt) {
      if (pt && typeof pt.actual_value === "number" && Number.isFinite(pt.actual_value)) {
        actualPoints.push({
          period: typeof pt.period === "string" ? pt.period : "—",
          value: pt.actual_value,
          kind: "actual",
          metricName: pt.metric_name,
          rawPoint: pt
        });
      }
    });

    if (actualPoints.length === 0) {
      renderEmptyState(i18nLang() === "en" ? "No historical series data available." : "暂无历史序列数据");
      return;
    }

    var meta = parseMetricMeta(actualPoints[0].rawPoint);
    if (els.subtitle && state.activeMode === "scenario") {
      els.subtitle.textContent = (i18nLang() === "en" ? "Non-Live · " : "非实盘数据 · ") + meta.full;
    }

    var lastActualObj = actualPoints[actualPoints.length - 1];
    var lastActual = lastActualObj.value;
    var peakActual = actualPoints[0].value;
    actualPoints.forEach(function (p) {
      if (p.value > peakActual) {
        peakActual = p.value;
      }
    });

    var warningValue = peakActual * WARNING_RATIO;
    var projectedPoints = [];
    for (var step = 1; step <= PROJECTION_STEPS; step += 1) {
      var projVal = lastActual * Math.pow(1 + state.growthPct / 100, step) * state.marginFactor;
      projectedPoints.push({
        period: nextPeriodLabel(lastActualObj.period, step),
        value: projVal,
        kind: "scenario",
        deltaPct: lastActual !== 0 ? ((projVal - lastActual) / lastActual) * 100 : 0
      });
    }

    var allPoints = actualPoints.concat(projectedPoints);
    var minVal = warningValue;
    var maxVal = warningValue;
    allPoints.forEach(function (p) {
      if (p.value < minVal) minVal = p.value;
      if (p.value > maxVal) maxVal = p.value;
    });

    var axis = computeNiceTicks(minVal, maxVal, 5);
    var plotW = VIEW_W - PAD.left - PAD.right;
    var plotH = VIEW_H - PAD.top - PAD.bottom;
    var totalCount = allPoints.length;

    function xAt(index) {
      if (totalCount <= 1) {
        return PAD.left + plotW / 2;
      }
      return PAD.left + (index / (totalCount - 1)) * plotW;
    }

    function yAt(value) {
      var ratio = (value - axis.min) / (axis.max - axis.min || 1);
      return PAD.top + (1 - ratio) * plotH;
    }

    var splitIndex = actualPoints.length - 1;
    var splitX = xAt(splitIndex);

    els.svg.appendChild(createSvgEl("rect", {
      x: splitX.toFixed(1),
      y: PAD.top,
      width: (PAD.left + plotW - splitX).toFixed(1),
      height: plotH,
      fill: "#f6f8fa"
    }));

    var zoneLabel = createSvgEl("text", {
      x: (splitX + (PAD.left + plotW - splitX) / 2).toFixed(1),
      y: PAD.top + 14,
      "text-anchor": "middle",
      fill: "#4f79ad",
      "font-size": "10",
      "font-weight": "600",
      "letter-spacing": "0.06em"
    });
    zoneLabel.textContent = i18nT("projectionZone");
    els.svg.appendChild(zoneLabel);

    if (meta.unit) {
      var unitText = createSvgEl("text", {
        x: PAD.left - 8,
        y: PAD.top - 12,
        "text-anchor": "end",
        fill: "#6b7280",
        "font-size": "10.5",
        "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
      });
      unitText.textContent = meta.unit;
      els.svg.appendChild(unitText);
    }

    axis.ticks.forEach(function (tickVal) {
      var y = yAt(tickVal);
      els.svg.appendChild(createSvgEl("line", {
        x1: PAD.left,
        y1: y.toFixed(1),
        x2: PAD.left + plotW,
        y2: y.toFixed(1),
        stroke: "#e5ebf1",
        "stroke-width": "1"
      }));

      var label = createSvgEl("text", {
        x: PAD.left - 10,
        y: (y + 3.5).toFixed(1),
        "text-anchor": "end",
        fill: "#6b7280",
        "font-size": "10.5",
        "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
      });
      label.textContent = tickVal.toLocaleString("en-US", {
        maximumFractionDigits: Math.abs(tickVal) >= 100 ? 0 : 2
      });
      els.svg.appendChild(label);
    });

    els.svg.appendChild(createSvgEl("line", {
      x1: splitX.toFixed(1),
      y1: PAD.top,
      x2: splitX.toFixed(1),
      y2: PAD.top + plotH,
      stroke: "#cbd5e1",
      "stroke-width": "1",
      "stroke-dasharray": "3 3"
    }));

    els.svg.appendChild(createSvgEl("line", {
      x1: PAD.left,
      y1: PAD.top + plotH,
      x2: PAD.left + plotW,
      y2: PAD.top + plotH,
      stroke: "#b8c4d4",
      "stroke-width": "1"
    }));

    allPoints.forEach(function (pt, idx) {
      var x = xAt(idx);
      var lbl = createSvgEl("text", {
        x: x.toFixed(1),
        y: PAD.top + plotH + 20,
        "text-anchor": "middle",
        fill: pt.kind === "scenario" ? "#4f79ad" : "#6b7280",
        "font-size": "9.5",
        "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
      });
      lbl.textContent = pt.period;
      els.svg.appendChild(lbl);
    });

    var warningY = yAt(warningValue);
    els.svg.appendChild(createSvgEl("line", {
      x1: PAD.left,
      y1: warningY.toFixed(1),
      x2: PAD.left + plotW,
      y2: warningY.toFixed(1),
      stroke: "#9b1c1c",
      "stroke-width": "1.4",
      "stroke-dasharray": "2 3"
    }));

    var warnLabelY = warningY - 6 < PAD.top + 10 ? warningY + 12 : warningY - 5;
    var warnLabel = createSvgEl("text", {
      x: PAD.left + 6,
      y: warnLabelY.toFixed(1),
      "text-anchor": "start",
      fill: "#9b1c1c",
      "font-size": "10",
      "font-weight": "600",
      "font-family": "ui-monospace, SFMono-Regular, Consolas, monospace"
    });
    warnLabel.textContent = i18nLang() === "en"
      ? "Warning " + fmtNum(warningValue) + " (Peak -10%)"
      : "警戒线 " + fmtNum(warningValue) + " (高点-10%)";
    els.svg.appendChild(warnLabel);

    var actualCoords = actualPoints.map(function (pt, idx) {
      return xAt(idx).toFixed(1) + "," + yAt(pt.value).toFixed(1);
    });
    els.svg.appendChild(createSvgEl("polyline", {
      points: actualCoords.join(" "),
      fill: "none",
      stroke: "#102a43",
      "stroke-width": "2.2",
      "stroke-linejoin": "round",
      "stroke-linecap": "round"
    }));

    var scenarioCoords = [xAt(splitIndex).toFixed(1) + "," + yAt(lastActual).toFixed(1)];
    projectedPoints.forEach(function (pt, pIdx) {
      scenarioCoords.push(xAt(actualPoints.length + pIdx).toFixed(1) + "," + yAt(pt.value).toFixed(1));
    });
    els.svg.appendChild(createSvgEl("polyline", {
      points: scenarioCoords.join(" "),
      fill: "none",
      stroke: "#4f79ad",
      "stroke-width": "2.2",
      "stroke-dasharray": "6 4",
      "stroke-linejoin": "round",
      "stroke-linecap": "round"
    }));

    allPoints.forEach(function (pt, idx) {
      var cx = xAt(idx);
      var cy = yAt(pt.value);
      var strokeColor = pt.kind === "scenario" ? "#4f79ad" : "#102a43";

      var group = createSvgEl("g", { class: "chart-point-group" });
      var dot = createSvgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: idx === splitIndex ? "4.6" : "3.6",
        fill: idx === splitIndex ? "#102a43" : "#ffffff",
        stroke: strokeColor,
        "stroke-width": "2"
      });
      var hit = createSvgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: "12",
        fill: "transparent",
        class: "chart-hit-target",
        tabindex: "0",
        role: "button",
        "aria-label": pt.period + " " + (pt.kind === "actual" ? "实际" : "推演") + " " + fmtNum(pt.value) + (meta.unit ? " " + meta.unit : "")
      });

      function onEnter() {
        state.activeScenarioPeriod = pt.period;
        dot.setAttribute("r", "5.5");
        showTooltip(pt, cx, cy, meta.unit);
      }

      function onLeave() {
        dot.setAttribute("r", idx === splitIndex ? "4.6" : "3.6");
        hideTooltip();
      }

      hit.addEventListener("mouseenter", onEnter);
      hit.addEventListener("focus", onEnter);
      hit.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (state.activeScenarioPeriod === pt.period && els.tooltip && !els.tooltip.hidden) {
          onLeave();
        } else {
          onEnter();
        }
      });
      hit.addEventListener("mouseleave", onLeave);
      hit.addEventListener("blur", onLeave);

      group.appendChild(dot);
      group.appendChild(hit);
      els.svg.appendChild(group);
    });

    var finalProjected = projectedPoints[projectedPoints.length - 1].value;
    updateSummaryAndFormula(lastActual, finalProjected, warningValue, meta.unit);
  }

  function applyModeUI() {
    updateSliderLabels(state.currentStock);
    var isKline = state.activeMode === "kline";
    if (els.modeKlineBtn) {
      els.modeKlineBtn.setAttribute("aria-selected", isKline ? "true" : "false");
    }
    if (els.modeScenarioBtn) {
      els.modeScenarioBtn.setAttribute("aria-selected", isKline ? "false" : "true");
    }
    if (els.klineView) {
      els.klineView.hidden = !isKline;
    }
    if (els.scenarioView) {
      els.scenarioView.hidden = isKline;
    }
    if (isKline) {
      drawKline();
    } else {
      drawScenario();
    }
  }

  function loadOhlcvOnce() {
    if (state.ohlcvLoaded) {
      return;
    }
    fetch(OHLCV_URL, { cache: "no-store" })
      .then(function (resp) {
        if (!resp.ok) {
          throw new Error("HTTP " + resp.status);
        }
        return resp.json();
      })
      .then(function (data) {
        state.ohlcvData = data;
        state.ohlcvLoaded = true;
        state.ohlcvError = "";
        if (state.activeMode === "kline") {
          drawKline();
        }
      })
      .catch(function (err) {
        state.ohlcvLoaded = true;
        state.ohlcvError = err && err.message ? err.message : "读取失败";
        if (state.activeMode === "kline") {
          drawKline();
        }
      });
  }

  function bindControlsOnce() {
    if (state.listenersBound) {
      return;
    }
    state.listenersBound = true;

    if (els.modeKlineBtn) {
      els.modeKlineBtn.addEventListener("click", function () {
        state.activeMode = "kline";
        applyModeUI();
      });
    }

    if (els.modeScenarioBtn) {
      els.modeScenarioBtn.addEventListener("click", function () {
        state.activeMode = "scenario";
        applyModeUI();
      });
    }

    els.rangeButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var days = parseInt(btn.getAttribute("data-days"), 10);
        if (Number.isFinite(days) && days > 0) {
          state.klineDays = days;
          els.rangeButtons.forEach(function (b) {
            b.classList.toggle("is-active", b === btn);
          });
          drawKline();
        }
      });
    });

    if (els.growthSlider) {
      els.growthSlider.addEventListener("input", function () {
        var parsed = parseFloat(els.growthSlider.value);
        state.growthPct = Number.isFinite(parsed) ? parsed : DEFAULT_GROWTH;
        if (els.growthValue) {
          els.growthValue.textContent = formatGrowthOutput(state.growthPct);
        }
        drawScenario();
      });
    }

    if (els.marginSlider) {
      els.marginSlider.addEventListener("input", function () {
        var parsed = parseFloat(els.marginSlider.value);
        state.marginFactor = Number.isFinite(parsed) ? parsed : DEFAULT_MARGIN;
        if (els.marginValue) {
          els.marginValue.textContent = state.marginFactor.toFixed(2) + "×";
        }
        drawScenario();
      });
    }

    if (els.resetBtn) {
      els.resetBtn.addEventListener("click", function () {
        state.growthPct = getDefaultGrowthForStock(state.currentStock);
        state.marginFactor = DEFAULT_MARGIN;
        syncControlInputs();
        drawScenario();
      });
    }

    if (els.stage) {
      els.stage.addEventListener("mouseleave", hideTooltip);
    }
    if (els.klineStage) {
      els.klineStage.addEventListener("mouseleave", hideKlineTooltip);
    }
    document.addEventListener("click", function (ev) {
      if (ev.target && typeof ev.target.closest === "function" && ev.target.closest(".chart-hit-target")) {
        return;
      }
      if (els.tooltip && !els.tooltip.hidden) {
        hideTooltip();
      }
      if (els.klineTooltip && !els.klineTooltip.hidden) {
        hideKlineTooltip();
        if (els.klineSvg) {
          var ch = els.klineSvg.querySelector("line[stroke-dasharray='3 3']");
          if (ch) {
            ch.setAttribute("visibility", "hidden");
          }
        }
      }
    });
    if (window.ResearchI18n && typeof window.ResearchI18n.onChange === "function") {
      window.ResearchI18n.onChange(function () {
        applyModeUI();
      });
    }
  }

  function renderStockChart(stock) {
    bindControlsOnce();
    loadOhlcvOnce();
    state.currentStock = stock || null;
    state.growthPct = getDefaultGrowthForStock(state.currentStock);
    state.marginFactor = DEFAULT_MARGIN;
    syncControlInputs();
    applyModeUI();
  }

  window.ResearchChart = {
    render: renderStockChart
  };
})();
