"""Fetch real drug recall (enforcement) events and NDC identities from openFDA.

Writes:
  research/evaluation/data/out/fda-replay.json   replay events for the regulator dashboard
  apps/web/src/data/fda-replay.json              with --replace-web-sample only: the same file,
                                                 replacing the sample the web app shows

The web app's sample notices are what the care browser journey and the demo seed expect (their
lot numbers match seeded lots), so replace them only on purpose; `git checkout
apps/web/src/data/fda-replay.json` brings the sample back.

Needs network access to api.fda.gov, so it is not part of `npm run research`.

Usage:  python research/evaluation/openfda.py --limit 50 [--classification "Class I"]
                                              [--replace-web-sample]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[1]
API = "https://api.fda.gov/drug"
FIELDS = ["recall_number", "classification", "product_description", "reason_for_recall",
          "recalling_firm", "report_date", "code_info", "status"]


def fetch_enforcement(limit: int, classification: str | None) -> list[dict]:
    """The newest ongoing recalls ("enforcement reports"), with the product NDC codes openFDA links."""
    search = 'status:"Ongoing"' + (f' AND classification:"{classification}"' if classification else "")
    r = requests.get(f"{API}/enforcement.json", params={"search": search, "limit": limit, "sort": "report_date:desc"}, timeout=30)
    r.raise_for_status()
    return [{k: e.get(k) for k in FIELDS} | {"product_ndc": (e.get("openfda") or {}).get("product_ndc", [])}
            for e in r.json()["results"]]


def fetch_ndc(product_ndc: str) -> dict | None:
    """One product's names and maker from the NDC directory, or None if openFDA has no answer."""
    r = requests.get(f"{API}/ndc.json", params={"search": f'product_ndc:"{product_ndc}"', "limit": 1}, timeout=30)
    if r.status_code != 200:
        return None
    res = r.json()["results"][0]
    return {"product_ndc": product_ndc, "generic_name": res.get("generic_name"), "brand_name": res.get("brand_name"),
            "labeler_name": res.get("labeler_name"), "dosage_form": res.get("dosage_form")}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=50)
    ap.add_argument("--classification", default=None)
    ap.add_argument("--replace-web-sample", action="store_true",
                    help="also overwrite apps/web/src/data/fda-replay.json, the sample the browser "
                         "journeys and demo expect")
    args = ap.parse_args()

    events = fetch_enforcement(args.limit, args.classification)
    ndcs = sorted({n for e in events for n in e["product_ndc"]})[:100]
    directory = [d for n in ndcs if (d := fetch_ndc(n))]

    payload = {"source": "openFDA drug enforcement + NDC directory", "sample": False, "events": events, "ndc_directory": directory}
    out = ROOT / "data" / "out"
    out.mkdir(parents=True, exist_ok=True)
    targets = [out / "fda-replay.json"]
    # The web app imports apps/web/src/data/fda-replay.json (the replay and import screens).
    if args.replace_web_sample:
        targets.append(REPO / "apps" / "web" / "src" / "data" / "fda-replay.json")
    for path in targets:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(payload, indent=2))
    print(f"Wrote {len(events)} recall events and {len(directory)} NDC records to:")
    for path in targets:
        print(f"  {path}")
    if not args.replace_web_sample:
        print("The web app still shows its sample; add --replace-web-sample to use these instead.")


if __name__ == "__main__":
    main()
