// The design gallery at /design: every design token and component of the app on one page, for
// people building screens. It can show the gallery in the current theme, light, dark, or both.
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Logo, ThemeToggle, cn } from "@/design";
import { ControlsGallery } from "./ControlsGallery";
import { DataGallery } from "./DataGallery";
import { FeedbackGallery } from "./FeedbackGallery";
import { Foundations } from "./Foundations";
import { OverlaysGallery } from "./OverlaysGallery";

type View = "current" | "light" | "dark" | "both";

const viewOptions: { value: View; label: string }[] = [
  { value: "current", label: "Current theme" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "both", label: "Side by side" },
];

/** Section links at the top of the page: [element id, label]. */
const sectionLinks = [
  ["foundations", "Foundations"],
  ["controls", "Controls"],
  ["data", "Data display"],
  ["overlays", "Overlays"],
  ["feedback", "Feedback & media"],
];

/** Every gallery section, in page order. */
function Gallery() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-16">
      <Foundations />
      <ControlsGallery />
      <DataGallery />
      <OverlaysGallery />
      <FeedbackGallery />
    </div>
  );
}

/** Living reference for the design system: tokens and every component, in either or both themes. */
export default function DesignPage() {
  const [view, setView] = useState<View>("current");

  return (
    <div className="min-h-dvh bg-bg">
      <DesignHeader view={view} onViewChange={setView} />

      <div className="mx-auto max-w-[1400px] px-4 pt-10 pb-24 sm:px-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-fg-subtle hover:text-fg"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back to LOTUS
        </Link>
        <h1 className="mt-4 text-3xl font-bold tracking-[-0.025em] text-fg">LOTUS design system</h1>
        <p className="mt-2 max-w-2xl text-lg text-fg-muted">
          Tokens and components for every LOTUS screen. Import from{" "}
          <code className="font-mono text-base">@/design</code>; tokens live in{" "}
          <code className="font-mono text-base">src/design/tokens.css</code>.
        </p>
        <nav aria-label="Gallery sections" className="mt-6 flex flex-wrap gap-2">
          {sectionLinks.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-full border border-border bg-surface px-3 py-1 text-sm text-fg-muted hover:border-border-strong hover:text-fg"
            >
              {label}
            </a>
          ))}
        </nav>

        {/* A data-theme attribute on a wrapper makes everything inside it use that theme. */}
        <div className="mt-12">
          {view === "current" && <Gallery />}
          {(view === "light" || view === "dark") && (
            <div data-theme={view} className="rounded-xl border border-border bg-bg p-4 sm:p-8">
              <Gallery />
            </div>
          )}
          {view === "both" && (
            <div className="grid gap-6 xl:grid-cols-2">
              {(["light", "dark"] as const).map((theme) => (
                <div
                  key={theme}
                  data-theme={theme}
                  className="min-w-0 rounded-xl border border-border bg-bg p-4 sm:p-6"
                >
                  <p className="mb-8 font-mono text-xs text-fg-subtle">data-theme="{theme}"</p>
                  <Gallery />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The sticky top bar: logo, the preview theme picker (wide screens only) and the theme toggle. */
function DesignHeader({ view, onViewChange }: { view: View; onViewChange: (view: View) => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-4 px-4 sm:px-6">
        <Link to="/" aria-label="LOTUS home" className="rounded-md">
          <Logo />
        </Link>
        <span className="hidden text-sm text-fg-subtle sm:inline">Design system</span>
        <div className="ml-auto flex items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Preview theme"
            className="hidden rounded-md border border-border bg-surface-2 p-0.5 md:inline-flex"
          >
            {viewOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={view === option.value}
                onClick={() => onViewChange(option.value)}
                className={cn(
                  "h-7 rounded-[6px] px-2.5 text-sm font-medium text-fg-muted transition-colors",
                  view === option.value ? "bg-surface text-fg shadow-sm" : "hover:text-fg",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
