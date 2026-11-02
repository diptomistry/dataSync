import { completeUploadSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { headObject } from "@/lib/cloudflare-r2/storage";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const body = completeUploadSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid file.");
  const supabase = await createClient();
  const { data: file } = await supabase
    .from("comparison_files")
    .select("*")
    .eq("id", body.data.fileId)
    .maybeSingle();
  if (!file || file.uploaded_by !== auth.profile.id) return jsonError("File not found.", 404);
  const head = await headObject(file.object_key);
  if (!head) return jsonError("The upload did not finish. Try again.", 409);
  const { error } = await supabase
    .from("comparison_files")
    .update({
      upload_status: "uploaded",
      uploaded_at: new Date().toISOString(),
      file_size_bytes: Number(head.ContentLength ?? file.file_size_bytes ?? 0),
    })
    .eq("id", file.id);
  if (error) return jsonError(error.message, 400);
  return Response.json({ ok: true });
}
