"use client";

import { useState } from "react";
import { Bill, BillLines, BillTotal } from "./bill";

const ITEMS = [{ dish_id: "D2114", name: "Mysore Masala Dosa", quantity: 1, line_total: 272 }];
const IDEAS = ["Yes, but make it two", "Haan, kar do", "Yes?", "हाँ जी"];

/** Try any reply. The answer comes from the check that guards real orders. */
export function YesDemo() {
  const [reply, setReply] = useState(IDEAS[0]);
  const [isYes, setIsYes] = useState(false);

  const read = async (text: string) => {
    setReply(text);
    // Loaded on first use, because most visitors only read this page.
    const { isClearYes } = await import("@/agent/gate");
    setIsYes(isClearYes(text));
  };

  return (
    <div className="grid w-full max-w-md gap-4 justify-self-center">
      <Bill
        tone={isYes ? "placed" : "draft"}
        title="Sweet Corner 85"
        status={isYes ? "Order placed." : "Draft bill. Nothing is ordered yet."}
      >
        <BillLines items={ITEMS} />
        <BillTotal total={272} />
      </Bill>
      <label className="grid gap-1.5 text-sm font-medium">
        Type any reply to this bill
        <input
          value={reply}
          maxLength={80}
          onChange={(event) => read(event.target.value)}
          className="field bg-pane text-lg"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {IDEAS.map((idea) => (
          <button
            key={idea}
            type="button"
            className="button-tonal min-h-10 px-4"
            onClick={() => read(idea)}
          >
            {idea}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="min-h-12">
        {isYes
          ? "That is a clear yes, so the order is placed."
          : "That isn't a clear yes, so nothing is ordered. Genie makes your change or asks again."}
      </p>
    </div>
  );
}
