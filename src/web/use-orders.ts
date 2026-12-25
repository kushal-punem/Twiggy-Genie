import { useCallback, useEffect, useState } from "react";
import type { Order } from "./api";

/** Recent orders, kept current by the server. Call follow() when an order may have changed. */
export function useOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [round, setRound] = useState(0);

  const follow = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    const events = new EventSource("/api/orders/events");
    events.addEventListener("orders", ({ data }) => setOrders(JSON.parse(data) as Order[]));
    // Nothing is on its way. Without this the browser would keep reconnecting.
    events.addEventListener("done", () => events.close());
    return () => events.close();
  }, [round]);

  return { orders, follow };
}
