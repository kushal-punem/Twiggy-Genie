import type { ReactNode } from "react";
import { formatRupees } from "@/domain/money";

const TONE = {
  draft: "border border-outline-variant bg-pane",
  placed: "bg-primary-container text-on-primary-container",
  old: "border border-outline-variant text-muted",
};

type BillProps = {
  tone: keyof typeof TONE;
  title: string;
  status: ReactNode;
  children?: ReactNode;
};

/** A bill as a Material card. Outlined means a draft, filled means the order is placed. */
export function Bill({ tone, title, status, children }: BillProps) {
  return (
    <article
      className={`w-full max-w-md rounded-2xl p-4 transition-colors duration-300 ${TONE[tone]}`}
    >
      <h3 className="text-base font-medium">{title}</h3>
      <p aria-live={tone === "placed" ? "polite" : undefined} className="text-sm">
        {status}
      </p>
      {children && <div className="mt-3 border-t border-current/20 pt-3">{children}</div>}
    </article>
  );
}

type Item = { dish_id: string; name: string; quantity: number; line_total: number };

export function BillLines({ items }: { items: Item[] }) {
  return (
    <ul className="grid gap-1">
      {items.map((item) => (
        <li key={item.dish_id} className="grid grid-cols-[1.5rem_1fr_auto] gap-2 tabular-nums">
          <span className="font-medium">
            {item.quantity}
            <span className="sr-only"> ×</span>
          </span>
          <span>{item.name}</span>
          <span className="font-medium">{formatRupees(item.line_total)}</span>
        </li>
      ))}
    </ul>
  );
}

export function BillTotal({ total }: { total: number }) {
  return (
    <p className="mt-3 flex justify-between border-t border-current/20 pt-3 text-base font-medium tabular-nums">
      <span>Total</span>
      <span>{formatRupees(total)}</span>
    </p>
  );
}
