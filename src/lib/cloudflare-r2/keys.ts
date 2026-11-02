const OBJECT_KEY =
  /^(uploads|exports)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]+$/i;

export function createObjectKey(input: {
  kind: "uploads" | "exports";
  userId: string;
  comparisonId: string;
  extension: string;
}): string {
  const extension = input.extension.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  return `${input.kind}/${input.userId}/${input.comparisonId}/${crypto.randomUUID()}.${extension}`;
}

export function assertOwnedObjectKey(objectKey: string, userId: string, isAdmin: boolean): void {
  if (!OBJECT_KEY.test(objectKey)) {
    throw new Error("Invalid object key.");
  }
  if (isAdmin) return;
  const [, ownerId] = objectKey.split("/");
  if (ownerId !== userId) {
    throw new Error("You cannot access this file.");
  }
}
