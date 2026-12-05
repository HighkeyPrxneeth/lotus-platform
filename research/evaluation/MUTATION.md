# Python tests and mutation testing

The Python part of LOTUS is the reproducible evaluation in `research/evaluation/`:
`cohort.py`, `evaluate.py`, `fetch_reports.py`, `figures.py`, `manifest.py`, `openfda.py`
and `real_world.py`. They are scripts rather than an installed package, so their tests
and mutation configuration live beside them.

## Setup

Python 3.11 or newer is recommended. mutmut 3.10 itself supports Python 3.10+.

```bash
cd research/evaluation
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
```

On Windows PowerShell the last line is
`.venv\Scripts\python.exe -m pip install -r requirements-dev.txt`.

`requirements.txt` stays runtime-only (requests and matplotlib);
`requirements-dev.txt` adds the pinned pytest and mutmut versions used for the baseline.

## Tests

Always run the suite without network access; `requests` is mocked in the tests and the
matplotlib backend is already set to `Agg`.

```bash
cd research/evaluation
.venv/bin/python -m pytest
```

The same command works from the repository root because
`tests/conftest.py` puts `research/evaluation` on `sys.path`:

```bash
research/evaluation/.venv/bin/python -m pytest research/evaluation/tests
```

On Windows use `research/evaluation\.venv\Scripts\python.exe` instead.

## Mutation testing

The configuration is in `research/evaluation/pyproject.toml`. Every first-party
production module is in scope by default; `tests/` is excluded. The runners use an
isolated copy in `research/evaluation/.mutmut/` (git-ignored), so test selection is
computed against the mutated copies.

Full run:

```bash
cd research/evaluation
.venv/bin/mutmut run --max-children 2
.venv/bin/mutmut results
```

Scoped runs use mutant-name globs, so no separate configuration is needed:

```bash
.venv/bin/mutmut run --max-children 2 "cohort.*"
.venv/bin/mutmut run "fetch_reports.*" "openfda.*"
```

Run one mutant again, or inspect it in a browser:

```bash
.venv/bin/mutmut run "cohort.x_generate__mutmut_3"
.venv/bin/mutmut show "cohort.x_generate__mutmut_3"
.venv/bin/mutmut browse
```

The suite is deliberately fast (about two seconds) so mutation testing is practical;
the full run is the useful signal, and scoped runs are for iterating on one module.

### Windows

mutmut itself runs on Windows with `spawn`, but use the console script
(`.venv\Scripts\mutmut.exe run`) rather than `python -m mutmut run`. The `-m` form
re-imports the module as `__main__` in spawned children and fails with
`Can't get attribute '_init_mutant_generation_worker'`. The checkout and tests are
otherwise portable; the committed SOURCES.json keys use the operating system's path
separator, so regenerating that file on Windows differs from the checked-in Linux file.

## Baseline

Recorded on Windows 11 with CPython 3.11.18, pytest 9.2.0 and mutmut 3.10.0:

- `pytest`: 86 passed in about 2 seconds; 99% line coverage across the seven modules
  (the only missed lines are the `if __name__ == "__main__"` guards).
- Full mutmut run: 2,554 mutants, 2,014 killed, 2 timed out (counted as detected),
  535 survived, 3 suspicious, 0 with no tests. Detection rate including timeouts:
  78.9%.

| Module | Mutants | Killed | Survived | Timeout | Suspicious |
| --- | ---: | ---: | ---: | ---: | ---: |
| `cohort.py` | 103 | 101 | 2 | 0 | 0 |
| `evaluate.py` | 326 | 306 | 20 | 0 | 0 |
| `fetch_reports.py` | 318 | 302 | 14 | 2 | 0 |
| `figures.py` | 540 | 276 | 261 | 0 | 3 |
| `manifest.py` | 76 | 76 | 0 | 0 | 0 |
| `openfda.py` | 166 | 154 | 12 | 0 | 0 |
| `real_world.py` | 1,025 | 799 | 226 | 0 | 0 |

The 2 timeouts are `fetch_mhra` loop-progress mutants (`start = 1000` and
`start -= 1000`), where the fake pagination response makes the loop spin; they are
detected by the timeout, not silently accepted.

### Survivor triage for the baseline

- **447 of 535 survivors are figure-only**: 261 in `figures.py` and 186 in
  `real_world.fig_anonymity` / `fig_timing`. They change colours, line widths, label
  positions, titles or annotations. The tests assert that the PNG files are produced and
  that the label helpers group correctly; pixel-perfect visual snapshots are not part of
  the project's contract.
- **Path case on Windows.** A number of mutants change a lower-case path component
  (`data` -> `DATA`, `apps` -> `APPS`, `*.zip` -> `*.ZIP`). Windows file systems are
  case-insensitive, so these are equivalent here; the Linux CI job kills them.
- **Equivalent operators and defaults.** `rsplit("-L", 1)` variants, the duplicate
  `[a-za-z]` character class, `f.read(1 << 20)` chunk sizes, `indent=None` versus
  `indent=2` in already-parsed JSON, and removed argparse defaults all preserve the
  observable result for the tested inputs.
- **Unreachable or guarded branches.** The sensitivity fallback only runs when there are
  no candidate lots, which `run` cannot reach after filtering for at least five patients.
  The `figure_font` suspicious mutants fail while iterating a missing font list and are
  reported separately rather than as logical gaps.
- **Residual literal/orchestration changes.** Examples are the default `--limit` value,
  a missing `openfda.product_type` guard, and one checks paragraph in `METRICS.md`.
  They are visible as survivors in the report and are not worth a score gate or a
  synthetic unit test that only restates the literal.

## Scope and limitations

- All seven production modules are mutated. There is no whole-package exclusion for
  cost; the files are small and the tests are fast.
- `tests/` is excluded because tests are not production code.
- `data/` and `.venv/` are not copied: `source_paths` names the seven production files
  explicitly rather than pointing at the directory.
- Tests never call openFDA, NHS England, gov.uk or any other network service. The
  network helpers are exercised with mocked `requests` responses and temporary files.
- Figure tests assert files are written and exercise the labelling helpers; they do not
  compare PNG pixels, so cosmetic plotting mutations can survive. Those are visual
  assertions rather than behavioural gaps.

## Survivor triage

Only survivors that indicate a missing behavioural assertion should add tests. For each
survivor:

1. Run `mutmut show <mutant>` to see the exact change.
2. Decide whether the mutant is **equivalent** (no observable behaviour can change),
   **test gap** (a real branch or result is unasserted), **error-path only**, or
   **cosmetic** (plot styling or text position).
3. Add a focused regression test for real test gaps. Keep the test tied to observable
   behaviour, not to the mutant's implementation detail.
4. Re-run the scoped module and then the full suite.

Do not chase 100%. A surviving mutant is acceptable when it is equivalent, when it only
changes presentation that the project does not promise, or when the code is an
intentional escape hatch whose failure path is already covered.

The CI workflow `.github/workflows/mutation.yml` runs the same suite on changes to
`research/evaluation/` and on manual dispatch. It uploads the mutmut statistics and
result list as an artifact. It intentionally has no mutation-score gate.
