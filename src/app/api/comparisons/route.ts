import { comparisonNameSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const body = comparisonNameSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Invalid comparison.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comparisons")
    .insert({ name: body.data.name, created_by: auth.profile.id, status: "draft" })
    .select("id")
    .single();
  if (error) return jsonError(error.message, 400);
  return Response.json({ id: data.id });
}
