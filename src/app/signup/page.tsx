import type { Metadata } from "next";
import { Auth } from "@/web/auth";

export const metadata: Metadata = { title: "Sign up" };

export default function SignupPage() {
  return <Auth isNew />;
}
