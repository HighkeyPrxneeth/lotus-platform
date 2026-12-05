// The first gallery section: the design tokens themselves (colors, type sizes, corner radii and
// typefaces), drawn from the live CSS variables so they always match the theme.
import { GroupTitle } from "./Specimen";

const colorGroups: { title: string; tokens: string[] }[] = [
  {
    title: "Surfaces",
    tokens: ["bg", "surface", "surface-2", "surface-3", "border", "border-strong"],
  },
  { title: "Text", tokens: ["fg", "fg-muted", "fg-subtle"] },
  { title: "Accent", tokens: ["accent", "accent-hover", "accent-soft", "accent-text"] },
  {
    title: "Semantic",
    tokens: [
      "success",
      "success-soft",
      "warning",
      "warning-soft",
      "danger",
      "danger-soft",
      "info",
      "info-soft",
    ],
  },
];

/** Each Tailwind text size, its pixel size, and what it is used for. */
const typeScale = [
  { token: "text-xs", size: "12px", use: "Captions, badges" },
  { token: "text-sm", size: "13px", use: "Labels, secondary text" },
  { token: "text-base", size: "14px", use: "UI body text" },
  { token: "text-lg", size: "16px", use: "Card titles, phone inputs" },
  { token: "text-xl", size: "20px", use: "Section headings" },
  { token: "text-2xl", size: "24px", use: "Page titles" },
  { token: "text-3xl", size: "32px", use: "Public page headings" },
];

export function Foundations() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <GroupTitle id="foundations">Foundations</GroupTitle>
      <ColorSwatches />
      <TypeScale />
      <div className="grid gap-6 sm:grid-cols-2">
        <Radii />
        <Typefaces />
      </div>
    </div>
  );
}

function ColorSwatches() {
  return (
    <div className="grid gap-6">
      {colorGroups.map((group) => (
        <div key={group.title}>
          <h3 className="text-base font-semibold text-fg">{group.title}</h3>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {group.tokens.map((token) => (
              <li key={token} className="min-w-0">
                <div
                  className="h-12 rounded-md border border-border"
                  style={{ background: `var(--${token})` }}
                  aria-hidden
                />
                <code className="mt-1.5 block truncate font-mono text-xs text-fg-muted">
                  --{token}
                </code>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Each size is shown on the same sample text, so the steps are easy to compare. */
function TypeScale() {
  return (
    <div>
      <h3 className="text-base font-semibold text-fg">Type scale</h3>
      <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
        {typeScale.map((step) => (
          <li key={step.token} className="flex items-baseline gap-4 px-4 py-3">
            <code className="w-20 shrink-0 font-mono text-xs text-fg-subtle">{step.size}</code>
            <span className={`${step.token} min-w-0 flex-1 truncate font-medium text-fg`}>
              Lot A24117 accepted
            </span>
            <span className="hidden text-sm text-fg-subtle sm:inline">{step.use}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Radii() {
  return (
    <div>
      <h3 className="text-base font-semibold text-fg">Radii</h3>
      <div className="mt-3 flex gap-4">
        {[
          ["rounded-sm", "6"],
          ["rounded-md", "8 · controls"],
          ["rounded-lg", "12 · cards"],
          ["rounded-xl", "16"],
        ].map(([radius, label]) => (
          <div key={radius} className="text-center">
            <div className={`size-14 border border-border-strong bg-surface-2 ${radius}`} />
            <span className="mt-1.5 block text-xs text-fg-subtle">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Typefaces() {
  return (
    <div>
      <h3 className="text-base font-semibold text-fg">Typefaces</h3>
      <p className="mt-3 text-xl text-fg">Inter Variable: interface text</p>
      <p className="mt-1 font-mono text-base text-fg">JetBrains Mono: 0x8f3a…b21c</p>
      <p className="mt-2 text-sm text-fg-subtle">
        Monospace is only for hashes, tx ids, lot codes and commitments.
      </p>
    </div>
  );
}
