"""Notification precision / sensitivity: LOTUS vs. the NDC-matching baseline, under injected failures.

Precision is the share of alerts that reach an affected patient; sensitivity is the share of
affected patients who are alerted. NDC is the US National Drug Code, which names a drug product
but not a lot.

  NDC baseline : notify every patient whose (linked) record shows the recalled DRUG, any lot.
  LOTUS        : notify a patient if and only if their device matches a commitment on the recalled LOT.
                 Fails if the key is lost and not recovered by Guardians, or if the lot was misrecorded.
  LOTUS + conv.: LOTUS in parallel with conventional channels, because LOTUS adds to today's
                 recall notices and never replaces them. The conventional channel only adds reach
                 here (the sensitivity floor); its alarms are not counted against precision
                 because they are the status quo, not LOTUS output.

Usage:  python research/evaluation/evaluate.py --patients 10000 --recalls 30
Writes: data/out/eval.csv and data/out/scaling.csv (plotted by figures.py)
"""
from __future__ import annotations

import argparse
import csv
import random
import time
from collections import defaultdict
from pathlib import Path

from cohort import generate

ROOT = Path(__file__).resolve().parent


def run(dispenses, rng, lost_key, guardian_recovery, misrecord, n_recalls):
    """Simulates up to `n_recalls` lot recalls and returns precision and sensitivity per method.

    `lost_key` is the share of patients who lose their phone, `guardian_recovery` the share of those
    whose guardians restore the key, and `misrecord` the share of dispenses scanned against the
    wrong lot. Only lots with at least 5 patients are recalled (the anonymity floor). The order of
    `rng` calls is part of the result, because MANIFEST.json pins the exact output.
    """
    # Patients per lot, linked patients per drug, and the lots of each drug.
    by_lot, by_ndc_linked, lots_of_ndc = defaultdict(set), defaultdict(set), defaultdict(set)
    recorded_lot = {}
    for d in dispenses:
        by_lot[d["lot"]].add(d["patient"])
        if d["ehr_linked"]:
            by_ndc_linked[d["ndc"]].add(d["patient"])
        lots_of_ndc[d["ndc"]].add(d["lot"])
    for i, d in enumerate(dispenses):
        lot = d["lot"]
        if rng.random() < misrecord:  # pharmacy scanned the wrong shelf lot of the same drug
            lot = rng.choice(sorted(lots_of_ndc[d["ndc"]]))
        recorded_lot[i] = lot

    patients = {d["patient"] for d in dispenses}
    # A patient keeps their key unless they lost it and their guardians did not restore it.
    has_key = {p for p in patients if rng.random() >= lost_key or rng.random() < guardian_recovery}
    lotus_by_lot = defaultdict(set)
    for i, d in enumerate(dispenses):
        if d["patient"] in has_key:
            lotus_by_lot[recorded_lot[i]].add(d["patient"])

    candidates = [l for l, ps in by_lot.items() if len(ps) >= 5]
    totals = defaultdict(lambda: [0, 0, 0])  # method -> [tp, fp, fn]
    for lot in rng.sample(candidates, min(n_recalls, len(candidates))):
        truth = by_lot[lot]
        ndc = lot.rsplit("-L", 1)[0]  # lot names are "<drug>-L<n>" (see cohort.py)
        baseline = by_ndc_linked[ndc]
        lotus = lotus_by_lot[lot]
        combined_reach = lotus | (baseline & truth)  # conventional channel still reaches linked true patients
        for name, flagged, reached in (("ndc_baseline", baseline, baseline & truth),
                                        ("lotus", lotus, lotus & truth),
                                        ("lotus_plus_conventional", lotus, combined_reach)):
            t = totals[name]
            t[0] += len(reached)
            t[1] += len(flagged - truth)
            t[2] += len(truth - reached)
    return {m: {"precision": tp / (tp + fp) if tp + fp else 1.0, "sensitivity": tp / (tp + fn) if tp + fn else 1.0}
            for m, (tp, fp, fn) in totals.items()}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--patients", type=int, default=10_000)
    ap.add_argument("--recalls", type=int, default=30)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--guardian-recovery", type=float, default=0.8)
    ap.add_argument("--sizes", type=int, nargs="+", default=[1_000, 10_000, 100_000])
    args = ap.parse_args()

    dispenses = generate(args.patients, args.seed, None)
    rows = []
    for lost in (0.0, 0.05, 0.10, 0.20):
        for mis in (0.0, 0.005, 0.01, 0.02):
            res = run(dispenses, random.Random(args.seed), lost, args.guardian_recovery, mis, args.recalls)
            for method, m in res.items():
                rows.append({"lost_key": lost, "misrecord": mis, "method": method, **{k: round(v, 4) for k, v in m.items()}})

    out = ROOT / "data" / "out"
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "eval.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)

    print(f"{'lost':>5} {'misrec':>7} {'method':<25} {'precision':>9} {'sensitivity':>11}")
    for r in rows:
        if r["misrecord"] in (0.0, 0.01):
            print(f"{r['lost_key']:>5} {r['misrecord']:>7} {r['method']:<25} {r['precision']:>9} {r['sensitivity']:>11}")

    # Scaling: same metrics at 1k / 10k / 100k patients (wall time is informative only, not hashed)
    scaling = []
    for n in args.sizes:
        cohort = generate(n, args.seed, None)
        t = time.perf_counter()
        res = run(cohort, random.Random(args.seed), 0.10, args.guardian_recovery, 0.01, args.recalls)
        elapsed = time.perf_counter() - t
        for method, m in res.items():
            scaling.append({"patients": n, "dispenses": len(cohort), "method": method, **{k: round(v, 4) for k, v in m.items()}})
        print(f"scaling n={n}: {len(cohort)} dispenses evaluated in {elapsed:.2f}s")
    with open(out / "scaling.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=scaling[0].keys())
        w.writeheader()
        w.writerows(scaling)


if __name__ == "__main__":
    main()
