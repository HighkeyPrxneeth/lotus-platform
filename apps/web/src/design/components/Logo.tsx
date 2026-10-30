import { cn } from "../cn";

/** The LOTUS mark: three petals rising from a single base line, drawn as hairline strokes. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-accent text-accent-fg",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[70%]">
        <path
          d="M12 4.5c2.3 2.4 2.9 6.6 0 11-2.9-4.4-2.3-8.6 0-11Z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M5 9.5c3.1.2 6 2.4 7 6-3.8.7-6.6-1.6-7-6Zm14 0c-3.1.2-6 2.4-7 6 3.8.7 6.6-1.6 7-6Z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path d="M6.5 19h11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Logo({ className, caption }: { className?: string; caption?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[-0.01em] text-fg">LOTUS</span>
      {caption && <span className="hidden text-sm text-fg-subtle sm:inline">{caption}</span>}
    </span>
  );
}
