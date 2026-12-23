import argparse
from datetime import datetime
import json
import math
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_FILE = ROOT / "web" / "data" / "stocks.json"
DEFAULT_RAW_DOCS = ROOT / "raw_docs"

REQUIRED_PERSPECTIVES = ("buffett", "duan_yongping", "munger", "michael_burry", "ray_dalio")
ALLOWED_STATUSES = {"pass", "watch", "insufficient"}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
USD_SCALE_RE = re.compile(r"\bUSD\s+(Million|Billion|Trillion)\b", re.IGNORECASE)
PE_TEXT_RE = re.compile(r"(市盈率|\bp/e\b|\bpe\b)", re.IGNORECASE)
PRICE_TEXT_RE = re.compile(r"(股价|\bstock\s+price\b)", re.IGNORECASE)
CAPEX_KEYWORDS = ("资本开支", "capex", "capital expenditure")
OCF_KEYWORDS = ("经营现金流", "operating cash flow", "ocf")
FCF_KEYWORDS = ("自由现金流", "free cash flow", "fcf")


def matches_keywords(metric: dict, keywords: tuple[str, ...]) -> bool:
    combined = f"{metric.get('label', '')} {metric.get('label_en', '')}".lower()
    return any(kw in combined for kw in keywords)


def gather_ticker_prose(item: dict) -> str:
    parts: list[str] = []
    if is_non_empty_str(item.get("one_line_summary")):
        parts.append(item["one_line_summary"])
    perspectives = item.get("perspectives")
    if isinstance(perspectives, dict):
        for pv in perspectives.values():
            if isinstance(pv, dict) and is_non_empty_str(pv.get("reason")):
                parts.append(pv["reason"])
    rules = item.get("falsification_rules")
    if isinstance(rules, list):
        for r in rules:
            if is_non_empty_str(r):
                parts.append(r)
    return " ".join(parts)


def configure_stdout() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass


def is_finite_number(val) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def is_non_empty_str(val) -> bool:
    return isinstance(val, str) and bool(val.strip())


def is_valid_date(val) -> bool:
    if not is_non_empty_str(val):
        return False
    text = val.strip()
    if not DATE_RE.match(text):
        return False
    try:
        datetime.strptime(text, "%Y-%m-%d")
        return True
    except ValueError:
        return False


def is_cashflow_metric(metric: dict) -> bool:
    return matches_keywords(metric, OCF_KEYWORDS + FCF_KEYWORDS)


def validate_dataset(data_path: Path, raw_docs_dir: Path) -> tuple[dict, int]:
    passes: list[str] = []
    warnings: list[str] = []
    failures: list[str] = []
    raw_cache: dict[str, str] = {}

    if not data_path.is_file():
        failures.append(f"[文件缺失] 未找到待校验数据文件: {data_path}")
        report = {
            "data_path": str(data_path),
            "tickers": [],
            "total_metrics": 0,
            "non_null_metrics": 0,
            "null_metrics": 0,
            "traceable_metrics": 0,
            "coverage_pct": 0.0,
            "passes": passes,
            "warnings": warnings,
            "failures": failures,
        }
        return report, 1

    try:
        data = json.loads(data_path.read_text(encoding="utf-8"))
    except Exception as exc:
        failures.append(f"[JSON解析失败] {data_path}: {exc}")
        report = {
            "data_path": str(data_path),
            "tickers": [],
            "total_metrics": 0,
            "non_null_metrics": 0,
            "null_metrics": 0,
            "traceable_metrics": 0,
            "coverage_pct": 0.0,
            "passes": passes,
            "warnings": warnings,
            "failures": failures,
        }
        return report, 1

    if not isinstance(data, list) or len(data) == 0:
        failures.append("[结构错误] stocks.json 顶层必须是非空数组。")
        data = []

    tickers: list[str] = []
    total_metrics = 0
    non_null_metrics = 0
    null_metrics = 0
    traceable_metrics = 0

    for idx, item in enumerate(data):
        if not isinstance(item, dict):
            failures.append(f"[结构错误] item[{idx}] 不是对象。")
            continue

        ticker = item.get("ticker")
        label_id = ticker if is_non_empty_str(ticker) else f"item[{idx}]"
        tickers.append(label_id)

        # Rule 5: Date format check (updated_at)
        updated_at = item.get("updated_at")
        if is_valid_date(updated_at):
            passes.append(f"[{label_id}] 规则5 日期格式合法: updated_at={updated_at}")
        else:
            failures.append(
                f"[{label_id}] 规则5 日期格式非法或为空: updated_at={updated_at!r}（要求 YYYY-MM-DD 有效日期）"
            )

        # Rule 1: Traceability completeness check
        metrics = item.get("metrics")
        stock_trace_ok = True
        stock_null_count = 0
        cashflow_null_labels: list[str] = []

        if not isinstance(metrics, list) or len(metrics) == 0:
            failures.append(f"[{label_id}] 规则1 metrics 缺失或为空数组。")
            stock_trace_ok = False
            metrics = []
        else:
            for m_idx, metric in enumerate(metrics):
                total_metrics += 1
                if not isinstance(metric, dict):
                    failures.append(f"[{label_id}] 规则1 metrics[{m_idx}] 不是对象。")
                    stock_trace_ok = False
                    continue

                m_label = str(metric.get("label", f"metrics[{m_idx}]"))
                val = metric.get("value")

                if val is None:
                    null_metrics += 1
                    stock_null_count += 1
                    if is_cashflow_metric(metric):
                        cashflow_null_labels.append(m_label)
                    continue

                non_null_metrics += 1
                metric_ok = True

                if not is_finite_number(val):
                    failures.append(
                        f"[{label_id}] 规则1 指标「{m_label}」value 非法（必须为有限数字或 null）: {val!r}"
                    )
                    metric_ok = False

                missing_fields = [
                    field for field in ("source_file", "source_quote", "period", "unit")
                    if not is_non_empty_str(metric.get(field))
                ]
                if missing_fields:
                    failures.append(
                        f"[{label_id}] 规则1 指标「{m_label}」非空值缺少溯源字段: {', '.join(missing_fields)}"
                    )
                    metric_ok = False
                elif raw_docs_dir.is_dir():
                    sf = metric["source_file"].strip()
                    sq = metric["source_quote"].strip()
                    src_path = raw_docs_dir / sf
                    if not src_path.is_file():
                        failures.append(
                            f"[{label_id}] 规则1 指标「{m_label}」引用的底稿文件不存在: raw_docs/{sf}"
                        )
                        metric_ok = False
                    else:
                        if sf not in raw_cache:
                            raw_cache[sf] = src_path.read_text(encoding="utf-8")
                        if sq not in raw_cache[sf]:
                            failures.append(
                                f"[{label_id}] 规则1 指标「{m_label}」的 source_quote 未在 raw_docs/{sf} 中逐字匹配。"
                            )
                            metric_ok = False

                if metric_ok:
                    traceable_metrics += 1
                else:
                    stock_trace_ok = False

        if stock_trace_ok and isinstance(item.get("metrics"), list) and len(item.get("metrics")) > 0:
            passes.append(f"[{label_id}] 规则1 所有非空核心指标溯源字段完整（含底稿原文匹配）")

        # Rule 2: Magnitude anomaly warning (>10x jump between adjacent series points)
        series = item.get("series")
        series_jump_found = False
        if isinstance(series, list) and len(series) >= 2:
            for s_idx in range(1, len(series)):
                prev_pt = series[s_idx - 1]
                curr_pt = series[s_idx]
                if not (isinstance(prev_pt, dict) and isinstance(curr_pt, dict)):
                    continue
                prev_val = prev_pt.get("actual_value")
                curr_val = curr_pt.get("actual_value")
                if not (is_finite_number(prev_val) and is_finite_number(curr_val)):
                    continue
                prev_p = prev_pt.get("period", f"idx{s_idx - 1}")
                curr_p = curr_pt.get("period", f"idx{s_idx}")

                abs_prev = abs(prev_val)
                abs_curr = abs(curr_val)
                if (abs_prev == 0 and abs_curr > 0) or (abs_curr == 0 and abs_prev > 0):
                    series_jump_found = True
                    warnings.append(
                        f"[{label_id}] 规则2 量级异常跳变: {prev_p} ({prev_val}) -> {curr_p} ({curr_val})（出现零值突变，请核查口径）"
                    )
                elif abs_prev > 0 and abs_curr > 0:
                    ratio = max(abs_prev, abs_curr) / min(abs_prev, abs_curr)
                    if ratio > 10.0:
                        series_jump_found = True
                        warnings.append(
                            f"[{label_id}] 规则2 量级异常跳变: {prev_p} ({prev_val}) -> {curr_p} ({curr_val})，变动倍数 {ratio:.2f}x（超过 10 倍，疑似百万/十亿单位混用）"
                        )
        if not series_jump_found:
            passes.append(f"[{label_id}] 规则2 series 相邻期数无 >10 倍量级异常跳变")

        # Rule 4: Enum legality check on perspectives
        perspectives = item.get("perspectives")
        enum_ok = True
        pass_perspectives: list[str] = []
        if not isinstance(perspectives, dict):
            failures.append(f"[{label_id}] 规则4 perspectives 缺失或不是对象。")
            enum_ok = False
        else:
            for pk in REQUIRED_PERSPECTIVES:
                pv = perspectives.get(pk)
                if not isinstance(pv, dict):
                    failures.append(f"[{label_id}] 规则4 缺少必要视角: {pk}")
                    enum_ok = False
                    continue
                status = pv.get("status")
                if status not in ALLOWED_STATUSES:
                    failures.append(
                        f"[{label_id}] 规则4 视角 {pk} 的 status={status!r} 非法（仅允许 pass / watch / insufficient）"
                    )
                    enum_ok = False
                elif status == "pass":
                    pass_perspectives.append(pk)

            # Check any extra unexpected perspective entries too
            for pk, pv in perspectives.items():
                if pk in REQUIRED_PERSPECTIVES:
                    continue
                if isinstance(pv, dict):
                    status = pv.get("status")
                    if status not in ALLOWED_STATUSES:
                        failures.append(
                            f"[{label_id}] 规则4 视角 {pk} 的 status={status!r} 非法（仅允许 pass / watch / insufficient）"
                        )
                        enum_ok = False
                    elif status == "pass":
                        pass_perspectives.append(pk)

        if enum_ok:
            passes.append(f"[{label_id}] 规则4 perspectives 枚举值全部合法")

        # Rule 3: Missing value logical consistency
        metric_count = len(metrics) if isinstance(metrics, list) else 0
        null_ratio = (stock_null_count / metric_count) if metric_count > 0 else 0.0
        consistency_issue = False

        if null_ratio >= 0.5 and pass_perspectives:
            consistency_issue = True
            failures.append(
                f"[{label_id}] 规则3 缺失值逻辑冲突: 核心指标缺失率 {null_ratio * 100:.1f}% ({stock_null_count}/{metric_count})，但以下视角违规给出 pass: {', '.join(pass_perspectives)}"
            )
        if cashflow_null_labels and "duan_yongping" in pass_perspectives:
            consistency_issue = True
            failures.append(
                f"[{label_id}] 规则3 缺失值逻辑冲突: 现金流核心指标（{', '.join(cashflow_null_labels)}）为 null，段永平视角违规给出 pass。"
            )
        if cashflow_null_labels and "michael_burry" in pass_perspectives:
            consistency_issue = True
            failures.append(
                f"[{label_id}] 规则3 缺失值逻辑冲突: 现金流核心指标（{', '.join(cashflow_null_labels)}）为 null，迈克尔·伯里视角违规给出 pass。"
            )
        if not consistency_issue and stock_null_count > 0 and null_ratio >= 0.3 and pass_perspectives:
            consistency_issue = True
            warnings.append(
                f"[{label_id}] 规则3 缺失值提示: 指标缺失率 {null_ratio * 100:.1f}% ({stock_null_count}/{metric_count})，请复核给出的 pass 视角: {', '.join(pass_perspectives)}"
            )
        if not consistency_issue:
            passes.append(
                f"[{label_id}] 规则3 缺失值与视角状态逻辑一致（缺失 {stock_null_count}/{metric_count} 项）"
            )

        # Rule 3 extension: non-insufficient Dalio view requires macro rate/inflation card
        dalio_status = (perspectives.get("ray_dalio") or {}).get("status") if isinstance(perspectives, dict) else None
        if dalio_status and dalio_status != "insufficient":
            has_macro_card = any(
                isinstance(m, dict) and is_finite_number(m.get("value")) and any(
                    kw in f"{m.get('label', '')} {m.get('label_en', '')}".lower()
                    for kw in ("国债", "tips", "cpi", "实际利率", "treasury", "yield")
                )
                for m in (metrics if isinstance(metrics, list) else [])
            )
            if not has_macro_card:
                failures.append(
                    f"[{label_id}] 规则3 达利欧视角状态为 {dalio_status}，但 metrics 缺少非空宏观利率/通胀指标卡。"
                )
            else:
                passes.append(f"[{label_id}] 规则3 达利欧宏观利率/通胀锚点完备（状态：{dalio_status}）")

        # Rule 6: Intra-ticker monetary unit scale consistency (Million vs Billion vs Trillion)
        usd_scales: dict[str, list[str]] = {}
        if isinstance(metrics, list):
            for metric in metrics:
                if not isinstance(metric, dict) or metric.get("value") is None:
                    continue
                unit_str = str(metric.get("unit", ""))
                m = USD_SCALE_RE.search(unit_str)
                if m:
                    scale = m.group(1).capitalize()
                    usd_scales.setdefault(scale, []).append(str(metric.get("label", "unknown")))
        if len(usd_scales) > 1:
            detail = "; ".join(f"USD {sc}: {', '.join(lbls)}" for sc, lbls in sorted(usd_scales.items()))
            failures.append(f"[{label_id}] 规则6 同标的货币量级混用: {detail}（请统一量级以免误读）")
        else:
            scale_desc = next(iter(usd_scales.keys()), "无多货币量级指标")
            passes.append(f"[{label_id}] 规则6 同标的货币量级一致（{scale_desc}）")

        # Rule 7: Commentary valuation/price citations must exist as non-null metric cards
        prose = gather_ticker_prose(item)
        prose_no_cape = re.sub(r"\bcape\b", "", prose, flags=re.IGNORECASE)
        mentions_pe = bool(PE_TEXT_RE.search(prose_no_cape))
        mentions_cape = bool(re.search(r"\bcape\b", prose, flags=re.IGNORECASE))
        mentions_price = bool(PRICE_TEXT_RE.search(prose))
        has_pe_card = False
        has_cape_card = False
        has_price_card = False
        if isinstance(metrics, list):
            for metric in metrics:
                if not isinstance(metric, dict) or not is_finite_number(metric.get("value")):
                    continue
                lbl_all = f"{metric.get('label', '')} {metric.get('label_en', '')}".lower()
                if "cape" in lbl_all:
                    has_cape_card = True
                if "市盈率" in lbl_all or "p/e" in lbl_all:
                    has_pe_card = True
                if "股价" in lbl_all or "price" in lbl_all:
                    has_price_card = True
        rule7_ok = True
        if mentions_pe and not has_pe_card:
            failures.append(f"[{label_id}] 规则7 结论/点评引用了 PE 或市盈率，但 metrics 缺少非空市盈率指标卡。")
            rule7_ok = False
        if mentions_cape and not has_cape_card:
            failures.append(f"[{label_id}] 规则7 结论/点评引用了 CAPE，但 metrics 缺少非空 CAPE 指标卡。")
            rule7_ok = False
        if mentions_price and not has_price_card:
            failures.append(f"[{label_id}] 规则7 结论/点评引用了股价，但 metrics 缺少非空股价指标卡。")
            rule7_ok = False
        if rule7_ok:
            passes.append(f"[{label_id}] 规则7 正文估值/CAPE/股价引用均已入表溯源")

        # Rule 8: Cash-flow arithmetic reconciliation (OCF - CapEx = FCF)
        ocf_m = None
        capex_m = None
        fcf_m = None
        if isinstance(metrics, list):
            for metric in metrics:
                if not isinstance(metric, dict) or not is_finite_number(metric.get("value")):
                    continue
                if ocf_m is None and matches_keywords(metric, OCF_KEYWORDS):
                    ocf_m = metric
                elif capex_m is None and matches_keywords(metric, CAPEX_KEYWORDS):
                    capex_m = metric
                elif fcf_m is None and matches_keywords(metric, FCF_KEYWORDS):
                    fcf_m = metric
        if ocf_m and capex_m and fcf_m:
            same_unit = str(ocf_m.get("unit", "")).strip().lower() == str(capex_m.get("unit", "")).strip().lower() == str(fcf_m.get("unit", "")).strip().lower()
            same_period = str(ocf_m.get("period", "")).strip() == str(capex_m.get("period", "")).strip() == str(fcf_m.get("period", "")).strip()
            if not (same_unit and same_period):
                failures.append(
                    f"[{label_id}] 规则8 现金流三项（OCF/CapEx/FCF）单位或周期不一致，无法对账。"
                )
            else:
                expected_fcf = float(ocf_m["value"]) - float(capex_m["value"])
                actual_fcf = float(fcf_m["value"])
                diff = abs(expected_fcf - actual_fcf)
                if diff > 0.05:
                    failures.append(
                        f"[{label_id}] 规则8 现金流算术冲突: OCF({ocf_m['value']}) - CapEx({capex_m['value']}) = {expected_fcf:.3f} != FCF({actual_fcf:.3f})，误差 {diff:.3f}"
                    )
                else:
                    passes.append(
                        f"[{label_id}] 规则8 现金流算术自洽: {ocf_m['value']} - {capex_m['value']} = {expected_fcf:.3f} ≈ FCF {actual_fcf}（误差 {diff:.3f}）"
                    )
        else:
            passes.append(f"[{label_id}] 规则8 现金流对账跳过（该标的无完整非空 OCF/CapEx/FCF 三项）")

    coverage_pct = (traceable_metrics / non_null_metrics * 100.0) if non_null_metrics > 0 else 100.0
    report = {
        "data_path": str(data_path),
        "tickers": tickers,
        "total_metrics": total_metrics,
        "non_null_metrics": non_null_metrics,
        "null_metrics": null_metrics,
        "traceable_metrics": traceable_metrics,
        "coverage_pct": coverage_pct,
        "passes": passes,
        "warnings": warnings,
        "failures": failures,
    }
    return report, (1 if failures else 0)


def print_report(report: dict) -> None:
    line = "=" * 64
    sub = "-" * 64
    print(line)
    print("数据防错闸门校验报告 (scripts/validate_data.py)")
    print(line)
    print(f"目标文件       : {report['data_path']}")
    print(f"已校验标的数量 : {len(report['tickers'])} ({', '.join(report['tickers']) or '无'})")
    print(
        f"指标总数统计   : 共 {report['total_metrics']} 项 "
        f"(非空 {report['non_null_metrics']} / 缺失null {report['null_metrics']})"
    )
    print(
        f"溯源完整覆盖率 : {report['coverage_pct']:.1f}% "
        f"({report['traceable_metrics']}/{report['non_null_metrics']})"
    )
    print(
        f"规则结果汇总   : PASS {len(report['passes'])} | "
        f"WARN {len(report['warnings'])} | FAIL {len(report['failures'])}"
    )

    if report["failures"]:
        print(sub)
        print(f"[FAIL] 阻断项 ({len(report['failures'])})")
        for msg in report["failures"]:
            print(f"  - {msg}")

    if report["warnings"]:
        print(sub)
        print(f"[WARN] 预警项 ({len(report['warnings'])})")
        for msg in report["warnings"]:
            print(f"  - {msg}")

    if report["passes"]:
        print(sub)
        print(f"[PASS] 通过项 ({len(report['passes'])})")
        for msg in report["passes"]:
            print(f"  - {msg}")

    print(line)
    print("最终结论       : " + ("REJECTED（存在 FAIL 阻断项）" if report["failures"] else "PASSED（未触发阻断项）"))
    print(line)


def main() -> int:
    configure_stdout()
    parser = argparse.ArgumentParser(description="Validate web/data/stocks.json against 8 anti-hallucination & audit rules.")
    parser.add_argument("--file", type=Path, default=DEFAULT_DATA_FILE, help="Path to stocks.json")
    parser.add_argument("--raw-docs", type=Path, default=DEFAULT_RAW_DOCS, help="Path to raw_docs directory")
    args = parser.parse_args()

    report, exit_code = validate_dataset(args.file, args.raw_docs)
    print_report(report)
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
