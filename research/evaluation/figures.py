"""Report figures from the evaluation and red-team outputs, written to docs/figures/.

  accuracy.png       precision and sensitivity of LOTUS vs drug-code matching (evaluate.py)
  timing_attack.png  share of dispenses an observer can pin down, by batching interval (red team A2)

Usage:  python research/evaluation/figures.py   (after evaluate.py and the red team have run)
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib import font_manager  # noqa: E402
from matplotlib.ticker import PercentFormatter  # noqa: E402

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[1]
OUT = ROOT / "data" / "out"
FIG = REPO / "docs" / "figures"
REDTEAM = REPO / "test-results" / "redteam" / "results.json"

# One color per method in every figure; categorical slots 1-3 are distinguishable all-pairs,
# including under color-vision deficiency. Text never takes a series color.
SURFACE, INK, INK_MUTED, GRID = "#fcfcfb", "#0b0b0b", "#52514e", "#e4e3df"
METHODS = {
    "lotus": ("LOTUS", "#2a78d6"),
    "ndc_baseline": ("Drug-code matching (status quo)", "#eb6834"),
    "lotus_plus_conventional": ("LOTUS + existing recall channels", "#1baf7a"),
}
# Ordinal ramp in one hue, light to dark, starting dark enough to read on the surface.
TRAFFIC = ["#86b6ef", "#2a78d6", "#104281"]


def figure_font() -> str:
    """Inter when it is installed (registered directly, so a stale font cache can't hide it),
    otherwise the DejaVu Sans that ships with matplotlib."""
    inter = [f for f in font_manager.findSystemFonts() if Path(f).name.startswith("Inter-")]
    for path in inter:
        font_manager.fontManager.addfont(path)
    return "Inter" if inter else "DejaVu Sans"


plt.rcParams.update({
    "font.family": figure_font(),
    "font.size": 10,
    "figure.facecolor": SURFACE,
    "axes.facecolor": SURFACE,
    "savefig.facecolor": SURFACE,
    "text.color": INK,
    "axes.edgecolor": GRID,
    "axes.labelcolor": INK_MUTED,
    "axes.titlesize": 11,
    "axes.titleweight": "semibold",
    "axes.titlelocation": "left",
    "axes.titlepad": 10,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.spines.left": False,
    "axes.grid": True,
    "axes.grid.axis": "y",
    "axes.axisbelow": True,
    "grid.color": GRID,
    "grid.linewidth": 0.8,
    "xtick.color": INK_MUTED,
    "ytick.color": INK_MUTED,
    "ytick.left": False,
    "lines.linewidth": 2,
    "legend.frameon": False,
})


def read_csv(name: str) -> list[dict]:
    """Rows of a CSV in data/out/, as dicts of strings."""
    with open(OUT / name) as f:
        return list(csv.DictReader(f))


def spread(positions: list[float], gap: float) -> list[float]:
    """Nudges label positions apart so neighboring labels never overlap, preserving order."""
    order = sorted(range(len(positions)), key=lambda i: positions[i])
    placed = list(positions)
    for previous, current in zip(order, order[1:]):
        placed[current] = max(placed[current], placed[previous] + gap)
    return placed


def end_labels(ax, ends: dict[str, tuple[float, float]], gap: float) -> None:
    """Direct labels at the line ends; lines that finish within 0.5 points share one label."""
    groups: list[list[str]] = []
    for key in sorted(ends, key=lambda k: ends[k][1]):
        if groups and abs(ends[key][1] - ends[groups[-1][-1]][1]) < 0.5:
            groups[-1].append(key)
        else:
            groups.append([key])
    placed = spread([ends[g[0]][1] for g in groups], gap)
    for group, y in zip(groups, placed):
        values = sorted(ends[k][1] for k in group)
        text = f"{values[0]:.1f}%" if len(group) == 1 else f"{values[0]:.1f}–{values[-1]:.1f}%"
        x = ends[group[0]][0]
        ax.annotate(text, (x, y), xytext=(x + 1.2, y), va="center", fontsize=9, color=INK)


def fig_accuracy() -> Path:
    """Precision and sensitivity against the share of lost phones, at 1% misrecorded lots."""
    rows = [r for r in read_csv("eval.csv") if float(r["misrecord"]) == 0.01]
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.6))
    # Sensitivity differences are a few points near the top, so that panel zooms in; precision
    # spans the full range and keeps a zero baseline.
    panels = (
        ("sensitivity", "Sensitivity: affected patients who are reached", (80, 101), 5, 1.1),
        ("precision", "Precision: alerts that reach an affected patient", (0, 104), 20, 5.5),
    )
    # Draw the combined line first and wider, so LOTUS stays visible where the two coincide.
    order = ["lotus_plus_conventional", "ndc_baseline", "lotus"]
    for ax, (metric, title, ylim, step, gap) in zip(axes, panels):
        ends = {}
        for key in order:
            label, color = METHODS[key]
            points = [r for r in rows if r["method"] == key]
            xs = [float(p["lost_key"]) * 100 for p in points]
            ys = [float(p[metric]) * 100 for p in points]
            wide = key == "lotus_plus_conventional"
            ax.plot(xs, ys, color=color, linewidth=6 if wide else 2, alpha=0.55 if wide else 1,
                    solid_capstyle="round", zorder=2 if wide else 3, label=label)
            ax.plot(xs, ys, "o", color=color, markersize=9 if wide else 7, markeredgecolor=SURFACE,
                    markeredgewidth=1.5, zorder=2 if wide else 3)
            ends[key] = (xs[-1], ys[-1])
        end_labels(ax, ends, gap)
        ax.set_title(title)
        ax.set_xlabel("Patients who lost their phone (%)")
        ax.set_xticks([0, 5, 10, 20])
        ax.set_xlim(-1, 25)
        ax.set_ylim(*ylim)
        ax.set_yticks(range(ylim[0], 101, step))
        ax.yaxis.set_major_formatter(PercentFormatter(decimals=0))
    handles, names = axes[0].get_legend_handles_labels()
    legend_order = [order.index(k) for k in ("lotus", "lotus_plus_conventional", "ndc_baseline")]
    fig.legend([handles[i] for i in legend_order], [names[i] for i in legend_order],
               loc="upper left", bbox_to_anchor=(0.01, 0.995), ncols=3, fontsize=9.5,
               handlelength=1.8, columnspacing=2.2)
    fig.text(0.01, 0.015, "10,000 synthetic patients · 30 lot recalls · 1% of dispenses scanned "
             "from a random shelf lot of the same drug · 80% of lost keys recovered by guardians",
             color=INK_MUTED, fontsize=8.5)
    fig.tight_layout(rect=(0, 0.04, 1, 0.92), w_pad=3)
    path = FIG / "accuracy.png"
    fig.savefig(path, dpi=180)
    plt.close(fig)
    return path


def fig_timing() -> Path:
    """Bars of red-team A2: share of dispenses pinned down, by pharmacy traffic and batching."""
    results = json.loads(REDTEAM.read_text())
    rows = next(r for r in results if r["id"] == "A2")["metrics"]["rows"]
    batches = sorted({r["batchSeconds"] for r in rows})
    rates = sorted({r["dispensesPerHour"] for r in rows})
    names = {0: "Submitted immediately", 900: "Batched every 15 min", 3600: "Batched hourly"}

    fig, ax = plt.subplots(figsize=(11, 4.4))
    width, gap = 0.24, 0.03
    for i, rate in enumerate(rates):
        values = [100 * next(r["shareUniquelyIdentified"] for r in rows
                             if r["batchSeconds"] == b and r["dispensesPerHour"] == rate)
                  for b in batches]
        xs = [j + (i - 1) * (width + gap) for j in range(len(batches))]
        ax.bar(xs, values, width=width, color=TRAFFIC[i], label=f"{rate} dispenses / hour")
        for x, v in zip(xs, values):
            ax.text(x, v + 1.8, f"{v:.0f}%", ha="center", va="bottom", fontsize=9, color=INK)
    ax.set_xticks(range(len(batches)), [names[b] for b in batches], fontsize=10, color=INK)
    ax.tick_params(axis="x", length=0, pad=8)
    ax.set_ylabel("Dispenses an observer can pin down")
    ax.set_ylim(0, 105)
    ax.yaxis.set_major_formatter(PercentFormatter(decimals=0))
    ax.set_title("Timing attack at the counter: batching shrinks what an observer can pin down")
    ax.legend(loc="upper right", title="Pharmacy traffic", title_fontsize=9, fontsize=9,
              alignment="left")
    fig.text(0.01, 0.015, "400 simulated opening days per bar · observer matches the counter visit "
             "to dispense transactions committed within ±30 s", color=INK_MUTED, fontsize=8.5)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    path = FIG / "timing_attack.png"
    fig.savefig(path, dpi=180)
    plt.close(fig)
    return path


def main() -> None:
    FIG.mkdir(parents=True, exist_ok=True)
    for path in (fig_accuracy(), fig_timing()):
        print(f"wrote {path.relative_to(REPO)}")


if __name__ == "__main__":
    main()
