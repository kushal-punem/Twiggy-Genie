"use client";

import { useState } from "react";
import { api, messageOf, type Order } from "./api";
import { Bill, BillLines, BillTotal } from "./bill";
import { statusLabel } from "./trace";

const stageLabel = (status: string) =>
  status === "OUT_FOR_DELIVERY" ? "On the way" : statusLabel(status);

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** An order with its live progress. */
export function OrderCard({ order, onChange }: { order: Order; onChange: () => void }) {
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = order.status !== "DELIVERED" && order.status !== "CANCELLED";

  const cancel = async () => {
    if (!window.confirm(`Cancel your order from ${order.restaurant.name}?`)) return;
    setCancelling(true);
    setError(null);
    try {
      await api(`/api/orders/${order.order_id}/cancel`, "POST");
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      // Refresh either way: a refusal means the order has moved on.
      onChange();
      setCancelling(false);
    }
  };

  const left = order.remaining_minutes ? `about ${order.remaining_minutes} min left` : "any moment";
  return (
    <Bill
      tone={order.status === "CANCELLED" ? "old" : "placed"}
      title={order.restaurant.name}
      status={`${stageLabel(order.status)}${active ? `, ${left}` : ""}`}
    >
      {order.status !== "CANCELLED" && (
        <ol className="mb-3 grid grid-cols-5 gap-1 text-[0.6875rem] leading-4">
          {order.timeline.map((step) => (
            <li
              key={step.status}
              className={`border-t-4 pt-1 ${step.reached ? "border-primary font-medium" : "border-primary/25"}`}
            >
              {stageLabel(step.status)}
              {step.reached && <span className="block font-normal">{clock(step.at)}</span>}
            </li>
          ))}
        </ol>
      )}
      <BillLines items={order.items} />
      <BillTotal total={order.total} />
      {order.can_cancel && (
        <button className="button-outlined mt-3" disabled={cancelling} onClick={cancel}>
          {cancelling ? "Cancelling…" : "Cancel order"}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-error">
          {error}
        </p>
      )}
    </Bill>
  );
}
