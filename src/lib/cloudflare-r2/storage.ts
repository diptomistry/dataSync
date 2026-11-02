import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { isR2Configured, readServerEnv } from "@/config/env";

function client() {
  const env = readServerEnv();
  if (!isR2Configured(env)) {
    throw new Error("Cloudflare R2 is not configured.");
  }
  return {
    bucket: env.R2_BUCKET_NAME,
    s3: new S3Client({
      region: "auto",
      endpoint: env.R2_ENDPOINT,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    }),
  };
}

export async function generateUploadUrl(input: {
  objectKey: string;
  contentType: string;
  contentLength: number;
  expiresIn?: number;
}): Promise<string> {
  const { s3, bucket } = client();
  return getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: bucket,
      Key: input.objectKey,
      ContentType: input.contentType,
      ContentLength: input.contentLength,
    }),
    { expiresIn: input.expiresIn ?? 300 },
  );
}

export async function generateDownloadUrl(objectKey: string, expiresIn = 300): Promise<string> {
  const { s3, bucket } = client();
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
    }),
    { expiresIn },
  );
}

export async function deleteObject(objectKey: string): Promise<void> {
  const { s3, bucket } = client();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
}

export async function headObject(objectKey: string) {
  const { s3, bucket } = client();
  try {
    return await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey }));
  } catch {
    return null;
  }
}

export async function objectExists(objectKey: string): Promise<boolean> {
  return (await headObject(objectKey)) != null;
}

export async function putObject(input: {
  objectKey: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  const { s3, bucket } = client();
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: input.objectKey,
      Body: input.body,
      ContentType: input.contentType,
    }),
  );
}
