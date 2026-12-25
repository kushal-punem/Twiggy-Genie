import { setTimeout as sleep } from "node:timers/promises";
import { type Db } from "../db/client";
import { listOrders } from "../domain/orders";

const RECENT = 10;
const isActive = ({ status }: { status: string }) =>
  status !== "DELIVERED" && status !== "CANCELLED";

/**
 * The user's recent orders as server-sent events: once at the start, then on every change,
 * wherever it was made. Sends "done" when nothing is on its way. Before the host's time limit
 * it just ends, and the browser reconnects by itself.
 */
export function orderEvents(
  db: Db,
  userId: string,
  signal: AbortSignal,
  { everyMs = 5_000, forMs = 240_000 } = {},
) {
  const encoder = new TextEncoder();
  const stopped = new AbortController();
  const ended = AbortSignal.any([signal, stopped.signal]);

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(`${text}\n\n`));
      const endAt = Date.now() + forMs;
      let last = "";
      try {
        while (!ended.aborted && Date.now() < endAt) {
          const { orders } = await listOrders(db, userId, { limit: RECENT, offset: 0 });
          if (ended.aborted) break;
          const data = JSON.stringify(orders);
          // The comment keeps proxies from closing a quiet connection.
          send(data === last ? ": still here" : `event: orders\ndata: ${data}`);
          last = data;
          if (!orders.some(isActive)) {
            send("event: done\ndata: {}");
            break;
          }
          await sleep(everyMs, undefined, { signal: ended });
        }
      } catch (error) {
        if (!ended.aborted) console.error("Order events failed:", error);
      }
      if (!stopped.signal.aborted) controller.close();
    },
    cancel: () => stopped.abort(),
  });
}
