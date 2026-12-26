import type { Metadata } from "next";
import { Auth } from "@/web/auth";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return <Auth isNew={false} />;
}
