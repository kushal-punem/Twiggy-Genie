import { connection } from "next/server";

export async function GET() {
  // Answer at request time: a prerendered health check would always say "ok".
  await connection();
  return Response.json({ status: "ok" });
}
