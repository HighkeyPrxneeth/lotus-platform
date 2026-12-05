// The LOTUS logo: the lotus mark on its own, and the mark with the LOTUS wordmark.
import { cn } from "../cn";

/** One petal, pointing up from its base at (32, 46) in a 64-unit box. */
const PETAL = "M32 46C21 40 21.5 24 32 13c10.5 11 11 27 0 33Z";

/** Outer, middle and center petals, back to front; each pair mirrors around the base. */
const PETALS = [
  { fill: "#7fd3c7", transform: "rotate(-62 32 46) translate(0 3) scale(1 .86)" },
  { fill: "#7fd3c7", transform: "rotate(62 32 46) translate(0 3) scale(1 .86)" },
  { fill: "#c4eee7", transform: "rotate(-31 32 46) translate(0 1.5) scale(1 .94)" },
  { fill: "#c4eee7", transform: "rotate(31 32 46) translate(0 1.5) scale(1 .94)" },
  { fill: "#ffffff", transform: undefined },
];

/**
 * The LOTUS mark: a five-petal lotus on a waterline, on a deep teal tile. The tile's gradient is
 * CSS rather than an SVG gradient, so the mark can appear any number of times without id clashes.
 * public/favicon.svg and the app icons are drawn from the same shapes.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 overflow-hidden rounded-[23%] bg-[linear-gradient(135deg,#15a091,#0a5c55)] shadow-xs",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 64 64" className="size-full">
        <g stroke="#0e6d66" strokeWidth="2.6" strokeLinejoin="round">
          {PETALS.map(({ fill, transform }, index) => (
            <path key={index} d={PETAL} fill={fill} transform={transform} />
          ))}
        </g>
        <path
          d="M17 51.6c4.9 1.6 9.9 2.4 15 2.4s10.1-.8 15-2.4"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

/** The mark followed by the word LOTUS, for headers. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[15px] font-bold tracking-[0.06em] text-fg">LOTUS</span>
    </span>
  );
}
