"""Dataset versioning: every generated file is recorded with its SHA-256 and the command that
produced it, so anyone can regenerate the evidence byte for byte and check it.

  python research/evaluation/manifest.py write     # record hashes after changing a generator
  python research/evaluation/manifest.py verify    # re-run the deterministic steps and compare
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "data" / "out"
MANIFEST = ROOT / "MANIFEST.json"

# Deterministic steps: (script, arguments, outputs). Seeds are fixed in the arguments.
STEPS = [
    ("cohort.py", ["--patients", "10000", "--seed", "7"], ["cohort_10000_s7.json"]),
    ("evaluate.py", ["--patients", "10000", "--recalls", "30", "--seed", "7"], ["eval.csv", "scaling.csv"]),
]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run_steps() -> dict:
    """Runs every deterministic step and returns each output file's hash and command."""
    files = {}
    for script, args, outputs in STEPS:
        # Keep routine output quiet while preserving actionable child errors.
        subprocess.run([sys.executable, str(ROOT / script), *args], check=True, stdout=subprocess.DEVNULL)
        command = " ".join(["python", f"research/evaluation/{script}", *args])
        for name in outputs:
            files[name] = {"sha256": sha256(OUT / name), "command": command}
    return files


def main() -> None:
    mode = sys.argv[1] if len(sys.argv) > 1 else "write"
    files = run_steps()
    if mode == "write":
        MANIFEST.write_text(json.dumps({"version": 1, "files": files}, indent=2) + "\n")
        print(f"Wrote {MANIFEST.name} with {len(files)} files")
        return
    recorded = json.loads(MANIFEST.read_text())["files"]
    bad = [n for n, f in recorded.items() if files.get(n, {}).get("sha256") != f["sha256"]]
    if bad:
        print("NOT reproducible:", ", ".join(bad))
        sys.exit(1)
    print(f"Reproducible: {len(recorded)} files match byte for byte")


if __name__ == "__main__":
    main()
