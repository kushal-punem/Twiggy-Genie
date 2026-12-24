import { authenticate } from "@/auth/tokens";
import { getDb } from "@/db/client";
import { readBearer, route } from "@/http/handler";
import { serveMcp } from "@/mcp/server";

/** Only a bearer token works here, never the browser's cookie, so other sites can't use it. */
const handle = route(async (request) => {
  const token = readBearer(request);
  const userId = await authenticate(getDb(), token);
  return serveMcp(request, token!, userId);
});

export { handle as GET, handle as POST, handle as DELETE };
