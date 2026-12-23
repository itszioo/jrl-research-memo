(function () {
  "use strict";

  var STOCKS_URL = "./data/stocks.json";
  var BRIEFS_URL = "./data/briefs.json";

  var state = {
    stocksByTicker: {},
    briefsByTicker: {},
    availableTickers: [],
    activeTicker: ""
  };

  var els = {
    banner: document.getElementById("brief-status-banner"),
    tickerBadge: document.getElementById("brief-ticker-badge"),
    chainLayer: document.getElementById("brief-chain-layer"),
    updatedAt: document.getElementById("brief-updated-at"),
    title: document.getElementById("brief-title"),
    execTakeaway: document.getElementById("brief-exec-takeaway"),
    callMeta: document.getElementById("brief-call-meta"),
    kpiGrid: document.getElementById("brief-kpi-grid"),
    sectionsGrid: document.getElementById("brief-sections-grid"),
    nextMeta: document.getElementById("brief-next-meta"),
    nextHero: document.getElementById("brief-next-header-card"),
    signalGrid: document.getElementById("brief-signal-grid"),
    lookbackPeriod: document.getElementById("brief-lookback-period"),
    lookbackContainer: document.getElementById("brief-lookback-container"),
    lookbackFootnote: document.getElementById("brief-lookback-footnote"),
    risksList: document.getElementById("brief-risks-list"),
    langZhBtn: document.getElementById("lang-zh-btn"),
    langEnBtn: document.getElementById("lang-en-btn")
  };

  function t(key) {
    return window.ResearchI18n ? window.ResearchI18n.t(key) : key;
  }

  function lang() {
    return window.ResearchI18n ? window.ResearchI18n.getLang() : "zh";
  }

  function pick(obj, key) {
    return window.ResearchI18n ? window.ResearchI18n.pick(obj, key) : (obj && obj[key] ? obj[key] : "");
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function showBanner(msg) {
    if (els.banner) {
      els.banner.textContent = msg;
      els.banner.hidden = false;
    }
  }

  function hideBanner() {
    if (els.banner) {
      els.banner.textContent = "";
      els.banner.hidden = true;
    }
  }

  function getQueryTicker() {
    try {
      var params = new URLSearchParams(window.location.search);
      return (params.get("ticker") || "").trim().toUpperCase();
    } catch (e) {
      return "";
    }
  }

  function renderKpis(kpis) {
    clearNode(els.kpiGrid);
    if (!Array.isArray(kpis)) return;
    kpis.forEach(function (kpi) {
      var card = document.createElement("div");
      card.className = "brief-kpi-card";

      var lbl = document.createElement("div");
      lbl.className = "brief-kpi-label";
      lbl.textContent = pick(kpi, "label") || "—";

      var val = document.createElement("div");
      val.className = "brief-kpi-value tabular-num";
      val.textContent = kpi.value || "—";

      var meta = document.createElement("div");
      meta.className = "brief-kpi-meta tabular-num";
      meta.textContent = [kpi.delta || "", kpi.period || ""].filter(Boolean).join(" · ");

      card.appendChild(lbl);
      card.appendChild(val);
      card.appendChild(meta);
      els.kpiGrid.appendChild(card);
    });
  }

  function renderCallSections(sections) {
    clearNode(els.sectionsGrid);
    var isEn = lang() === "en";
    if (!Array.isArray(sections)) return;
    sections.forEach(function (sec, idx) {
      var card = document.createElement("article");
      card.className = "brief-section-card";

      var head = document.createElement("div");
      head.className = "brief-section-head";

      var num = document.createElement("span");
      num.className = "brief-section-num tabular-num";
      num.textContent = String(idx + 1).padStart(2, "0");

      var title = document.createElement("h4");
      title.className = "brief-section-title";
      title.textContent = pick(sec, "title") || "—";

      head.appendChild(num);
      head.appendChild(title);
      card.appendChild(head);

      var summary = document.createElement("p");
      summary.className = "brief-section-summary";
      summary.textContent = pick(sec, "summary") || "";
      card.appendChild(summary);

      var bullets = isEn && Array.isArray(sec.bullets_en) ? sec.bullets_en : sec.bullets;
      if (Array.isArray(bullets) && bullets.length > 0) {
        var ul = document.createElement("ul");
        ul.className = "intel-list brief-bullets";
        bullets.forEach(function (b) {
          var li = document.createElement("li");
          li.textContent = String(b);
          ul.appendChild(li);
        });
        card.appendChild(ul);
      }

      els.sectionsGrid.appendChild(card);
    });
  }

  function renderNextEarnings(intel, briefNext) {
    clearNode(els.nextHero);
    clearNode(els.signalGrid);
    var isEn = lang() === "en";
    var next = intel && intel.next_earnings ? intel.next_earnings : null;

    if (next) {
      if (els.nextMeta) {
        els.nextMeta.textContent = (next.quarter || "") + " · " + (next.date || "");
      }
      var head = document.createElement("div");
      head.className = "intel-card-head";

      var title = document.createElement("h4");
      title.className = "intel-card-title";
      title.textContent = t("nextEarningsTitle");

      var pill = document.createElement("span");
      pill.className = "intel-status-pill" + (next.date_status === "confirmed" ? " is-confirmed" : "");
      pill.textContent = next.date_status === "confirmed" ? t("dateConfirmed") : t("dateEstimated");

      head.appendChild(title);
      head.appendChild(pill);
      els.nextHero.appendChild(head);

      var dateRow = document.createElement("div");
      dateRow.className = "intel-date-row";

      var dateVal = document.createElement("span");
      dateVal.className = "intel-date-val tabular-num";
      dateVal.textContent = next.date || "TBD";

      var qtr = document.createElement("span");
      qtr.className = "intel-quarter-badge tabular-num";
      qtr.textContent = next.quarter || "";

      dateRow.appendChild(dateVal);
      if (qtr.textContent) dateRow.appendChild(qtr);
      els.nextHero.appendChild(dateRow);

      var meta = document.createElement("div");
      meta.className = "intel-meta-line";
      meta.textContent = [pick(next, "session"), pick(next, "call_note")].filter(Boolean).join(" · ");
      els.nextHero.appendChild(meta);

      var wpArr = isEn && Array.isArray(next.watchpoints_en) ? next.watchpoints_en : next.watchpoints;
      if (Array.isArray(wpArr) && wpArr.length > 0) {
        var wpLbl = document.createElement("div");
        wpLbl.className = "intel-sub-label";
        wpLbl.textContent = t("watchpointsLabel");
        els.nextHero.appendChild(wpLbl);

        var ul = document.createElement("ul");
        ul.className = "intel-list";
        wpArr.forEach(function (w) {
          var li = document.createElement("li");
          li.textContent = String(w);
          ul.appendChild(li);
        });
        els.nextHero.appendChild(ul);
      }
    }

    if (briefNext) {
      var pairs = [
        {
          title: t("briefBullTitle"),
          cls: "brief-signal-card--bull",
          items: isEn && Array.isArray(briefNext.bull_signals_en) ? briefNext.bull_signals_en : briefNext.bull_signals
        },
        {
          title: t("briefBearTitle"),
          cls: "brief-signal-card--bear",
          items: isEn && Array.isArray(briefNext.bear_signals_en) ? briefNext.bear_signals_en : briefNext.bear_signals
        }
      ];
      pairs.forEach(function (p) {
        var card = document.createElement("div");
        card.className = "brief-signal-card " + p.cls;

        var h = document.createElement("h4");
        h.className = "brief-signal-title";
        h.textContent = p.title;
        card.appendChild(h);

        if (Array.isArray(p.items) && p.items.length > 0) {
          var list = document.createElement("ul");
          list.className = "intel-list";
          p.items.forEach(function (txt) {
            var li = document.createElement("li");
            li.textContent = String(txt);
            list.appendChild(li);
          });
          card.appendChild(list);
        }
        els.signalGrid.appendChild(card);
      });
    }
  }

  function renderLookback(intel) {
    clearNode(els.lookbackContainer);
    var isEn = lang() === "en";
    var lb = intel && intel.lookback_12m ? intel.lookback_12m : null;
    var items = lb && Array.isArray(lb.items) ? lb.items : [];
    if (els.lookbackPeriod) {
      els.lookbackPeriod.textContent = lb ? pick(lb, "period") : "";
    }
    if (items.length === 0) return;

    var wrap = document.createElement("div");
    wrap.className = "lookback-table-wrap";

    var table = document.createElement("table");
    table.className = "lookback-table";

    var thead = document.createElement("thead");
    var hr = document.createElement("tr");
    [
      { key: "lookbackColDate", cls: "lb-col-date" },
      { key: "lookbackColType", cls: "lb-col-type" },
      { key: "lookbackColEvent", cls: "lb-col-event" },
      { key: "lookbackColStatus", cls: "lb-col-status" },
      { key: "lookbackColOutcome", cls: "lb-col-outcome" }
    ].forEach(function (col) {
      var th = document.createElement("th");
      th.scope = "col";
      th.className = col.cls;
      th.textContent = t(col.key);
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    items.forEach(function (ev) {
      var tr = document.createElement("tr");

      var tdDate = document.createElement("td");
      tdDate.className = "lb-date tabular-num";
      tdDate.textContent = ev.date || "—";

      var tdCat = document.createElement("td");
      var catTag = document.createElement("span");
      catTag.className = "lookback-cat-tag";
      catTag.textContent = pick(ev, "category") || "—";
      tdCat.appendChild(catTag);

      var tdEvent = document.createElement("td");
      tdEvent.className = "lb-event";
      tdEvent.textContent = pick(ev, "event") || "—";

      var tdStatus = document.createElement("td");
      var badge = document.createElement("span");
      var stKey = typeof ev.status === "string" ? ev.status : "pending";
      badge.className = "lookback-badge lookback-badge--" + stKey;
      badge.textContent = pick(ev, "status_label") || stKey;
      tdStatus.appendChild(badge);

      var tdOutcome = document.createElement("td");
      tdOutcome.className = "lb-outcome";
      tdOutcome.textContent = pick(ev, "outcome") || "—";

      tr.appendChild(tdDate);
      tr.appendChild(tdCat);
      tr.appendChild(tdEvent);
      tr.appendChild(tdStatus);
      tr.appendChild(tdOutcome);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    els.lookbackContainer.appendChild(wrap);

    if (els.lookbackFootnote) {
      var sf = lb.source_file || "raw_docs";
      els.lookbackFootnote.textContent = isEn
        ? "Source archive: " + sf + " (expected earnings dates are subject to official IR confirmation)."
        : "底稿来源：" + sf + "（下一次预计财报日期以公司 IR 官方最终公告为准）。";
    }
  }

  function renderRisks(stock) {
    clearNode(els.risksList);
    var rules = lang() === "en" && Array.isArray(stock.falsification_rules_en)
      ? stock.falsification_rules_en
      : stock.falsification_rules;
    if (!Array.isArray(rules)) return;
    rules.forEach(function (rule, idx) {
      var li = document.createElement("li");
      li.className = "falsification-item";
      var num = document.createElement("span");
      num.className = "falsification-index";
      num.textContent = String(idx + 1).padStart(2, "0");
      var txt = document.createElement("span");
      txt.textContent = String(rule);
      li.appendChild(num);
      li.appendChild(txt);
      els.risksList.appendChild(li);
    });
  }

  function renderBrief() {
    var ticker = state.activeTicker;
    var stock = state.stocksByTicker[ticker];
    var brief = state.briefsByTicker[ticker];
    if (!stock || !brief) {
      showBanner("No detailed brief available for ticker: " + (ticker || "—"));
      return;
    }
    hideBanner();

    document.title = pick(brief, "report_title") || t("briefPageTitle");
    var stockName = pick(stock, "name");
    els.tickerBadge.textContent = stockName ? ticker + " · " + stockName : ticker;
    els.chainLayer.textContent = pick(stock, "chain_layer") || "—";
    els.updatedAt.textContent = stock.updated_at || "—";
    els.title.textContent = pick(brief, "report_title") || pick(stock, "name");
    els.execTakeaway.textContent = pick(brief, "executive_takeaway") || "";

    var intel = stock.earnings_intel || {};
    if (els.callMeta && intel.last_call) {
      els.callMeta.textContent = [pick(intel.last_call, "title"), intel.last_call.date || ""].filter(Boolean).join(" · ");
    }

    renderKpis(brief.kpis);
    renderCallSections(brief.call_sections);
    renderNextEarnings(intel, brief.next_earnings_deep);
    renderLookback(intel);
    renderRisks(stock);
  }

  function scrollToHashIfPresent() {
    var hash = window.location.hash;
    if (!hash || hash.length < 2) return;
    var target = document.getElementById(hash.slice(1));
    if (target) {
      target.scrollIntoView({ behavior: "auto", block: "start" });
    }
  }

  function bindLang() {
    if (!window.ResearchI18n) return;
    window.ResearchI18n.applyStaticDom();
    if (els.langZhBtn) {
      els.langZhBtn.addEventListener("click", function () { window.ResearchI18n.setLang("zh"); });
    }
    if (els.langEnBtn) {
      els.langEnBtn.addEventListener("click", function () { window.ResearchI18n.setLang("en"); });
    }
    window.ResearchI18n.onChange(function () {
      if (state.activeTicker) renderBrief();
    });
  }

  function bindSmartHeader() {
    var header = document.querySelector(".site-header");
    if (!header) {
      return;
    }

    var lastY = Math.max(0, window.scrollY || window.pageYOffset || 0);
    var downAcc = 0;
    var upAcc = 0;
    var ticking = false;

    function updateHeader() {
      ticking = false;
      var currentY = window.scrollY || window.pageYOffset || 0;

      if (currentY <= 60) {
        header.classList.remove("is-hidden");
        header.classList.remove("is-elevated");
        downAcc = 0;
        upAcc = 0;
        lastY = Math.max(0, currentY);
        return;
      }

      var maxScroll = document.documentElement.scrollHeight;
      if (window.innerHeight + currentY >= maxScroll - 20) {
        lastY = currentY;
        return;
      }

      var delta = currentY - lastY;
      lastY = currentY;

      if (delta > 0) {
        downAcc += delta;
        upAcc = 0;
        if (downAcc > 14) {
          header.classList.add("is-hidden");
          header.classList.remove("is-elevated");
          downAcc = 0;
        }
      } else if (delta < 0) {
        upAcc += -delta;
        downAcc = 0;
        if (upAcc > 10) {
          header.classList.remove("is-hidden");
          header.classList.add("is-elevated");
          upAcc = 0;
        }
      }
    }

    window.addEventListener("scroll", function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateHeader);
      }
    }, { passive: true });
  }

  function init() {
    bindLang();
    bindSmartHeader();
    Promise.all([
      fetch(STOCKS_URL, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("stocks HTTP " + r.status); return r.json(); }),
      fetch(BRIEFS_URL, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("briefs HTTP " + r.status); return r.json(); })
    ])
      .then(function (pair) {
        var stocksArr = pair[0];
        var briefsObj = pair[1] && pair[1].briefs ? pair[1].briefs : {};
        stocksArr.forEach(function (s) {
          if (s && s.ticker) state.stocksByTicker[s.ticker.toUpperCase()] = s;
        });
        state.briefsByTicker = briefsObj;
        state.availableTickers = Object.keys(briefsObj);

        var requested = getQueryTicker();
        if (requested && briefsObj[requested]) {
          state.activeTicker = requested;
        } else if (state.availableTickers.length > 0) {
          state.activeTicker = state.availableTickers[0];
        }
        renderBrief();
        scrollToHashIfPresent();
      })
      .catch(function (err) {
        showBanner("Failed to load brief data (" + (err && err.message ? err.message : "unknown") + "). Serve via python -m http.server 8000 --directory web.");
      });
  }

  init();
})();
