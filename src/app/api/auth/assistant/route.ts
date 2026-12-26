import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { rateLimit } from "@/auth/rate-limit";
import { connectAssistant, disconnectAssistant, isAssistantConnected } from "@/auth/tokens";
import { DomainError } from "@/domain/errors";
import { userRoute } from "@/http/handler";

/** Tokens are managed only from the web app. A leaked one can't be used to make another. */
function requireBrowser(request: NextRequest) {
  if (!request.headers.has("authorization")) return;
  throw new DomainError(
    "UNAUTHENTICATED",
    "Assistant tokens can only be managed in the Twiggy Genie web app.",
    "Log in there and open Connect.",
  );
}

export const GET = userRoute(async ({ db, userId }) =>
  NextResponse.json({ connected: await isAssistantConnected(db, userId) }),
);

/** The token is shown once. Only its hash is stored. */
export const POST = userRoute(async ({ request, db, userId }) => {
  requireBrowser(request);
  await rateLimit(db, "assistant-token", userId, 10);
  const token = await connectAssistant(db, userId);
  return NextResponse.json({ token }, { status: 201, headers: { "Cache-Control": "no-store" } });
});

export const DELETE = userRoute(async ({ request, db, userId }) => {
  requireBrowser(request);
  await disconnectAssistant(db, userId);
  return NextResponse.json({ connected: false });
});
