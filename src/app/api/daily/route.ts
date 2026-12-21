import { connection } from "next/server";
import { publicDailyPack } from "@/engine/daily";
import { utcDateKey } from "@/shared/daily";

/** Today's seven prompts. Answer keys stay on the server. */
export async function GET() {
  await connection();
  try {
    const payload = publicDailyPack(utcDateKey());
    return Response.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not build today's pack.";
    return Response.json({ error: message }, { status: 500 });
  }
}
