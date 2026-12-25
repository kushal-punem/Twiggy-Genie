import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type Cart } from "./api";

/** The cart as the server has it. It reloads whenever `trigger` changes or refresh() is called. */
export function useCart(trigger: number, onLoggedOut: () => void) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [round, setRound] = useState(0);
  const refresh = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    // A slow answer must not replace a newer one.
    let outdated = false;
    api<Cart>("/api/cart").then(
      (next) => {
        if (!outdated) setCart(next);
      },
      (error) => {
        if (!outdated && error instanceof ApiError && error.status === 401) onLoggedOut();
      },
    );
    return () => {
      outdated = true;
    };
  }, [trigger, round, onLoggedOut]);

  return { cart, setCart, refresh };
}
