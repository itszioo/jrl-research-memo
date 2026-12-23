(function () {
  "use strict";

  var STORAGE_KEY = "jrl_research_lang";
  var listeners = [];
  var currentLang = "zh";

  try {
    var saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "zh") {
      currentLang = saved;
    }
  } catch (e) {
    currentLang = "zh";
  }

  var UI_STRINGS = {
    zh: {
      pageTitle: "投资研究观察备忘录",
      siteTitle: "投资研究观察备忘录",
      siteSubtitle: "Equity & Index Research Note",
      drawerToggle: "关于与纠偏日志",
      updatedLabel: "数据截止日期：",
      metricsHeading: "核心财务与估值指标",
      metricsHint: "点击「查看摘录」展开或收起底稿原文",
      emptyValue: "暂无数据 / 待核实",
      viewQuote: "查看摘录",
      hideQuote: "收起摘录",
      noQuote: "暂无底稿原文摘录",
      noSourceFile: "未标注底稿文件",
      noPeriod: "周期未标注",
      noMetrics: "暂无核心指标数据。",
      noRules: "暂无证伪红线记录。",
      noReason: "暂无事实依据。",
      chartHeading: "情景推演与日 K 线",
      modeKline: "日K线与成交量",
      modeScenario: "走势与情景推演",
      range20: "20日",
      range40: "40日",
      range60: "60日",
      legendUp: "涨 (收 ≥ 开)",
      legendDown: "跌 (收 < 开)",
      legendVol: "成交量（下栏柱状）",
      legendActual: "历史实际（实线）",
      legendScenario: "情景假设推演（虚线）",
      legendWarning: "警戒 / 证伪参考线（红色细点线）",
      controlsTitle: "情景假设参数",
      resetBtn: "重置默认",
      growthLabel: "未来单期增速假设",
      growthLabelMonthly: "未来月度变化假设（每期=1个月）",
      growthLabelQuarterly: "未来季度营收增速假设（每期=1个季度）",
      marginLabel: "盈利 / 安全边际修正系数",
      marginLabelIndex: "估值 / 风险溢价修正系数",
      marginLabelEquity: "盈利 / 安全边际修正系数",
      holdingsHeading: "前 20 大成分股与权重",
      colRank: "排名",
      colTicker: "代码",
      colName: "公司名称",
      colWeight: "权重",
      perspectivesHeading: "多视角交叉核查",
      perspectivesHint: "5 位投资大师独立框架 · 点击「查看框架」展开 GitHub 蒸馏提示词",
      viewFramework: "查看框架",
      hideFramework: "收起框架",
      noPrompt: "暂无系统提示词。",
      falsificationHeading: "反方证伪红线",
      falsificationHint: "以下任一客观信号出现即推翻既有逻辑",
      footerLeft: "纯静态研究备忘录 · 全部指标源自公开归档底稿",
      footerLeftPrefix: "纯静态研究备忘录 · 数据源自归档 ",
      footerRight: "仅供事实整理与逻辑证伪参考，不构成投资建议",
      drawerEyebrow: "METHODOLOGY & AUDIT",
      drawerTitle: "关于与纠偏日志",
      drawerClose: "关闭",
      aboutHeading: "关于本项目",
      aboutText: "本页面为零后端、零登录、零外部依赖的纯静态研究观察备忘录。全部核心指标均源自公开财报与官方机构披露归档底稿，并完整保留报告周期、来源文件与原文摘录供逐项抽查。",
      principle1Lead: "底稿优先：",
      principle1Body: "每一项非空数值均可溯源至公开披露归档底稿中的原文摘录。",
      principle2Lead: "严格防幻觉：",
      principle2Body: "底稿缺失的口径一律记为 null 并显示“暂无数据 / 待核实”，不估算、不补全。",
      principle3Lead: "可证伪导向：",
      principle3Body: "每个标的均列出明确的反方证伪红线，确保研究结论可被客观信号推翻。",
      auditHeading: "纠偏与审计日志",
      auditTag: "DATA AUDIT",
      auditLoading: "正在加载数据纠偏与审计记录…",
      auditEmpty: "暂无纠偏记录，待补充真实记录。",
      auditMisread: "AI 原本误读",
      auditTruth: "底稿真实情况",
      auditRule: "新增拦截规则",
      auditDefaultTag: "未分类纠偏",
      auditFallback: "暂未能读取审计记录，请稍后刷新重试。",
      statusPass: "通过",
      statusWatch: "存疑",
      statusInsufficient: "证据不足",
      loadErrorTitle: "未能加载研究底稿",
      loadErrorSummary: "当前未能读取研究底稿数据，请稍后刷新页面重试。",
      ohlcDate: "日期",
      ohlcOpen: "开",
      ohlcHigh: "高",
      ohlcLow: "低",
      ohlcClose: "收",
      ohlcChg: "涨跌",
      ohlcVol: "成交量",
      volCaption: "成交量",
      projectionZone: "情景推演区",
      latestActual: "最近实际值",
      periodProjectedPrefix: "第 ",
      periodProjectedSuffix: " 期推演",
      actualTag: "历史实际",
      scenarioTag: "情景推演",
      vsLatest: "较最近实际：",
      nextEarningsTitle: "下一次预计财报与电话会",
      dateEstimated: "预计",
      dateConfirmed: "已官宣",
      watchpointsLabel: "本次核心看点",
      lastCallTitle: "上一次财报 / 电话会看点",
      lookbackHeading: "近 12 个月公告、雷点与兑现追踪",
      lookbackColDate: "时间",
      lookbackColType: "类别",
      lookbackColEvent: "公告 / 雷点摘要",
      lookbackColStatus: "是否兑现",
      lookbackColOutcome: "实际影响与进展",
      openNextBrief: "查看前瞻与超/不及预期看点 ↗",
      openCallBrief: "查看完整财报与电话会深度解读 ↗",
      openLookbackBrief: "独立页查看完整解读 ↗",
      briefPageTitle: "深度财报与电话会解读",
      briefPageSubtitle: "Earnings Call & Catalyst Deep Dive",
      briefBackHome: "← 返回主看板",
      briefAnchorCall: "上次财报深度解读",
      briefAnchorNext: "下次财报前瞻",
      briefAnchorLookback: "近12个月公告与雷点",
      briefAnchorRisks: "证伪红线",
      briefCallHeading: "上一次财报 / 电话会深度解读",
      briefNextHeading: "下一次预计财报与电话会前瞻",
      briefBullTitle: "超预期 / 积极验证信号",
      briefBearTitle: "不及预期 / 预警风险信号"
    },
    en: {
      pageTitle: "Investment Research Note",
      siteTitle: "Investment Research Note",
      siteSubtitle: "Equity & Index Research Note",
      drawerToggle: "About & Audit Log",
      updatedLabel: "Data Cutoff: ",
      metricsHeading: "Core Financial & Valuation Metrics",
      metricsHint: "Click \"View Quote\" to expand or collapse source excerpts",
      emptyValue: "N/A / Pending Verification",
      viewQuote: "View Quote",
      hideQuote: "Hide Quote",
      noQuote: "No verbatim source excerpt available.",
      noSourceFile: "Source file unlisted",
      noPeriod: "Period unlisted",
      noMetrics: "No core metrics available.",
      noRules: "No falsification rules recorded.",
      noReason: "No factual basis recorded.",
      chartHeading: "Scenario Projection & Daily K-Line",
      modeKline: "Daily K-Line & Volume",
      modeScenario: "Trend & Scenario",
      range20: "20D",
      range40: "40D",
      range60: "60D",
      legendUp: "Up (Close ≥ Open)",
      legendDown: "Down (Close < Open)",
      legendVol: "Volume (Lower Bars)",
      legendActual: "Actual History (Solid)",
      legendScenario: "Scenario Projection (Dashed)",
      legendWarning: "Warning / Falsification Line (Dotted Red)",
      controlsTitle: "Scenario Assumptions",
      resetBtn: "Reset Defaults",
      growthLabel: "Per-Period Growth Assumption",
      growthLabelMonthly: "Monthly Level Change Assumption (per month)",
      growthLabelQuarterly: "Quarterly Revenue Growth Assumption (per quarter)",
      marginLabel: "Earnings / Margin Adjustment Factor",
      marginLabelIndex: "Valuation / Risk-Premium Factor",
      marginLabelEquity: "Earnings / Margin Safety Factor",
      holdingsHeading: "Top 20 Constituents & Weights",
      colRank: "Rank",
      colTicker: "Ticker",
      colName: "Company",
      colWeight: "Weight",
      perspectivesHeading: "Multi-Perspective Review",
      perspectivesHint: "5 investor frameworks · Click \"Framework\" to inspect distilled prompts",
      viewFramework: "Framework",
      hideFramework: "Hide",
      noPrompt: "No system prompt available.",
      falsificationHeading: "Falsification Red Lines",
      falsificationHint: "Any objective signal below invalidates the existing thesis",
      footerLeft: "Static research memo · All figures sourced from archived public filings",
      footerLeftPrefix: "Static research memo · Archived dataset: ",
      footerRight: "For factual verification and falsification tracking only; not investment advice.",
      drawerEyebrow: "METHODOLOGY & AUDIT",
      drawerTitle: "About & Audit Log",
      drawerClose: "Close",
      aboutHeading: "About This Project",
      aboutText: "This is a zero-backend, zero-login, zero-dependency static research memo. All core figures are sourced from archived public filings and institutional disclosures, retaining exact reporting periods, source filenames, and verbatim excerpts for manual spot checks.",
      principle1Lead: "Source-First: ",
      principle1Body: "Every non-null figure traces back verbatim to archived public disclosures.",
      principle2Lead: "Anti-Hallucination: ",
      principle2Body: "Missing metrics are recorded strictly as null and displayed as \"N/A / Pending Verification\" without estimation.",
      principle3Lead: "Falsifiable: ",
      principle3Body: "Each ticker defines explicit falsification red lines so theses can be refuted by objective signals.",
      auditHeading: "Correction & Audit Log",
      auditTag: "DATA AUDIT",
      auditLoading: "Loading data audit records…",
      auditEmpty: "No audit records yet. Pending real entries.",
      auditMisread: "Original AI Misread",
      auditTruth: "Source Document Truth",
      auditRule: "Added Guardrail Rule",
      auditDefaultTag: "Uncategorized Correction",
      auditFallback: "Unable to load audit records right now. Please refresh and try again.",
      statusPass: "Pass",
      statusWatch: "Watch",
      statusInsufficient: "Insufficient",
      loadErrorTitle: "Failed to Load Research Data",
      loadErrorSummary: "Unable to load research archive data right now. Please refresh and try again.",
      ohlcDate: "Date",
      ohlcOpen: "O",
      ohlcHigh: "H",
      ohlcLow: "L",
      ohlcClose: "C",
      ohlcChg: "Chg",
      ohlcVol: "Vol",
      volCaption: "Volume",
      projectionZone: "PROJECTION",
      latestActual: "Latest Actual",
      periodProjectedPrefix: "Period +",
      periodProjectedSuffix: " Est.",
      actualTag: "Actual",
      scenarioTag: "Projected",
      vsLatest: "vs. Latest Actual: ",
      nextEarningsTitle: "Next Expected Earnings & Call",
      dateEstimated: "Estimated",
      dateConfirmed: "Confirmed",
      watchpointsLabel: "Key Watchpoints",
      lastCallTitle: "Last Earnings Call Highlights",
      lookbackHeading: "12-Month Announcements, Risks & Realization",
      lookbackColDate: "Date",
      lookbackColType: "Category",
      lookbackColEvent: "Event / Risk Factor",
      lookbackColStatus: "Status",
      lookbackColOutcome: "Outcome & Impact",
      openNextBrief: "Open Earnings Preview ↗",
      openCallBrief: "Read Full Call Deep Dive ↗",
      openLookbackBrief: "Open Full Brief ↗",
      briefPageTitle: "Earnings Call Deep Dive",
      briefPageSubtitle: "Earnings Call & Catalyst Deep Dive",
      briefBackHome: "← Back to Dashboard",
      briefAnchorCall: "Last Call Deep Dive",
      briefAnchorNext: "Next Earnings Preview",
      briefAnchorLookback: "12M Events & Risks",
      briefAnchorRisks: "Falsification Red Lines",
      briefCallHeading: "Last Earnings Call Deep Dive",
      briefNextHeading: "Next Expected Earnings Preview",
      briefBullTitle: "Upside / Beat Signals",
      briefBearTitle: "Downside / Risk Signals"
    }
  };

  function getLang() {
    return currentLang;
  }

  function t(key) {
    var dict = UI_STRINGS[currentLang] || UI_STRINGS.zh;
    if (Object.prototype.hasOwnProperty.call(dict, key)) {
      return dict[key];
    }
    return UI_STRINGS.zh[key] || key;
  }

  function pick(obj, key) {
    if (!obj || typeof obj !== "object") {
      return "";
    }
    if (currentLang === "en") {
      var enVal = obj[key + "_en"];
      if (enVal !== undefined && enVal !== null && enVal !== "") {
        return enVal;
      }
    }
    return obj[key] !== undefined && obj[key] !== null ? obj[key] : "";
  }

  function applyStaticDom() {
    document.documentElement.lang = currentLang === "en" ? "en" : "zh-CN";
    document.title = t("pageTitle");

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      var key = el.getAttribute("data-i18n");
      if (key) {
        el.textContent = t(key);
      }
    }

    var zhBtn = document.getElementById("lang-zh-btn");
    var enBtn = document.getElementById("lang-en-btn");
    if (zhBtn) {
      zhBtn.setAttribute("aria-pressed", currentLang === "zh" ? "true" : "false");
    }
    if (enBtn) {
      enBtn.setAttribute("aria-pressed", currentLang === "en" ? "true" : "false");
    }
  }

  function setLang(lang) {
    var next = lang === "en" ? "en" : "zh";
    if (next === currentLang) {
      applyStaticDom();
      return;
    }
    currentLang = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, currentLang);
    } catch (e) {
      // ignore storage failure
    }
    applyStaticDom();
    listeners.forEach(function (fn) {
      try {
        fn(currentLang);
      } catch (err) {
        // ignore listener failure
      }
    });
  }

  function onChange(fn) {
    if (typeof fn === "function") {
      listeners.push(fn);
    }
  }

  window.ResearchI18n = {
    getLang: getLang,
    setLang: setLang,
    t: t,
    pick: pick,
    applyStaticDom: applyStaticDom,
    onChange: onChange
  };
})();
