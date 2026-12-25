import { orderEvents } from "@/http/order-events";
import { userRoute } from "@/http/handler";

/** Longer than one stream lasts, so the host never cuts it off. */
export const maxDuration = 300;

export const GET = userRoute(
  async ({ request, db, userId }) =>
    new Response(orderEvents(db, userId, request.signal), {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    }),
);
