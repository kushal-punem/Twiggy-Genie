/** A leaf that is also a speech bubble. The words beside it carry the name. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={`shrink-0 ${className}`}>
      <path
        className="fill-leaf"
        d="M3 29V15A12 12 0 0 1 15 3h2a12 12 0 0 1 12 12v2a12 12 0 0 1-12 12z"
      />
      <path
        className="stroke-turmeric"
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
        d="M7 25 22 10M12.5 19.5v-7M12.5 19.5h7"
      />
    </svg>
  );
}

/** On the narrowest phones only the leaf shows, so the buttons beside it fit. */
export function Logo() {
  return (
    <span className="flex items-center gap-2 text-xl font-bold whitespace-nowrap [font-stretch:88%]">
      <LogoMark />
      <span className="max-[24rem]:sr-only">Twiggy Genie</span>
    </span>
  );
}
