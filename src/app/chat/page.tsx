import type { Metadata } from "next";
import { App } from "@/web/app";

export const metadata: Metadata = { title: "Chat" };

export default function ChatPage() {
  return <App />;
}
