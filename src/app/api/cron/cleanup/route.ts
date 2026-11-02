import { readServerEnv } from "@/config/env";
import { jsonError } from "@/lib/api";
import { runRetentionCleanup } from "@/services/cleanup";

export async function GET(request: Request) {
  const secret = readServerEnv().CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return jsonError("Unauthorized", 401);
  }
  try {
    const report = await runRetentionCleanup();
    if (report.failures.length > 0) {
      return Response.json({ ok: false, ...report }, { status: 500 });
    }
    return Response.json({ ok: true, ...report });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Cleanup failed.", 500);
  }
}
