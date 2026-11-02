import { suggestSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { suggestColumnMappings } from "@/features/mappings/services/suggest-mappings";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const body = suggestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Send only column headers for mapping suggestions.");
  const result = await suggestColumnMappings(body.data);
  return Response.json(result);
}
