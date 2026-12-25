"use client";

import { type ReactNode, useState } from "react";
import { MAX_QUANTITY } from "@/domain/constants";
import { formatRupees } from "@/domain/money";
import { api, type Cart, messageOf } from "./api";
import { Icon } from "./icon";
import { Bill, BillTotal } from "./bill";

type Props = {
  cart: Cart | null;
  busy: boolean;
  onChange: (cart: Cart) => void;
  onReview: () => void;
};

export function CartPanel({ cart, busy, onChange, onReview }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setQuantity = async (dish_id: string, quantity: number) => {
    setSaving(true);
    setError(null);
    try {
      onChange(await api<Cart>("/api/cart/items", "POST", { dish_id, quantity, mode: "set" }));
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setSaving(false);
    }
  };

  const isEmpty = !cart || cart.items.length === 0;
  const status = !cart
    ? "Loading…"
    : isEmpty
      ? "Empty. Tell Genie what you feel like eating."
      : `${cart.restaurant?.name}${cart.eta_minutes === null ? "" : `, about ${cart.eta_minutes} min`}`;

  return (
    <section aria-label="Your cart" className="w-full max-w-md">
      <Bill tone="draft" title="Your cart" status={status}>
        {cart && !isEmpty && (
          <>
            <ul className="grid gap-3">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  <span className="">
                    {item.name}
                    <span className="block text-sm">
                      {formatRupees(item.unit_price)} each, spice {item.spice_level} of 5
                    </span>
                  </span>
                  <span className="font-medium tabular-nums">{formatRupees(item.line_total)}</span>
                  <span className="flex items-center gap-1">
                    <Quantity
                      label={item.quantity === 1 ? `Remove ${item.name}` : `One less ${item.name}`}
                      disabled={saving || busy}
                      onClick={() => setQuantity(item.dish_id, item.quantity - 1)}
                    >
                      <Icon name="remove" className="size-5" />
                    </Quantity>
                    <span className="w-8 text-center font-medium tabular-nums">
                      {item.quantity}
                    </span>
                    <Quantity
                      label={`One more ${item.name}`}
                      disabled={saving || busy || item.quantity >= MAX_QUANTITY}
                      onClick={() => setQuantity(item.dish_id, item.quantity + 1)}
                    >
                      <Icon name="add" className="size-5" />
                    </Quantity>
                  </span>
                </li>
              ))}
            </ul>
            <BillTotal total={cart.total} />
            {cart.warnings.map(({ code, message }, index) => (
              <p
                key={`${code}${index}`}
                className="mt-2 rounded-lg bg-tertiary-container px-3 py-2 text-sm text-on-tertiary-container"
              >
                {message}
              </p>
            ))}
            <button
              className="button-filled mt-3 w-full"
              disabled={saving || busy}
              onClick={onReview}
            >
              Review order
            </button>
          </>
        )}
      </Bill>
      {error && (
        <p role="alert" className="mt-2 text-error">
          {error}
        </p>
      )}
    </section>
  );
}

type QuantityProps = {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
};

function Quantity({ label, ...rest }: QuantityProps) {
  return (
    <button
      aria-label={label}
      className="grid size-10 cursor-pointer place-items-center rounded-full bg-secondary-container text-on-secondary-container disabled:cursor-not-allowed disabled:opacity-40"
      {...rest}
    />
  );
}
