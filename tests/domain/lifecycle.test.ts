import { describe, expect, it } from "vitest";
import { canCancel, ORDER_STAGES, orderProgress, orderSpeed } from "@/domain/lifecycle";

const placedAt = new Date("2026-12-24T12:00:00Z");
const order = { placedAt, etaMinutes: 40, cancelledAt: null };
const after = (minutes: number) => new Date(placedAt.getTime() + minutes * 60_000);

describe("orderProgress", () => {
  it.each([
    [0, "PLACED"],
    [1.9, "PLACED"],
    [2, "ACCEPTED"],
    [6, "PREPARING"],
    [24, "OUT_FOR_DELIVERY"],
    [39.9, "OUT_FOR_DELIVERY"],
    [40, "DELIVERED"],
    [5000, "DELIVERED"],
  ])("after %d of 40 minutes is %s", (minutes, status) => {
    expect(orderProgress(order, after(minutes), 1).status).toBe(status);
  });

  it("passes through all five stages in order and never goes back", () => {
    const seen = Array.from(
      { length: 401 },
      (_, i) => orderProgress(order, after(i / 10), 1).status,
    );
    expect([...new Set(seen)]).toEqual(ORDER_STAGES);
    expect(seen).toEqual([...seen].sort((a, b) => stage(a) - stage(b)));
  });

  it("counts down to zero, and faster when sped up", () => {
    expect(orderProgress(order, after(0), 1).remainingMinutes).toBe(40);
    expect(orderProgress(order, after(10), 1).remainingMinutes).toBe(30);
    expect(orderProgress(order, after(99), 1).remainingMinutes).toBe(0);
    expect(orderProgress(order, after(4), 10)).toMatchObject({
      status: "DELIVERED",
      remainingMinutes: 0,
    });
  });

  it("stays cancelled, showing only the stages reached before that", () => {
    const cancelled = { ...order, cancelledAt: after(3) };
    const { status, timeline } = orderProgress(cancelled, after(500), 1);
    expect(status).toBe("CANCELLED");
    expect(timeline.map((s) => s.status)).toEqual(["PLACED", "ACCEPTED", "CANCELLED"]);
  });

  it("still counts as placed if a server clock is slightly behind", () => {
    expect(orderProgress(order, after(-1), 1).status).toBe("PLACED");
  });
});

describe("canCancel and orderSpeed", () => {
  it("allows cancelling only before preparation", () => {
    expect(ORDER_STAGES.filter(canCancel)).toEqual(["PLACED", "ACCEPTED"]);
    expect(canCancel("CANCELLED")).toBe(false);
  });

  it.each([
    [undefined, 1],
    ["", 1],
    ["10", 10],
    ["0", 1],
    ["-5", 1],
    ["fast", 1],
  ])("reads a speed of %j as %d", (value, expected) => {
    expect(orderSpeed(value)).toBe(expected);
  });
});

const stage = (status: string) => (ORDER_STAGES as readonly string[]).indexOf(status);
