/** The recall classification picker (Class I, II or III) in the "Issue a recall" sheet. */
import { cn } from "@/design";
import type { RecallClass } from "@/lib/api/types";
import { recallClassDescriptions, recallClassNames } from "@/lib/roles";

/** Class I is the most serious, Class III the least. */
const CLASSES = [1, 2, 3] as const;

/** Three radio cards: the class is a decision worth reading, not a dropdown default. */
export function ClassPicker({
  value,
  onChange,
  error,
}: {
  value: RecallClass | undefined;
  onChange: (value: RecallClass) => void;
  error?: string;
}) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-fg">
        Classification
        <span className="ml-0.5 text-fg-subtle" aria-hidden>
          *
        </span>
      </legend>
      <div className="grid gap-2">
        {CLASSES.map((classification) => (
          <label
            key={classification}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-md border border-border-strong px-3 py-2",
              "transition-colors duration-150 ease-out hover:bg-surface-2",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
              value === classification && "border-accent bg-accent-soft hover:bg-accent-soft",
            )}
          >
            <input
              type="radio"
              name="recall-class"
              className="mt-1 accent-[var(--accent)]"
              checked={value === classification}
              onChange={() => onChange(classification)}
            />
            <span className="min-w-0">
              <span className="block font-medium text-fg">{recallClassNames[classification]}</span>
              <span className="block text-sm text-fg-muted">
                {recallClassDescriptions[classification]}
              </span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
    </fieldset>
  );
}
