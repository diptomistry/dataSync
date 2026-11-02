import { describe, expect, it } from "vitest";
import { assertOwnedObjectKey, createObjectKey } from "@/lib/cloudflare-r2/keys";

const userId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const comparisonId = "33333333-3333-4333-8333-333333333333";

describe("R2 object keys", () => {
  it("creates server-shaped keys and rejects client paths outside the owner prefix", () => {
    const key = createObjectKey({
      kind: "uploads",
      userId,
      comparisonId,
      extension: "xlsx",
    });
    expect(() => assertOwnedObjectKey(key, userId, false)).not.toThrow();
    expect(() => assertOwnedObjectKey(key, otherId, false)).toThrow(/cannot access/i);
    expect(() => assertOwnedObjectKey(key, otherId, true)).not.toThrow();
    expect(() => assertOwnedObjectKey("../secrets.txt", userId, true)).toThrow(/invalid/i);
    expect(() => assertOwnedObjectKey("uploads/not-a-uuid/file.xlsx", userId, false)).toThrow(
      /invalid/i,
    );
  });
});
