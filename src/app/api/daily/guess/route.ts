import { connection } from "next/server";
import { guessDaily } from "@/engine/daily";
import { DAILY_PROMPT_COUNT, utcDateKey } from "@/shared/daily";

type Body = { date?: unknown; index?: unknown; text?: unknown };

/** Judge one guess against today's pack. Never returns the answer list. */
export async function POST(request: Request) {
  await connection();
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "Send a guess." }, { status: 400 });
  }

  const today = utcDateKey();
  if (typeof body.date !== "string" || body.date !== today) {
    return Response.json({ error: "This pack has rotated. Refresh for today's seven." }, { status: 409 });
  }
  const index = body.index;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= DAILY_PROMPT_COUNT) {
    return Response.json({ error: "That is not one of today's prompts." }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text : "";
  if (!text.trim()) return Response.json({ error: "Type an answer first." }, { status: 400 });

  try {
    return Response.json(guessDaily(today, index, text));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not judge that.";
    return Response.json({ error: message }, { status: 500 });
  }
}
