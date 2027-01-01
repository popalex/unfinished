import { readTheme } from "../../../../db/owner";
import { createProbe } from "../../../../health/probe";
import { MediaStore } from "../../../../media/store";

export const dynamic = "force-dynamic";

const database = createProbe("database", readTheme);
const media = createProbe("media", () =>
  new MediaStore(process.env.MEDIA_ROOT).probe(),
);

export async function GET() {
  const results = await Promise.all([database(), media()]);
  const ready = results.every(Boolean);
  return Response.json(
    { status: ready ? "ok" : "unavailable" },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
