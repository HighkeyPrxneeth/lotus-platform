import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemeChoice } from "../theme";
import { cn } from "../cn";
import { IconButton } from "./IconButton";

const order: ThemeChoice[] = ["light", "dark", "system"];
const labels: Record<ThemeChoice, string> = { light: "Light", dark: "Dark", system: "System" };
const icons = {
  light: <Sun aria-hidden />,
  dark: <Moon aria-hidden />,
  system: <Monitor aria-hidden />,
};

/**
 * Switches between light and dark from whatever is showing now. "System" stays available in the
 * account menu, the command palette and <ThemeSegmented>.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, setChoice } = useTheme();
  const next = resolved === "dark" ? "light" : "dark";
  return (
    <IconButton
      className={className}
      label={`Switch to ${next} theme`}
      icon={resolved === "dark" ? <Moon aria-hidden /> : <Sun aria-hidden />}
      onClick={() => setChoice(next)}
    />
  );
}

/** Explicit three-way theme picker for settings screens. */
export function ThemeSegmented({ className }: { className?: string }) {
  const { choice, setChoice } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={cn("inline-flex rounded-md border border-border bg-surface-2 p-0.5", className)}
    >
      {order.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={choice === option}
          onClick={() => setChoice(option)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-sm font-medium text-fg-muted transition-colors [&_svg]:size-3.5",
            choice === option ? "bg-surface text-fg shadow-sm" : "hover:text-fg",
          )}
        >
          {icons[option]}
          {labels[option]}
        </button>
      ))}
    </div>
  );
}
