"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart } from "ai";
import { useEffect, useState } from "react";
import type { GenieMessage } from "@/agent/genie";
import { api, type Profile } from "./api";
import { CartPanel } from "./cart-panel";
import { changeUser } from "./change-user";
import { Chat } from "./chat";
import { ConnectDialog } from "./connect-dialog";
import { Logo } from "./logo";
import { OrderCard } from "./order-card";
import { ProfileDialog } from "./profile-dialog";
import { ThemeToggle } from "./theme-toggle";
import { useCart } from "./use-cart";
import { useOrders } from "./use-orders";

/** Sends only the new words. The server keeps the history, because the turn gate relies on it. */
const transport = new DefaultChatTransport<GenieMessage>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages }) => ({
    body: {
      message: messages
        .at(-1)
        ?.parts.map((part) => (part.type === "text" ? part.text : ""))
        .join(""),
    },
  }),
});

const RECHECK_MS = 3_000;
const RECHECKS = 10;

const finishedTools = (messages: GenieMessage[]) =>
  messages
    .flatMap(({ parts }) => parts)
    .filter((p) => isToolUIPart(p) && p.state === "output-available").length;

type Props = {
  initialProfile: Profile;
  initialMessages: GenieMessage[];
  onLoggedOut: () => void;
};

export function Workspace({ initialProfile, initialMessages, onLoggedOut }: Props) {
  const [profile, setProfile] = useState(initialProfile);
  const [dialog, setDialog] = useState<"profile" | "connect" | null>(null);
  const [showSide, setShowSide] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // The page was reloaded while Genie was still replying.
  const [catchingUp, setCatchingUp] = useState(initialMessages.at(-1)?.role === "user");
  const { orders, follow } = useOrders();
  const chat = useChat<GenieMessage>({ messages: initialMessages, transport });
  const { messages, setMessages, sendMessage, status } = chat;
  const busy = status === "submitted" || status === "streaming" || catchingUp;

  // The cart and orders follow every step Genie finishes, not just the end of the reply.
  const { cart, setCart, refresh } = useCart(finishedTools(messages), onLoggedOut);
  const orderSteps = messages
    .flatMap(({ parts }) => parts)
    .filter(
      (part) =>
        isToolUIPart(part) &&
        part.state === "output-available" &&
        (part.type === "tool-place_order" || part.type === "tool-cancel_order"),
    ).length;
  const [followedSteps, setFollowedSteps] = useState(orderSteps);
  if (followedSteps !== orderSteps) {
    setFollowedSteps(orderSteps);
    follow();
  }

  // Another app, such as Claude, may have changed the cart or placed an order meanwhile.
  useEffect(() => {
    const onFocus = () => {
      refresh();
      follow();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh, follow]);

  useEffect(() => {
    if (!catchingUp) return;
    let checks = 0;
    const timer = setInterval(async () => {
      checks += 1;
      const saved = await api<{ messages: GenieMessage[] }>("/api/chat").catch(() => null);
      const replied = saved?.messages.at(-1)?.role === "assistant";
      if (replied) setMessages(saved.messages);
      if (replied || checks >= RECHECKS) {
        clearInterval(timer);
        setCatchingUp(false);
      }
    }, RECHECK_MS);
    return () => clearInterval(timer);
  }, [catchingUp, setMessages]);

  const send = (text: string) => {
    setShowSide(false);
    void sendMessage({ text });
  };
  const newChat = async () => {
    try {
      await api("/api/chat", "DELETE");
      chat.clearError();
      setMessages([]);
      setNotice(null);
    } catch {
      setNotice("Couldn't start a new chat. Please try again.");
    }
  };
  const logOut = async () => {
    setDialog(null);
    try {
      await api("/api/auth/logout", "POST");
      changeUser("/");
    } catch {
      setNotice("Couldn't log you out. Please try again.");
    }
  };

  const count = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const warning = notice ?? profile.warning;
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-1 px-4 py-2 sm:px-6">
        <h1 className="mr-auto max-sm:min-[24rem]:[&_svg]:hidden">
          <Logo />
        </h1>
        <button
          className="button-text max-sm:px-2 lg:hidden"
          aria-pressed={showSide}
          onClick={() => setShowSide(!showSide)}
        >
          {showSide ? "Chat" : `Cart (${count})`}
        </button>
        <button
          className="button-text max-sm:px-2"
          disabled={busy || messages.length === 0}
          onClick={newChat}
        >
          New chat
        </button>
        <button className="button-text max-sm:hidden" onClick={() => setDialog("connect")}>
          Connect
        </button>
        <button className="button-text max-sm:px-2" onClick={() => setDialog("profile")}>
          Profile
        </button>
        <ThemeToggle />
      </header>
      {warning && (
        <p
          role="alert"
          className="mx-4 mb-2 rounded-xl bg-tertiary-container px-4 py-3 text-sm text-on-tertiary-container sm:mx-6"
        >
          {warning}
        </p>
      )}
      <main className="flex min-h-0 flex-1 lg:gap-2 lg:pr-6 lg:pb-6">
        <div
          className={`min-h-0 min-w-0 flex-1 overflow-hidden rounded-t-[28px] bg-pane lg:flex lg:rounded-[28px] ${showSide ? "hidden" : "flex"}`}
        >
          <Chat chat={chat} busy={busy} orders={orders} onSend={send} onOrderChange={follow} />
        </div>
        <aside
          aria-label="Cart and orders"
          className={`min-h-0 w-full content-start justify-items-center gap-4 overflow-y-auto px-4 pb-6 sm:px-6 lg:order-first lg:grid lg:w-96 lg:pr-4 ${showSide ? "grid" : "hidden"}`}
        >
          <CartPanel
            cart={cart}
            busy={busy}
            onChange={(next) => {
              setCart(next);
              refresh();
            }}
            onReview={() => send("Preview my order, please")}
          />
          {orders.length > 0 && (
            <section aria-labelledby="orders-title" className="grid w-full max-w-md gap-3">
              <h2 id="orders-title" className="text-sm font-medium text-muted">
                Your orders
              </h2>
              {orders.map((order) => (
                <OrderCard key={order.order_id} order={order} onChange={follow} />
              ))}
            </section>
          )}
        </aside>
      </main>
      {dialog === "connect" && <ConnectDialog onClose={() => setDialog(null)} />}
      {dialog === "profile" && (
        <ProfileDialog
          profile={profile}
          onSaved={(saved) => {
            setProfile(saved);
            refresh();
          }}
          onLogOut={logOut}
          onConnect={() => setDialog("connect")}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
