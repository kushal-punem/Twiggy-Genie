import { useId } from "react";

const VEINS = Array.from({ length: 21 }, (_, i) => 60 + i * 44);

/** A banana leaf, the plate this page is served on. Decoration only. */
export function Leaf({ className }: { className?: string }) {
  const outline = useId();
  return (
    <svg viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden className={className}>
      <clipPath id={outline}>
        <path d="M0 300C60 90 260 12 560 10c250-2 400 110 440 290-40 180-190 292-440 290C260 588 60 510 0 300z" />
      </clipPath>
      <g clipPath={`url(#${outline})`}>
        <rect width="1000" height="600" className="fill-leaf" />
        <g fill="none" className="stroke-leaf-vein" strokeWidth="1.5" opacity="0.55">
          {VEINS.map((x) => (
            <path
              key={x}
              pathLength={1}
              className="vein"
              d={`M${x} 300q30-160 120-300M${x} 300q30 160 120 300`}
            />
          ))}
        </g>
        <path d="M0 300H1000" className="stroke-leaf-vein" strokeWidth="7" />
      </g>
    </svg>
  );
}
