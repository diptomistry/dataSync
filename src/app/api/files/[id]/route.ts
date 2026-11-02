import { fileMetadataSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { assertOwnedObjectKey } from "@/lib/cloudflare-r2/keys";
import { generateDownloadUrl } from "@/lib/cloudflare-r2/storage";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const body = fileMetadataSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid file metadata.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("comparison_files")
    .update({
      sheet_name: body.data.sheetName ?? null,
      row_count: body.data.rowCount ?? null,
      column_count: body.data.columnCount ?? null,
      metadata: (body.data.metadata ?? {}) as Json,
    })
    .eq("id", id);
  if (error) return jsonError(error.message, 400);
  return Response.json({ ok: true });
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const supabase = await createClient();
  const { data: file } = await supabase.from("comparison_files").select("*").eq("id", id).maybeSingle();
  if (!file || file.upload_status === "deleted") {
    return jsonError("This file is no longer available.", 404);
  }
  try {
    assertOwnedObjectKey(file.object_key, auth.profile.id, auth.profile.role === "admin");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Forbidden", 403);
  }
  const url = await generateDownloadUrl(file.object_key);
  return Response.json({ url, filename: file.original_filename, contentType: file.content_type });
}
