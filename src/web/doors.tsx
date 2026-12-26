import { cookies } from "next/headers";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { SESSION_COOKIE } from "@/http/handler";
import { DemoButton } from "./demo-button";

/** Shows the way in to visitors, and the way back to people who are logged in. */
function Doors({ visitor, member }: { visitor: ReactNode; member: ReactNode }) {
  return (
    <Suspense fallback={visitor}>
      <IfLoggedIn visitor={visitor} member={member} />
    </Suspense>
  );
}

/** Only a hint for the buttons. The chat page checks the login itself. */
async function IfLoggedIn({ visitor, member }: { visitor: ReactNode; member: ReactNode }) {
  return (await cookies()).has(SESSION_COOKIE) ? member : visitor;
}

export function HeaderDoors() {
  return (
    <Doors
      visitor={
        <>
          <Link href="/login" className="button-text max-sm:px-2">
            Log in
          </Link>
          <Link href="/signup" className="button-filled max-sm:px-4">
            Sign up
          </Link>
        </>
      }
      member={
        <Link href="/chat" className="button-filled">
          Open Genie
        </Link>
      }
    />
  );
}

/** `onLeaf` is for the dark green background. */
export function MainDoors({ onLeaf = false }: { onLeaf?: boolean }) {
  const second = `button min-h-14 border px-7 text-base font-semibold ${onLeaf ? "border-white/60" : "border-outline"}`;
  return (
    <div className="flex flex-wrap gap-3">
      <Doors
        visitor={
          <>
            <Link href="/signup" className="button-main">
              Start ordering
            </Link>
            <DemoButton className={second} />
          </>
        }
        member={
          <Link href="/chat" className="button-main">
            Open Genie
          </Link>
        }
      />
    </div>
  );
}
