import { maxUploadBytes } from "@/config/limits";
import { presignSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { createObjectKey } from "@/lib/cloudflare-r2/keys";
import { generateUploadUrl } from "@/lib/cloudflare-r2/storage";
import { fileExtension, assertSupportedUpload } from "@/lib/excel/parse";
import { contentTypeForExtension } from "@/lib/files/content-type";
import { addDays, retentionPolicy } from "@/lib/retention/retention";
import { createClient } from "@/lib/supabase/server";
import { FileValidationError } from "@/lib/excel/errors";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const body = presignSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Invalid upload.");
  try {
    assertSupportedUpload(body.data.filename, body.data.size, maxUploadBytes());
  } catch (error) {
    return jsonError(error instanceof FileValidationError ? error.message : "Invalid file.");
  }
  const extension = fileExtension(body.data.filename);
  const objectKey = createObjectKey({
    kind: "uploads",
    userId: auth.profile.id,
    comparisonId: body.data.comparisonId,
    extension,
  });
  const contentType = contentTypeForExtension(extension);
  const supabase = await createClient();
  const { data: comparison } = await supabase
    .from("comparisons")
    .select("id, created_by")
    .eq("id", body.data.comparisonId)
    .maybeSingle();
  if (!comparison || comparison.created_by !== auth.profile.id) {
    return jsonError("Comparison not found.", 404);
  }
  const expiresAt = addDays(new Date(), retentionPolicy().uploadDays).toISOString();
  const { data: file, error } = await supabase
    .from("comparison_files")
    .insert({
      comparison_id: body.data.comparisonId,
      uploaded_by: auth.profile.id,
      file_type: body.data.fileType,
      upload_status: "pending",
      original_filename: body.data.filename,
      object_key: objectKey,
      content_type: contentType,
      file_extension: extension,
      file_size_bytes: body.data.size,
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (error) return jsonError(error.message, 400);
  try {
    const uploadUrl = await generateUploadUrl({
      objectKey,
      contentType,
      contentLength: body.data.size,
    });
    return Response.json({ fileId: file.id, uploadUrl, contentType });
  } catch (error) {
    await supabase.from("comparison_files").delete().eq("id", file.id);
    return jsonError(error instanceof Error ? error.message : "Could not prepare upload.", 500);
  }
}
