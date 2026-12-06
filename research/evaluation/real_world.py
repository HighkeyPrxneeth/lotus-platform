"""Real-world inputs for the evaluation: three findings from public reports.

  1. How often a real recall reaches patients at all (MHRA recall depth).
  2. How real recalls map to lots, and how large a lot's anonymity set can be (FDA reports).
  3. How identifiable a dispense is by timing at real pharmacy volumes (NHS dispensing data).

Reads research/real-world-reports/ (see fetch_reports.py) and writes findings.json, METRICS.md and
two figures to research/real-world-reports/findings/. These are inputs and bounds, not clinical
results: no public dataset records which patient received which lot.

Usage:  python research/evaluation/real_world.py
"""
from __future__ import annotations

import csv
import json
import math
import random
import re
import statistics
import zipfile
from collections import defaultdict
from pathlib import Path

from figures import INK, INK_MUTED, TRAFFIC, plt
from matplotlib.ticker import PercentFormatter

ROOT = Path(__file__).resolve().parent
REPORTS = ROOT.parent / "real-world-reports"
FINDINGS = REPORTS / "findings"

# Patterns for FDA's free-text `code_info` field. ALL_LOTS spots wording that covers every lot
# ("all lots", "entire", "none" or an empty field). NDC, EXPIRY and DATE match product codes, expiry
# dates and other dates, which are removed before looking for lot numbers. LOT_TOKEN is a word of
# 3+ letters, digits or dashes that contains a digit; NOT_A_LOT drops doses, counts and short
# numbers; LOT_LABEL spots a "Lot:" or "Batch #" label.
ALL_LOTS = re.compile(
    r"\ball\b[^.;:]{0,40}\b(lots?|batch(es)?|products?|units?|codes?|expir\w*)\b|\bentire\b|\bno (lot|batch)|\bnone\b|^\s*(n/?a|unknown)?\s*$",
    re.I)
NDC = re.compile(r"\b(ndc|upc|sku|style|rx)\s*(#|no\.?|numbers?|'?s)?\s*:?\s*[\d-]+", re.I)
EXPIRY = re.compile(
    r"\b(exp(iry|iration|ires?)?|use by|best by|bud|beyond use)\b\.?\s*(date|dates)?\s*[:#.]?\s*"
    r"[a-z]{0,9}\.?\s*\d{0,4}[-/. ]?\s*\w{0,9}[-/. ]?\d{0,4}", re.I)
DATE = re.compile(
    r"\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b|\b\d{1,2}[-/]\d{2,4}\b|\b\d{4}[-/]\d{1,2}([-/]\d{1,2})?\b|"
    r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?[ -]*\d{0,2},?[ -]*\d{0,4}\b", re.I)
LOT_TOKEN = re.compile(r"(?<![\w-])(?=[\w-]*\d)[A-Za-z0-9][\w-]{2,}(?![\w-])")
NOT_A_LOT = re.compile(r"^(\d{1,4}(mg|ml|mcg|g|ct|count)|\d{1,3}|\d+-)$", re.I)
LOT_LABEL = re.compile(r"\b(lots?|batch(es)?)\b\s*(numbers?|no\.?|#)?\s*:?\s*\S", re.I)

# Packs a pharmacy hands to one patient, so one pack is taken as one dispense.
PATIENT_PACKS = {"bottles", "bottle", "cartons", "carton", "tubes", "tube", "boxes", "box", "packets",
                 "blisters", "blister", "packs", "pack", "inhalers", "inhaler", "pens", "pen", "jars", "jar"}

# The level a recall reaches, such as "pharmacy level" or "wholesaler and patient level".
DEPTH = re.compile(
    r"\b((?:patient|pharmacy|pharmacies|wholesal\w*|retail\w*|hospital)"
    r"(?:[ ,/&-]+(?:and )?(?:the )?(?:patient|pharmacy|pharmacies|wholesal\w*|retail\w*|hospital))*)[ -]+levels?\b", re.I)
# "this is not a patient level recall", "unlikely to have got to patient level", and "insufficient
# alternative auto-injectors to allow a recall to patient level" all mean the recall stopped short.
NOT_PATIENT = re.compile(r"\b(not|unlikely|alternatives?)\b", re.I)

ENROLLED_SHARES = (0.01, 0.05, 0.25, 1.0)
ANONYMITY_FLOORS = (5, 20, 100)
ASSUMED_LOTS_OF_PRODUCT = (6, 12, 24)

OPEN_DAYS_PER_MONTH = 26
OPEN_HOURS_PER_DAY = 9
MATCH_WINDOW_HOURS = 60 / 3600
BATCH_MINUTES = (0, 15, 60)
OPENING_SENSITIVITY = ((22, 8), (30, 14))

REPLAY_RECALLS = 200
REPLAY_SEED = 7


def fda_records() -> list[dict]:
    path = max((REPORTS / "fda-drug-recall-reports").glob("*.zip"))
    with zipfile.ZipFile(path) as z:
        return json.load(z.open(z.namelist()[0]))["results"]


def is_all_lots(code: str) -> bool:
    return bool(ALL_LOTS.search(code))


def lot_tokens(code: str) -> set[str]:
    """Distinct lot numbers named in a free-text `code_info` field."""
    cleaned = DATE.sub(" ", EXPIRY.sub(" ", NDC.sub(" ", code)))
    tokens = {t.upper() for t in LOT_TOKEN.findall(cleaned) if not NOT_A_LOT.match(t)}
    # A labeled lot whose number is itself date-like, such as "Lot #: 2024/10/11".
    return tokens or ({"LABELLED"} if LOT_LABEL.search(code) else set())


def pack_quantity(text: str) -> int | None:
    """A single, unambiguous count of patient-sized packs, or None."""
    found = re.findall(r"([\d,]+)\s+([A-Za-z]+)", text.replace("-", " "))
    if len(found) != 1 or found[0][1].lower() not in PATIENT_PACKS:
        return None
    return int(found[0][0].replace(",", "")) or None


def quantile(values: list[float], q: float) -> float:
    """The value at fraction `q` of the way through the sorted values."""
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(q * len(ordered)))]


def share(flags: list[bool]) -> float:
    """Fraction of flags that are true, to four places."""
    return round(sum(flags) / len(flags), 4)


def recall_depth() -> dict:
    """How many MHRA notices that state a depth say the recall goes down to patients."""
    path = max((REPORTS / "mhra-uk-medicine-recalls").glob("*.jsonl"))
    notices = [json.loads(line) for line in open(path)]
    patient = []
    for notice in notices:
        text = f"{notice['title']} . {notice['body']}"
        if m := DEPTH.search(text):
            ruled_out = NOT_PATIENT.search(text[max(0, m.start() - 70):m.start()])
            patient.append("patient" in m.group(1).lower() and not ruled_out)
    return {
        "notices": len(notices),
        "notices_stating_depth": len(patient),
        "patient_level": sum(patient),
        "share_patient_level": share(patient),
    }


def recall_structure(records: list[dict]) -> dict:
    """Lots per FDA recall event, and pack counts for prescription records naming exactly one lot."""
    events: dict[str, dict] = defaultdict(lambda: {"all": False, "lots": set()})
    single_lot_sizes, lots_per_record = [], []
    for r in records:
        code = r.get("code_info") or ""
        every_lot, lots = is_all_lots(code), lot_tokens(code)
        event = events[r["event_id"]]
        event["all"] |= every_lot
        event["lots"] |= {f"{r['recall_number']}:{t}" if t == "LABELLED" else t for t in lots}
        lots_per_record.append(None if every_lot else len(lots) or None)
        prescription = "HUMAN PRESCRIPTION DRUG" in (r.get("openfda") or {}).get("product_type", [])
        if prescription and not every_lot and len(lots) == 1:
            packs = pack_quantity(r.get("product_quantity") or "")
            if packs:
                single_lot_sizes.append(packs)
    named = [len(e["lots"]) for e in events.values() if not e["all"] and e["lots"]]
    every = sum(e["all"] for e in events.values())
    # Product-code matching alerts every recipient of the product, so its precision is the recalled
    # share of the product's lots. FDA gives the recalled lots; the total is an assumption.
    precision = {}
    for total in ASSUMED_LOTS_OF_PRODUCT:
        values = [1.0 if n is None else min(n / total, 1.0) for n in lots_per_record]
        precision[f"{total}_lots"] = round(statistics.fmean(values), 3)
    return {
        "records": len(records),
        "events": len(events),
        "events_all_lots": every,
        "share_events_all_lots": round(every / len(events), 4),
        "events_naming_lots": len(named),
        "lots_per_event_median": statistics.median(named),
        "lots_per_event_p90": quantile(named, 0.9),
        "share_events_one_lot": share([n == 1 for n in named]),
        "product_code_precision_by_assumed_lots": precision,
        "single_lot_sizes": single_lot_sizes,
    }


def replay_sample(records: list[dict]) -> list[dict]:
    """A seeded random sample of real prescription recalls for research/redteam's recall replay."""
    sample = []
    for r in records:
        code = r.get("code_info") or ""
        every_lot, lots = is_all_lots(code), len(lot_tokens(code))
        if "HUMAN PRESCRIPTION DRUG" in (r.get("openfda") or {}).get("product_type", []) and (every_lot or lots):
            sample.append({"recall": r["recall_number"], "classification": r["classification"],
                           "everyLot": every_lot, "lots": lots})
    return random.Random(REPLAY_SEED).sample(sorted(sample, key=lambda s: s["recall"]), REPLAY_RECALLS)


def anonymity(sizes: list[int]) -> dict:
    """Share of lots left below an anonymity floor, by share of packs held by enrolled patients."""
    table = {}
    for enrolled in ENROLLED_SHARES:
        table[str(enrolled)] = {str(k): share([s * enrolled < k for s in sizes]) for k in ANONYMITY_FLOORS}
    return {
        "lots": len(sizes),
        "packs_p10": quantile(sizes, 0.1),
        "packs_median": statistics.median(sizes),
        "packs_p90": quantile(sizes, 0.9),
        "share_below_floor": table,
    }


def pharmacy_rates() -> tuple[list[float], int]:
    """Mean prescription forms per open hour for each community pharmacy, across all months."""
    forms: dict[str, list[int]] = defaultdict(list)
    files = sorted((REPORTS / "nhs-england-pharmacy-dispensing").glob("*.csv"))
    for path in files:
        with open(path, newline="", encoding="latin-1") as f:
            for row in csv.DictReader(f):
                if (row["CONTENT_GROUP"], row["CONTENT"], row["PHARMACY_ACCOUNT_TYPE"]) == ("Prescription Count", "Forms", "Pharmacy"):
                    forms[row["CONTRACTOR_CODE"]].append(int(float(row["VALUE"] or 0)))
    hours = OPEN_DAYS_PER_MONTH * OPEN_HOURS_PER_DAY
    return [statistics.fmean(v) / hours for v in forms.values() if statistics.fmean(v) > 0], len(files)


def unique_probability(rate: float, batch_minutes: int) -> float:
    """Chance no other patient shares the victim's window, for Poisson arrivals at `rate` per hour.

    Submitted at once, an observer's ±30 s window covers one minute of arrivals. Batched, every
    dispense in the batch commits together, so the batch interval is the window.
    """
    return math.exp(-rate * (batch_minutes / 60 if batch_minutes else MATCH_WINDOW_HOURS))


def timing(rates: list[float], months: int) -> dict:
    """How identifiable a dispense is by its timing at real pharmacy volumes, with and without batching."""
    total = sum(rates)
    weighted = {str(b): round(sum(r * unique_probability(r, b) for r in rates) / total, 4) for b in BATCH_MINUTES}
    points = {name: quantile(rates, q) for name, q in (("quiet_p10", 0.1), ("median", 0.5), ("busy_p90", 0.9))}
    # Minutes of batching that bring the chance of being unique under 1%.
    target = [60 * math.log(100) / r for r in rates]
    # Opening hours are assumed, so the results are repeated for shorter and longer weeks.
    sensitivity = {}
    for days, hours in OPENING_SENSITIVITY:
        scaled = [r * OPEN_DAYS_PER_MONTH * OPEN_HOURS_PER_DAY / (days * hours) for r in rates]
        sensitivity[f"{days}x{hours}"] = {str(b): round(sum(r * unique_probability(r, b) for r in scaled) / sum(scaled), 4) for b in BATCH_MINUTES}
    return {
        "pharmacies": len(rates),
        "months": months,
        "forms_per_hour": {k: round(v, 1) for k, v in points.items()},
        "share_unique_all_dispenses": weighted,
        "share_unique_by_pharmacy": {k: {str(b): round(unique_probability(v, b), 4) for b in BATCH_MINUTES} for k, v in points.items()},
        "batch_minutes_for_1pct_median": round(statistics.median(target), 1),
        "batch_minutes_for_1pct_quiet_p10": round(quantile(target, 0.9), 1),
        "opening_hours_sensitivity": sensitivity,
    }


def fig_anonymity(result: dict) -> Path:
    fig, ax = plt.subplots(figsize=(9, 4.4))
    table = result["share_below_floor"]
    xs = [e * 100 for e in ENROLLED_SHARES]
    for floor, color in zip(ANONYMITY_FLOORS, TRAFFIC):
        ys = [table[str(e)][str(floor)] * 100 for e in ENROLLED_SHARES]
        ax.plot(xs, ys, color=color, label=f"Fewer than {floor} recipients")
        ax.plot(xs, ys, "o", color=color, markersize=7, markeredgecolor="white", markeredgewidth=1.5)
        ax.annotate(f"{ys[0]:.0f}%", (xs[0], ys[0]), xytext=(0, 7), textcoords="offset points", ha="center", fontsize=9, color=INK)
    ax.set_xscale("log")
    ax.set_xticks(xs, [f"{x:g}%" for x in xs])
    ax.minorticks_off()
    ax.set_xlabel("Share of a lot's packs held by enrolled patients")
    ax.set_ylabel("Lots below the anonymity floor")
    ax.set_ylim(0, 105)
    ax.yaxis.set_major_formatter(PercentFormatter(decimals=0))
    ax.set_title("Low enrolment leaves many recalled lots with few recipients")
    ax.legend(loc="upper right", fontsize=9)
    fig.text(0.01, 0.015, f"{result['lots']} FDA prescription recall records naming one lot · one pack taken as one dispense",
             color=INK_MUTED, fontsize=8.5)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    path = FINDINGS / "anonymity-by-lot-size.png"
    fig.savefig(path, dpi=180)
    plt.close(fig)
    return path


def fig_timing(result: dict) -> Path:
    names = {"quiet_p10": "Quiet pharmacy (10th percentile)", "median": "Median pharmacy", "busy_p90": "Busy pharmacy (90th percentile)"}
    labels = {0: "Submitted immediately", 15: "Batched every 15 min", 60: "Batched hourly"}
    fig, ax = plt.subplots(figsize=(10, 4.4))
    width, gap = 0.24, 0.03
    for i, (key, name) in enumerate(names.items()):
        rate = result["forms_per_hour"][key]
        values = [100 * result["share_unique_by_pharmacy"][key][str(b)] for b in BATCH_MINUTES]
        xs = [j + (i - 1) * (width + gap) for j in range(len(BATCH_MINUTES))]
        ax.bar(xs, values, width=width, color=TRAFFIC[i], label=f"{name}: {rate:g} forms/hour")
        for x, v in zip(xs, values):
            ax.text(x, v + 1.8, f"{v:.0f}%" if v >= 1 else "<1%", ha="center", va="bottom", fontsize=9, color=INK)
    ax.set_xticks(range(len(BATCH_MINUTES)), [labels[b] for b in BATCH_MINUTES], fontsize=10, color=INK)
    ax.tick_params(axis="x", length=0, pad=8)
    ax.set_ylabel("Dispenses an observer can pin down")
    ax.set_ylim(0, 105)
    ax.yaxis.set_major_formatter(PercentFormatter(decimals=0))
    ax.set_title("Timing attack at real pharmacy volumes")
    ax.legend(loc="upper right", fontsize=9)
    fig.text(0.01, 0.015, f"{result['pharmacies']:,} English community pharmacies over {result['months']} months · assumes "
             f"{OPEN_DAYS_PER_MONTH} days × {OPEN_HOURS_PER_DAY} hours open and Poisson arrivals", color=INK_MUTED, fontsize=8.5)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    path = FINDINGS / "timing-at-real-pharmacy-volumes.png"
    fig.savefig(path, dpi=180)
    plt.close(fig)
    return path


def pct(value: float) -> str:
    return f"{value * 100:.1f}%"


def write_metrics(f: dict) -> None:
    """Writes METRICS.md, a table of every finding with what it rests on."""
    d, s, a, t = f["recall_depth"], f["recall_structure"], f["anonymity"], f["timing"]
    table = a["share_below_floor"]
    lines = [
        "# Real-world metrics", "",
        "Generated by `research/evaluation/real_world.py`. Sources are listed in `../SOURCES.json`.", "",
        "| Metric | Value | Basis |", "| --- | --- | --- |",
        f"| UK recalls that reach patient level | {pct(d['share_patient_level'])} ({d['patient_level']} of {d['notices_stating_depth']}) | MHRA notices stating their depth, of {d['notices']} |",
        f"| FDA recall events | {s['events']:,} | {s['records']:,} product records |",
        f"| Events covering all lots | {pct(s['share_events_all_lots'])} | Lot-exact matching adds no precision here |",
        f"| Lots named per event | median {s['lots_per_event_median']:g}, 90th percentile {s['lots_per_event_p90']} | {s['events_naming_lots']:,} events naming lots |",
        f"| Events naming one lot | {pct(s['share_events_one_lot'])} | |",
    ]
    for key, value in s["product_code_precision_by_assumed_lots"].items():
        lines.append(f"| Product-code precision, {key.split('_')[0]} lots per product | {pct(value)} | Real recalled lots, assumed lot total |")
    lines += [
        f"| Packs in a recalled lot | median {a['packs_median']:,.0f} (10th {a['packs_p10']:,}, 90th {a['packs_p90']:,}) | {a['lots']} prescription records naming one lot |",
    ]
    for enrolled in ENROLLED_SHARES:
        row = table[str(enrolled)]
        lines.append(f"| Lots under 5 / 20 / 100 recipients at {enrolled * 100:g}% enrolment | {pct(row['5'])} / {pct(row['20'])} / {pct(row['100'])} | One pack taken as one dispense |")
    u = t["share_unique_all_dispenses"]
    low, high = (t["opening_hours_sensitivity"][f"{d_}x{h}"] for d_, h in OPENING_SENSITIVITY)
    lines += [
        f"| Pharmacies measured | {t['pharmacies']:,} over {t['months']} months | NHS England |",
        f"| Forms per open hour | {t['forms_per_hour']['median']} median ({t['forms_per_hour']['quiet_p10']} quiet, {t['forms_per_hour']['busy_p90']} busy) | {OPEN_DAYS_PER_MONTH} days × {OPEN_HOURS_PER_DAY} hours assumed |",
        f"| Dispenses unique by timing, immediate | {pct(u['0'])} ({pct(low['0'])}–{pct(high['0'])}) | Weighted by volume; range is 22×8 to 30×14 hours open |",
        f"| Dispenses unique by timing, 15-minute batch | {pct(u['15'])} ({pct(low['15'])}–{pct(high['15'])}) | Same |",
        f"| Dispenses unique by timing, hourly batch | {pct(u['60'])} ({pct(low['60'])}–{pct(high['60'])}) | Same |",
        f"| Batch needed for under 1% unique | {t['batch_minutes_for_1pct_median']} min median, {t['batch_minutes_for_1pct_quiet_p10']} min quiet | Per pharmacy |",
        "",
        "## Checks", "",
        f"- The MHRA depth rule was read by hand against every patient-level match. {d['notices'] - d['notices_stating_depth']} notices state no depth and are left out.",
        "- The FDA lot parser was hand-checked on 60 random records: 55 correct (92%). All all-lots calls were right. Errors mostly undercount lots, which makes lots look larger, so small-lot shares lean low.",
        "",
    ]
    (FINDINGS / "METRICS.md").write_text("\n".join(lines))


def main() -> None:
    FINDINGS.mkdir(parents=True, exist_ok=True)
    records = fda_records()
    (FINDINGS / "recall-replay-input.json").write_text(json.dumps(replay_sample(records), indent=0) + "\n")
    structure = recall_structure(records)
    sizes = structure.pop("single_lot_sizes")
    rates, months = pharmacy_rates()
    findings = {"recall_depth": recall_depth(), "recall_structure": structure,
                "anonymity": anonymity(sizes), "timing": timing(rates, months)}
    (FINDINGS / "findings.json").write_text(json.dumps(findings, indent=2) + "\n")
    write_metrics(findings)
    fig_anonymity(findings["anonymity"])
    fig_timing(findings["timing"])
    print((FINDINGS / "METRICS.md").read_text())


if __name__ == "__main__":
    main()
