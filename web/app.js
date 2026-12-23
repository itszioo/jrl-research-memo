(function () {
  "use strict";

  var DATA_URL = "./data/stocks.json";
  var PERSONAS_URL = "./data/personas.json";
  var AUDIT_LOG_URL = "./data/audit_log.json";
  var PERSPECTIVE_ORDER = [
    { key: "buffett", fallbackName: "巴菲特", fallbackNameEn: "Warren Buffett", fallbackSubtitle: "价值与护城河 · 安全边际核查", fallbackSubtitleEn: "Moats & Intrinsic Value · Margin of Safety" },
    { key: "duan_yongping", fallbackName: "段永平", fallbackNameEn: "Duan Yongping", fallbackSubtitle: "本分与商业模式 · 自由现金流核查", fallbackSubtitleEn: "Benfen & Business Model · Free Cash Flow" },
    { key: "munger", fallbackName: "芒格", fallbackNameEn: "Charlie Munger", fallbackSubtitle: "逆向思维 · 心理偏误与均值回归", fallbackSubtitleEn: "Inversion · Biases & Mean Reversion" },
    { key: "michael_burry", fallbackName: "迈克尔·伯里", fallbackNameEn: "Michael Burry", fallbackSubtitle: "大空头原型 · 逆向与泡沫核查", fallbackSubtitleEn: "Contrarian · Bubble & Stress-Test Review" },
    { key: "ray_dalio", fallbackName: "瑞·达利欧", fallbackNameEn: "Ray Dalio", fallbackSubtitle: "桥水创始人 · 周期与风险分散", fallbackSubtitleEn: "Bridgewater · Macro Cycles & Risk Parity" }
  ];
  var STATUS_CLASS = {
    pass: { labelKey: "statusPass", className: "badge--pass" },
    watch: { labelKey: "statusWatch", className: "badge--watch" },
    insufficient: { labelKey: "statusInsufficient", className: "badge--insufficient" }
  };

  var state = {
    stocks: [],
    personas: {},
    auditPayload: null,
    activeIndex: 0
  };

  var els = {
    tabs: document.getElementById("ticker-tabs"),
    banner: document.getElementById("status-banner"),
    tickerBadge: document.getElementById("ticker-badge"),
    chainLayer: document.getElementById("chain-layer"),
    updatedAt: document.getElementById("updated-at"),
    tickerName: document.getElementById("ticker-name"),
    oneLineSummary: document.getElementById("one-line-summary"),
    metricsGrid: document.getElementById("metrics-grid"),
    klineLayout: document.getElementById("kline-layout"),
    klineIntelPanel: document.getElementById("kline-intel-panel"),
    lookbackSection: document.getElementById("lookback-section"),
    lookbackPeriod: document.getElementById("lookback-period"),
    lookbackBriefLink: document.getElementById("lookback-brief-link"),
    lookbackList: document.getElementById("lookback-list"),
    lookbackFootnote: document.getElementById("lookback-footnote"),
    holdingsSection: document.getElementById("holdings-section"),
    holdingsMeta: document.getElementById("holdings-meta"),
    holdingsGrid: document.getElementById("holdings-grid"),
    holdingsFootnote: document.getElementById("holdings-footnote"),
    perspectivesGrid: document.getElementById("perspectives-grid"),
    falsificationList: document.getElementById("falsification-list"),
    drawer: document.getElementById("info-drawer"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
    drawerToggleBtn: document.getElementById("drawer-toggle-btn"),
    drawerCloseBtn: document.getElementById("drawer-close-btn"),
    auditLogContainer: document.getElementById("audit-log-container"),
    langZhBtn: document.getElementById("lang-zh-btn"),
    langEnBtn: document.getElementById("lang-en-btn")
  };

  function i18nT(key) {
    return window.ResearchI18n ? window.ResearchI18n.t(key) : key;
  }

  function i18nLang() {
    return window.ResearchI18n ? window.ResearchI18n.getLang() : "zh";
  }

  function i18nPick(obj, key) {
    return window.ResearchI18n ? window.ResearchI18n.pick(obj, key) : (obj && obj[key] ? obj[key] : "");
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function showBanner(message) {
    els.banner.textContent = message;
    els.banner.hidden = false;
  }

  function hideBanner() {
    els.banner.textContent = "";
    els.banner.hidden = true;
  }

  function formatMetricValue(value, unit) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return {
        isEmpty: true,
        text: i18nT("emptyValue"),
        unitText: ""
      };
    }

    var maxFrac = Math.abs(value) > 0 && Math.abs(value) < 1 ? 3 : 2;
    var formatted = value.toLocaleString("en-US", {
      maximumFractionDigits: maxFrac
    });
    return {
      isEmpty: false,
      text: formatted,
      unitText: typeof unit === "string" ? unit : ""
    };
  }

  function renderTabs() {
    clearNode(els.tabs);
    state.stocks.forEach(function (stock, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ticker-tab";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", idx === state.activeIndex ? "true" : "false");
      btn.setAttribute("tabindex", idx === state.activeIndex ? "0" : "-1");

      btn.textContent = stock.ticker ? String(stock.ticker) : String(idx + 1);
      btn.addEventListener("click", function () {
        if (state.activeIndex !== idx) {
          state.activeIndex = idx;
          renderTabs();
          renderActiveStock();
        }
      });

      els.tabs.appendChild(btn);
    });
  }

  function createMetricCard(metric) {
    var formatted = formatMetricValue(metric.value, metric.unit);
    var card = document.createElement("article");
    card.className = "metric-card" + (formatted.isEmpty ? " metric-card--empty" : "");

    var quoteRaw = i18nPick(metric, "source_quote");
    var quoteText = typeof quoteRaw === "string" && quoteRaw.trim()
      ? quoteRaw.trim()
      : i18nT("noQuote");
    var sourceFile = typeof metric.source_file === "string" && metric.source_file.trim()
      ? metric.source_file.trim()
      : i18nT("noSourceFile");
    var periodText = typeof metric.period === "string" && metric.period.trim()
      ? metric.period.trim()
      : i18nT("noPeriod");

    var labelEl = document.createElement("div");
    labelEl.className = "metric-label";
    var labelRaw = i18nPick(metric, "label");
    labelEl.textContent = typeof labelRaw === "string" && labelRaw.trim() ? labelRaw.trim() : "—";

    var valueRow = document.createElement("div");
    valueRow.className = "metric-value-row";

    var valueEl = document.createElement("span");
    valueEl.className = formatted.isEmpty ? "metric-value--empty" : "metric-value";
    valueEl.textContent = formatted.text;
    valueRow.appendChild(valueEl);

    if (!formatted.isEmpty && formatted.unitText) {
      var unitEl = document.createElement("span");
      unitEl.className = "metric-unit";
      unitEl.textContent = formatted.unitText;
      valueRow.appendChild(unitEl);
    }

    var metaEl = document.createElement("div");
    metaEl.className = "metric-meta";

    var metaLineTop = document.createElement("div");
    metaLineTop.className = "metric-meta-line";

    var periodEl = document.createElement("span");
    periodEl.className = "metric-period";
    periodEl.textContent = periodText;

    var toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "metric-quote-toggle-btn";
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.textContent = i18nT("viewQuote");

    metaLineTop.appendChild(periodEl);
    metaLineTop.appendChild(toggleBtn);

    var sourceEl = document.createElement("div");
    sourceEl.className = "metric-source-file";
    sourceEl.textContent = sourceFile;

    metaEl.appendChild(metaLineTop);
    metaEl.appendChild(sourceEl);

    var quotePanel = document.createElement("div");
    quotePanel.className = "metric-quote-panel";
    quotePanel.hidden = true;

    var quoteLabel = document.createElement("span");
    quoteLabel.className = "metric-quote-label";
    quoteLabel.textContent = "SOURCE QUOTE · " + sourceFile;

    var quoteBody = document.createElement("span");
    quoteBody.textContent = quoteText;

    quotePanel.appendChild(quoteLabel);
    quotePanel.appendChild(quoteBody);

    card.appendChild(labelEl);
    card.appendChild(valueRow);
    card.appendChild(metaEl);
    card.appendChild(quotePanel);

    function toggleExpand() {
      var expanded = card.classList.toggle("is-expanded");
      quotePanel.hidden = !expanded;
      toggleBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
      toggleBtn.textContent = expanded ? i18nT("hideQuote") : i18nT("viewQuote");
    }

    toggleBtn.addEventListener("click", toggleExpand);

    return card;
  }

  function renderMetrics(metrics) {
    clearNode(els.metricsGrid);
    if (!Array.isArray(metrics) || metrics.length === 0) {
      var empty = document.createElement("p");
      empty.className = "chart-placeholder-text";
      empty.textContent = i18nT("noMetrics");
      els.metricsGrid.appendChild(empty);
      return;
    }

    metrics.forEach(function (metric) {
      if (metric && typeof metric === "object") {
        els.metricsGrid.appendChild(createMetricCard(metric));
      }
    });
  }

  function createHoldingsTable(items, maxWeight) {
    var wrap = document.createElement("div");
    wrap.className = "holdings-table-wrap";

    var table = document.createElement("table");
    table.className = "holdings-table";

    var thead = document.createElement("thead");
    var headRow = document.createElement("tr");
    [
      { text: i18nT("colRank"), cls: "col-rank" },
      { text: i18nT("colTicker"), cls: "col-ticker" },
      { text: i18nT("colName"), cls: "col-name" },
      { text: i18nT("colWeight"), cls: "col-weight" }
    ].forEach(function (col) {
      var th = document.createElement("th");
      th.scope = "col";
      th.className = col.cls;
      th.textContent = col.text;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    items.forEach(function (item) {
      if (!item || typeof item !== "object") {
        return;
      }
      var tr = document.createElement("tr");

      var tdRank = document.createElement("td");
      tdRank.className = "holding-rank tabular-num";
      tdRank.textContent = typeof item.rank === "number" ? String(item.rank).padStart(2, "0") : "—";

      var tdTicker = document.createElement("td");
      tdTicker.className = "holding-ticker tabular-num";
      tdTicker.textContent = typeof item.ticker === "string" ? item.ticker : "—";

      var tdName = document.createElement("td");
      tdName.className = "holding-name";
      tdName.textContent = typeof item.name === "string" ? item.name : "—";

      var tdWeight = document.createElement("td");
      tdWeight.className = "holding-weight-cell";

      var weightBox = document.createElement("div");
      weightBox.className = "holding-weight-inner";

      var weightNum = typeof item.weight === "number" && Number.isFinite(item.weight)
        ? item.weight
        : null;

      if (weightNum !== null && maxWeight > 0) {
        var barTrack = document.createElement("span");
        barTrack.className = "holding-bar-track";
        barTrack.setAttribute("aria-hidden", "true");

        var barFill = document.createElement("span");
        barFill.className = "holding-bar-fill";
        var pctWidth = Math.max(2, Math.min(100, (weightNum / maxWeight) * 100));
        barFill.style.width = pctWidth.toFixed(1) + "%";
        barTrack.appendChild(barFill);
        weightBox.appendChild(barTrack);
      }

      var weightText = document.createElement("span");
      weightText.className = "holding-weight-num tabular-num";
      weightText.textContent = weightNum !== null ? weightNum.toFixed(2) + "%" : "—";
      weightBox.appendChild(weightText);

      tdWeight.appendChild(weightBox);

      tr.appendChild(tdRank);
      tr.appendChild(tdTicker);
      tr.appendChild(tdName);
      tr.appendChild(tdWeight);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderTopHoldings(topHoldings) {
    if (!els.holdingsGrid) {
      return;
    }

    clearNode(els.holdingsGrid);
    if (els.holdingsMeta) {
      els.holdingsMeta.textContent = "";
    }
    if (els.holdingsFootnote) {
      els.holdingsFootnote.textContent = "";
    }

    var items = topHoldings && Array.isArray(topHoldings.items) ? topHoldings.items : [];
    if (items.length === 0) {
      if (els.holdingsSection) {
        els.holdingsSection.hidden = true;
      }
      return;
    }

    if (els.holdingsSection) {
      els.holdingsSection.hidden = false;
    }

    var totalWeight = 0;
    var maxWeight = 0;
    items.forEach(function (item) {
      if (item && typeof item.weight === "number" && Number.isFinite(item.weight)) {
        totalWeight += item.weight;
        if (item.weight > maxWeight) {
          maxWeight = item.weight;
        }
      }
    });

    var isEn = i18nLang() === "en";
    var metaParts = [
      isEn
        ? "Top " + items.length + " Combined Weight: " + totalWeight.toFixed(2) + "%"
        : "前 " + items.length + " 大合计权重：" + totalWeight.toFixed(2) + "%"
    ];
    var srcLabel = i18nPick(topHoldings, "source_label");
    if (typeof srcLabel === "string" && srcLabel.trim()) {
      metaParts.push((isEn ? "Source: " : "口径：") + srcLabel.trim());
    }
    if (typeof topHoldings.as_of === "string" && topHoldings.as_of.trim()) {
      metaParts.push((isEn ? "As of: " : "截止：") + topHoldings.as_of.trim());
    }
    if (els.holdingsMeta) {
      els.holdingsMeta.textContent = metaParts.join(" · ");
    }

    var mid = Math.ceil(items.length / 2);
    els.holdingsGrid.appendChild(createHoldingsTable(items.slice(0, mid), maxWeight));
    if (items.length > mid) {
      els.holdingsGrid.appendChild(createHoldingsTable(items.slice(mid), maxWeight));
    }

    if (els.holdingsFootnote) {
      var sourceFile = typeof topHoldings.source_file === "string" && topHoldings.source_file.trim()
        ? topHoldings.source_file.trim()
        : "raw_docs";
      var noteText = i18nPick(topHoldings, "note");
      var baseFoot = isEn
        ? "Source archive: " + sourceFile + " (multi-class shares such as Alphabet Class A/C are listed separately per index convention; weights fluctuate daily)."
        : "底稿来源：" + sourceFile + "（多类别股票如 Alphabet Class A/C 按指数口径分别列示，权重随市价每日浮动）。";
      els.holdingsFootnote.textContent = noteText ? baseFoot + " " + noteText : baseFoot;
    }
  }

  function renderPerspectives(perspectives) {
    clearNode(els.perspectivesGrid);
    var sourceObj = perspectives && typeof perspectives === "object" ? perspectives : {};
    var isEn = i18nLang() === "en";
    els.perspectivesGrid.classList.toggle("perspectives-grid--five", PERSPECTIVE_ORDER.length === 5);

    PERSPECTIVE_ORDER.forEach(function (entry) {
      var item = sourceObj[entry.key] && typeof sourceObj[entry.key] === "object"
        ? sourceObj[entry.key]
        : {};
      var persona = state.personas && state.personas[entry.key] && typeof state.personas[entry.key] === "object"
        ? state.personas[entry.key]
        : null;
      var statusMeta = STATUS_CLASS[item.status] || STATUS_CLASS.insufficient;

      var card = document.createElement("article");
      card.className = "perspective-card";

      var head = document.createElement("div");
      head.className = "perspective-head";

      var titleGroup = document.createElement("div");
      titleGroup.className = "perspective-title-group";

      var nameEl = document.createElement("h4");
      nameEl.className = "perspective-name";
      var pickedName = i18nPick(item, "name");
      nameEl.textContent = typeof pickedName === "string" && pickedName.trim()
        ? pickedName.trim()
        : (isEn ? entry.fallbackNameEn : entry.fallbackName);

      var pickedSubtitle = i18nPick(item, "subtitle");
      var personaSubtitle = persona ? i18nPick(persona, "subtitle") : "";
      var subtitleEl = document.createElement("div");
      subtitleEl.className = "perspective-subtitle";
      subtitleEl.textContent = (typeof pickedSubtitle === "string" && pickedSubtitle.trim())
        ? pickedSubtitle.trim()
        : ((typeof personaSubtitle === "string" && personaSubtitle.trim())
          ? personaSubtitle.trim()
          : (isEn ? entry.fallbackSubtitleEn : entry.fallbackSubtitle));

      titleGroup.appendChild(nameEl);
      titleGroup.appendChild(subtitleEl);

      var badgeEl = document.createElement("span");
      badgeEl.className = "status-badge " + statusMeta.className;
      badgeEl.textContent = i18nT(statusMeta.labelKey);

      head.appendChild(titleGroup);
      head.appendChild(badgeEl);

      var reasonEl = document.createElement("p");
      reasonEl.className = "perspective-reason";
      var pickedReason = i18nPick(item, "reason");
      reasonEl.textContent = typeof pickedReason === "string" && pickedReason.trim()
        ? pickedReason.trim()
        : i18nT("noReason");

      var foot = document.createElement("div");
      foot.className = "perspective-foot";

      var sourceLabel = typeof item.source_prompt === "string" && item.source_prompt.trim()
        ? item.source_prompt.trim()
        : (persona && Array.isArray(persona.github_sources) && persona.github_sources[0]
          ? persona.github_sources[0]
          : "GitHub");

      var sourceEl = document.createElement("span");
      sourceEl.className = "perspective-source";
      sourceEl.textContent = sourceLabel;

      var toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "perspective-prompt-btn";
      toggleBtn.setAttribute("aria-expanded", "false");
      toggleBtn.textContent = i18nT("viewFramework");

      foot.appendChild(sourceEl);
      foot.appendChild(toggleBtn);

      var panel = document.createElement("div");
      panel.className = "perspective-prompt-panel";
      panel.hidden = true;

      if (persona) {
        var promptLabel = document.createElement("span");
        promptLabel.className = "metric-quote-label";
        promptLabel.textContent = "DISTILLED SYSTEM PROMPT";
        panel.appendChild(promptLabel);

        var promptBody = document.createElement("p");
        promptBody.className = "perspective-prompt-text";
        var pickedPrompt = i18nPick(persona, "system_prompt");
        promptBody.textContent = typeof pickedPrompt === "string" && pickedPrompt.trim()
          ? pickedPrompt.trim()
          : i18nT("noPrompt");
        panel.appendChild(promptBody);

        var rulesArr = isEn && Array.isArray(persona.if_then_rules_en)
          ? persona.if_then_rules_en
          : persona.if_then_rules;
        if (Array.isArray(rulesArr) && rulesArr.length > 0) {
          var rulesLabel = document.createElement("span");
          rulesLabel.className = "metric-quote-label perspective-sub-label";
          rulesLabel.textContent = "IF-THEN RULES";
          panel.appendChild(rulesLabel);

          var rulesList = document.createElement("ul");
          rulesList.className = "perspective-rules-list";
          rulesArr.forEach(function (rule) {
            var li = document.createElement("li");
            li.textContent = String(rule);
            rulesList.appendChild(li);
          });
          panel.appendChild(rulesList);
        }

        if (Array.isArray(persona.github_sources) && persona.github_sources.length > 0) {
          var srcLabel = document.createElement("span");
          srcLabel.className = "metric-quote-label perspective-sub-label";
          srcLabel.textContent = "GITHUB SOURCES";
          panel.appendChild(srcLabel);

          var srcBody = document.createElement("div");
          srcBody.className = "perspective-source-list";
          persona.github_sources.forEach(function (src) {
            var line = document.createElement("div");
            line.textContent = String(src);
            srcBody.appendChild(line);
          });
          panel.appendChild(srcBody);
        }
      } else {
        var fallbackBody = document.createElement("p");
        fallbackBody.className = "perspective-prompt-text";
        fallbackBody.textContent = sourceLabel;
        panel.appendChild(fallbackBody);
      }

      toggleBtn.addEventListener("click", function () {
        var expanded = card.classList.toggle("is-prompt-open");
        panel.hidden = !expanded;
        toggleBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
        toggleBtn.textContent = expanded ? i18nT("hideFramework") : i18nT("viewFramework");
      });

      card.appendChild(head);
      card.appendChild(reasonEl);
      card.appendChild(foot);
      card.appendChild(panel);
      els.perspectivesGrid.appendChild(card);
    });
  }

  function renderFalsificationRules(stock) {
    clearNode(els.falsificationList);
    var rules = i18nLang() === "en" && Array.isArray(stock.falsification_rules_en)
      ? stock.falsification_rules_en
      : stock.falsification_rules;

    if (!Array.isArray(rules) || rules.length === 0) {
      var emptyItem = document.createElement("li");
      emptyItem.className = "falsification-item";
      emptyItem.textContent = i18nT("noRules");
      els.falsificationList.appendChild(emptyItem);
      return;
    }

    rules.forEach(function (rule, idx) {
      var li = document.createElement("li");
      li.className = "falsification-item";

      var indexEl = document.createElement("span");
      indexEl.className = "falsification-index";
      indexEl.textContent = String(idx + 1).padStart(2, "0");

      var textEl = document.createElement("span");
      textEl.textContent = typeof rule === "string" ? rule : "";

      li.appendChild(indexEl);
      li.appendChild(textEl);
      els.falsificationList.appendChild(li);
    });
  }

  function renderEarningsIntel(intel, ticker) {
    var safeTicker = typeof ticker === "string" ? ticker.trim().toUpperCase() : "";
    var briefBase = "./brief.html" + (safeTicker ? "?ticker=" + encodeURIComponent(safeTicker) : "");
    var hasPanel = Boolean(els.klineIntelPanel);
    if (!intel || typeof intel !== "object") {
      if (hasPanel) {
        clearNode(els.klineIntelPanel);
        els.klineIntelPanel.hidden = true;
      }
      if (els.klineLayout) {
        els.klineLayout.classList.remove("has-intel");
      }
      if (els.lookbackSection) {
        els.lookbackSection.hidden = true;
      }
      return;
    }

    var isEn = i18nLang() === "en";

    if (hasPanel) {
      clearNode(els.klineIntelPanel);
      els.klineIntelPanel.hidden = false;
      if (els.klineLayout) {
        els.klineLayout.classList.remove("has-intel");
      }

      // Next expected earnings & conference call card
      var next = intel.next_earnings;
      if (next && typeof next === "object") {
        var nextCard = document.createElement("div");
        nextCard.className = "intel-card intel-card--next";

        var nextHead = document.createElement("div");
        nextHead.className = "intel-card-head";

        var nextTitle = document.createElement("h4");
        nextTitle.className = "intel-card-title";
        nextTitle.textContent = i18nT("nextEarningsTitle");

        var estPill = document.createElement("span");
        estPill.className = "intel-status-pill" + (next.date_status === "confirmed" ? " is-confirmed" : "");
        estPill.textContent = next.date_status === "confirmed" ? i18nT("dateConfirmed") : i18nT("dateEstimated");

        nextHead.appendChild(nextTitle);
        nextHead.appendChild(estPill);
        nextCard.appendChild(nextHead);

        var dateRow = document.createElement("div");
        dateRow.className = "intel-date-row";

        var dateVal = document.createElement("span");
        dateVal.className = "intel-date-val tabular-num";
        dateVal.textContent = typeof next.date === "string" ? next.date : "TBD";

        var qtrBadge = document.createElement("span");
        qtrBadge.className = "intel-quarter-badge tabular-num";
        qtrBadge.textContent = typeof next.quarter === "string" ? next.quarter : "";

        dateRow.appendChild(dateVal);
        if (qtrBadge.textContent) {
          dateRow.appendChild(qtrBadge);
        }
        nextCard.appendChild(dateRow);

        var sessionText = i18nPick(next, "session");
        var noteText = i18nPick(next, "call_note");
        var metaLine = document.createElement("div");
        metaLine.className = "intel-meta-line";
        metaLine.textContent = [sessionText, noteText].filter(Boolean).join(" · ");
        nextCard.appendChild(metaLine);

        var watchArr = isEn && Array.isArray(next.watchpoints_en)
          ? next.watchpoints_en
          : next.watchpoints;
        if (Array.isArray(watchArr) && watchArr.length > 0) {
          var wpLabel = document.createElement("div");
          wpLabel.className = "intel-sub-label";
          wpLabel.textContent = i18nT("watchpointsLabel");
          nextCard.appendChild(wpLabel);

          var wpList = document.createElement("ul");
          wpList.className = "intel-list";
          watchArr.forEach(function (item) {
            var li = document.createElement("li");
            li.textContent = String(item);
            wpList.appendChild(li);
          });
          nextCard.appendChild(wpList);
        }

        var nextLink = document.createElement("a");
        nextLink.className = "intel-deep-link";
        nextLink.href = briefBase + "#next-earnings";
        nextLink.target = "_blank";
        nextLink.rel = "noopener noreferrer";
        nextLink.textContent = i18nT("openNextBrief");
        nextCard.appendChild(nextLink);

        els.klineIntelPanel.appendChild(nextCard);
      }

      // Last earnings call highlights card
      var lastCall = intel.last_call;
      if (lastCall && typeof lastCall === "object") {
        var callCard = document.createElement("div");
        callCard.className = "intel-card intel-card--call";

        var callHead = document.createElement("div");
        callHead.className = "intel-card-head";

        var callTitle = document.createElement("h4");
        callTitle.className = "intel-card-title";
        callTitle.textContent = i18nT("lastCallTitle");

        var callDate = document.createElement("span");
        callDate.className = "intel-date-chip tabular-num";
        callDate.textContent = typeof lastCall.date === "string" ? lastCall.date : "";

        callHead.appendChild(callTitle);
        if (callDate.textContent) {
          callHead.appendChild(callDate);
        }
        callCard.appendChild(callHead);

        var callSub = document.createElement("div");
        callSub.className = "intel-call-subtitle";
        callSub.textContent = i18nPick(lastCall, "title");
        callCard.appendChild(callSub);

        var hiArr = isEn && Array.isArray(lastCall.highlights_en)
          ? lastCall.highlights_en
          : lastCall.highlights;
        if (Array.isArray(hiArr) && hiArr.length > 0) {
          var hiList = document.createElement("ul");
          hiList.className = "intel-list";
          hiArr.forEach(function (h) {
            var li = document.createElement("li");
            li.textContent = String(h);
            hiList.appendChild(li);
          });
          callCard.appendChild(hiList);
        }

        var callLink = document.createElement("a");
        callLink.className = "intel-deep-link";
        callLink.href = briefBase + "#last-call";
        callLink.target = "_blank";
        callLink.rel = "noopener noreferrer";
        callLink.textContent = i18nT("openCallBrief");
        callCard.appendChild(callLink);

        els.klineIntelPanel.appendChild(callCard);
      }
    }

    // 12-month lookback announcements, risks & materialization table
    if (!els.lookbackSection || !els.lookbackList) {
      return;
    }
    var lb = intel.lookback_12m;
    var lbItems = lb && Array.isArray(lb.items) ? lb.items : [];
    if (lbItems.length === 0) {
      els.lookbackSection.hidden = true;
      return;
    }

    els.lookbackSection.hidden = false;
    clearNode(els.lookbackList);

    if (els.lookbackPeriod) {
      els.lookbackPeriod.textContent = i18nPick(lb, "period");
    }
    if (els.lookbackBriefLink) {
      els.lookbackBriefLink.href = briefBase + "#lookback";
      els.lookbackBriefLink.textContent = i18nT("openLookbackBrief");
    }

    var tableWrap = document.createElement("div");
    tableWrap.className = "lookback-table-wrap";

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
      th.textContent = i18nT(col.key);
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    lbItems.forEach(function (ev) {
      if (!ev || typeof ev !== "object") {
        return;
      }
      var tr = document.createElement("tr");

      var tdDate = document.createElement("td");
      tdDate.className = "lb-date tabular-num";
      tdDate.textContent = typeof ev.date === "string" ? ev.date : "—";

      var tdCat = document.createElement("td");
      var catTag = document.createElement("span");
      catTag.className = "lookback-cat-tag";
      catTag.textContent = i18nPick(ev, "category") || "—";
      tdCat.appendChild(catTag);

      var tdEvent = document.createElement("td");
      tdEvent.className = "lb-event";
      tdEvent.textContent = i18nPick(ev, "event") || "—";

      var tdStatus = document.createElement("td");
      var statusBadge = document.createElement("span");
      var stKey = typeof ev.status === "string" ? ev.status : "pending";
      statusBadge.className = "lookback-badge lookback-badge--" + stKey;
      statusBadge.textContent = i18nPick(ev, "status_label") || stKey;
      tdStatus.appendChild(statusBadge);

      var tdOutcome = document.createElement("td");
      tdOutcome.className = "lb-outcome";
      tdOutcome.textContent = i18nPick(ev, "outcome") || "—";

      tr.appendChild(tdDate);
      tr.appendChild(tdCat);
      tr.appendChild(tdEvent);
      tr.appendChild(tdStatus);
      tr.appendChild(tdOutcome);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    tableWrap.appendChild(table);
    els.lookbackList.appendChild(tableWrap);

    if (els.lookbackFootnote) {
      var sf = lb && typeof lb.source_file === "string" ? lb.source_file : "raw_docs";
      els.lookbackFootnote.textContent = isEn
        ? "Source archive: " + sf + " (expected earnings dates are subject to official IR confirmation)."
        : "底稿来源：" + sf + "（下一次预计财报日期以公司 IR 官方最终公告为准）。";
    }
  }

  function renderActiveStock() {
    var stock = state.stocks[state.activeIndex];
    if (!stock) {
      return;
    }

    els.tickerBadge.textContent = typeof stock.ticker === "string" ? stock.ticker : "—";
    els.chainLayer.textContent = i18nPick(stock, "chain_layer") || "—";
    els.updatedAt.textContent = typeof stock.updated_at === "string" ? stock.updated_at : "—";
    els.tickerName.textContent = i18nPick(stock, "name") || "—";
    els.oneLineSummary.textContent = i18nPick(stock, "one_line_summary") || "—";

    renderMetrics(stock.metrics);
    renderEarningsIntel(stock.earnings_intel, stock.ticker);
    renderTopHoldings(stock.top_holdings);
    renderPerspectives(stock.perspectives);
    renderFalsificationRules(stock);
    if (window.ResearchChart && typeof window.ResearchChart.render === "function") { window.ResearchChart.render(stock); }
  }

  function openDrawer() {
    els.drawerBackdrop.hidden = false;
    els.drawer.classList.add("is-open");
    els.drawer.setAttribute("aria-hidden", "false");
    els.drawerToggleBtn.setAttribute("aria-expanded", "true");
    els.drawerCloseBtn.focus();
  }

  function closeDrawer() {
    els.drawer.classList.remove("is-open");
    els.drawer.setAttribute("aria-hidden", "true");
    els.drawerBackdrop.hidden = true;
    els.drawerToggleBtn.setAttribute("aria-expanded", "false");
    els.drawerToggleBtn.focus();
  }

  function bindDrawerEvents() {
    els.drawerToggleBtn.addEventListener("click", function () {
      if (els.drawer.classList.contains("is-open")) {
        closeDrawer();
      } else {
        openDrawer();
      }
    });

    els.drawerCloseBtn.addEventListener("click", closeDrawer);
    els.drawerBackdrop.addEventListener("click", closeDrawer);

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && els.drawer.classList.contains("is-open")) {
        closeDrawer();
      }
    });
  }

  function bindLanguageSwitch() {
    if (!window.ResearchI18n) {
      return;
    }
    window.ResearchI18n.applyStaticDom();

    if (els.langZhBtn) {
      els.langZhBtn.addEventListener("click", function () {
        window.ResearchI18n.setLang("zh");
      });
    }
    if (els.langEnBtn) {
      els.langEnBtn.addEventListener("click", function () {
        window.ResearchI18n.setLang("en");
      });
    }

    window.ResearchI18n.onChange(function () {
      if (state.stocks.length > 0) {
        renderActiveStock();
      }
      if (state.auditPayload) {
        renderAuditLog(state.auditPayload);
      }
    });
  }

  function loadData() {
    fetch(DATA_URL, { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("HTTP " + response.status);
        }
        return response.json();
      })
      .then(function (data) {
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error("stocks.json must be a non-empty array");
        }
        hideBanner();
        state.stocks = data;
        state.activeIndex = 0;
        renderTabs();
        renderActiveStock();
      })
      .catch(function (err) {
        els.tickerName.textContent = i18nT("loadErrorTitle");
        els.oneLineSummary.textContent = i18nT("loadErrorSummary");
        showBanner(
          "Failed to load ./data/stocks.json (" +
            (err && err.message ? err.message : "unknown error") +
            "). Run: python -m http.server 8000 --directory web, then open http://localhost:8000."
        );
      });
  }

  function createAuditDiffRow(labelText, valueText, modifierClass) {
    var row = document.createElement("div");
    row.className = "audit-diff-row";

    var labelEl = document.createElement("div");
    labelEl.className = "audit-diff-label " + modifierClass;
    labelEl.textContent = labelText;

    var textEl = document.createElement("div");
    textEl.className = "audit-diff-text";
    textEl.textContent = typeof valueText === "string" && valueText.trim()
      ? valueText.trim()
      : "—";

    row.appendChild(labelEl);
    row.appendChild(textEl);
    return row;
  }

  function renderAuditLog(payload) {
    if (!els.auditLogContainer) {
      return;
    }

    clearNode(els.auditLogContainer);
    els.auditLogContainer.classList.add("has-audit-cards");

    var entries = Array.isArray(payload)
      ? payload
      : (payload && Array.isArray(payload.entries) ? payload.entries : []);
    var noteText = payload && !Array.isArray(payload) ? i18nPick(payload, "note") : "";

    if (typeof noteText === "string" && noteText.trim()) {
      var noteEl = document.createElement("p");
      noteEl.className = "audit-status-note";
      noteEl.textContent = noteText.trim();
      els.auditLogContainer.appendChild(noteEl);
    }

    if (entries.length === 0) {
      var emptyEl = document.createElement("p");
      emptyEl.className = "audit-placeholder-text";
      emptyEl.textContent = i18nT("auditEmpty");
      els.auditLogContainer.appendChild(emptyEl);
      return;
    }

    var listEl = document.createElement("div");
    listEl.className = "audit-list";

    entries.forEach(function (entry) {
      if (!entry || typeof entry !== "object") {
        return;
      }

      var card = document.createElement("article");
      card.className = "audit-card" + (entry.is_template ? " audit-card--template" : "");

      var head = document.createElement("div");
      head.className = "audit-card-head";

      var tag = document.createElement("span");
      tag.className = "audit-error-tag" + (entry.is_template ? " is-template" : "");
      var errType = i18nPick(entry, "error_type");
      tag.textContent = typeof errType === "string" && errType.trim()
        ? errType.trim()
        : i18nT("auditDefaultTag");
      head.appendChild(tag);

      var metaParts = [];
      var tkr = i18nPick(entry, "ticker");
      var dt = i18nPick(entry, "date");
      if (typeof tkr === "string" && tkr.trim()) metaParts.push(tkr.trim());
      if (typeof dt === "string" && dt.trim()) metaParts.push(dt.trim());
      if (metaParts.length > 0) {
        var meta = document.createElement("span");
        meta.className = "audit-card-meta tabular-num";
        meta.textContent = metaParts.join(" · ");
        head.appendChild(meta);
      }

      var diffList = document.createElement("div");
      diffList.className = "audit-diff-list";
      diffList.appendChild(createAuditDiffRow(i18nT("auditMisread"), i18nPick(entry, "ai_misread"), "audit-diff-label--misread"));
      diffList.appendChild(createAuditDiffRow(i18nT("auditTruth"), i18nPick(entry, "source_truth"), "audit-diff-label--truth"));
      diffList.appendChild(createAuditDiffRow(i18nT("auditRule"), i18nPick(entry, "guardrail_rule"), "audit-diff-label--rule"));

      card.appendChild(head);
      card.appendChild(diffList);
      listEl.appendChild(card);
    });

    els.auditLogContainer.appendChild(listEl);
  }

  function loadAuditLog() {
    if (!els.auditLogContainer) {
      return;
    }

    fetch(AUDIT_LOG_URL, { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("HTTP " + response.status);
        }
        return response.json();
      })
      .then(function (data) {
        state.auditPayload = data;
        renderAuditLog(data);
      })
      .catch(function () {
        clearNode(els.auditLogContainer);
        var fallback = document.createElement("p");
        fallback.className = "audit-placeholder-text";
        fallback.textContent = i18nT("auditFallback");
        els.auditLogContainer.appendChild(fallback);
      });
  }

  function loadPersonas() {
    fetch(PERSONAS_URL, { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("HTTP " + response.status);
        }
        return response.json();
      })
      .then(function (data) {
        if (data && data.personas && typeof data.personas === "object") {
          state.personas = data.personas;
          var activeStock = state.stocks[state.activeIndex];
          if (activeStock) {
            renderPerspectives(activeStock.perspectives);
          }
        }
      })
      .catch(function () {
        // keep perspective cards usable without personas.json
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

      if (els.drawer && els.drawer.classList.contains("is-open")) {
        lastY = currentY;
        return;
      }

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

  bindLanguageSwitch();
  bindDrawerEvents();
  bindSmartHeader();
  loadData();
  loadPersonas();
  loadAuditLog();
})();
