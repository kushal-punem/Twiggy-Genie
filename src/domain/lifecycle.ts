export const ORDER_STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];
export type OrderStatus = OrderStage | "CANCELLED";

/** When each stage starts, as a share of the delivery time. */
const STARTS_AT: Record<OrderStage, number> = {
  PLACED: 0,
  ACCEPTED: 0.05,
  PREPARING: 0.15,
  OUT_FOR_DELIVERY: 0.6,
  DELIVERED: 1,
};

type OrderTimes = { placedAt: Date; etaMinutes: number; cancelledAt: Date | null };

/** ORDER_SPEED=10 makes a 30-minute delivery take 3 minutes, for demos. */
export function orderSpeed(value = process.env.ORDER_SPEED) {
  const speed = Number(value || 1);
  return Number.isFinite(speed) && speed > 0 ? speed : 1;
}

/**
 * Works out an order's progress from its times alone. Nothing runs in the background,
 * so the simulator survives restarts and gives the same answer on every server.
 */
export function orderProgress(order: OrderTimes, now = new Date(), speed = orderSpeed()) {
  const durationMs = (order.etaMinutes * 60_000) / speed;
  const end = order.cancelledAt ?? now;
  const timeline: { status: OrderStatus; at: Date; reached: boolean }[] = ORDER_STAGES.map(
    (stage) => {
      const at = new Date(order.placedAt.getTime() + STARTS_AT[stage] * durationMs);
      return { status: stage, at, reached: stage === "PLACED" || at <= end };
    },
  );

  if (order.cancelledAt) {
    const reached = timeline.filter((step) => step.reached);
    return {
      status: "CANCELLED" as OrderStatus,
      timeline: [...reached, { status: "CANCELLED", at: order.cancelledAt, reached: true }],
      remainingMinutes: null,
    };
  }
  const status = timeline.findLast((step) => step.reached)!.status;
  const msLeft = order.placedAt.getTime() + durationMs - now.getTime();
  return { status, timeline, remainingMinutes: Math.max(0, Math.ceil(msLeft / 60_000)) };
}

export function canCancel(status: OrderStatus) {
  return status === "PLACED" || status === "ACCEPTED";
}
