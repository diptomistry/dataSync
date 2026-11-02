import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { initialAdminEmails } from "@/config/env";

describe("authorization", () => {
  it("parses the initial administrator allowlist", () => {
    expect(
      initialAdminEmails({
        INITIAL_ADMIN_EMAILS: " Admin@Example.com, second@example.com ",
      }),
    ).toEqual(["admin@example.com", "second@example.com"]);
  });

  it("enables row level security and the expected access policies", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261102120000_initial_schema.sql"),
      "utf8",
    );
    for (const table of [
      "profiles",
      "mapping_configs",
      "comparisons",
      "comparison_files",
      "comparison_results",
      "audit_logs",
      "invitations",
      "auth_grants",
    ]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
    expect(sql).toContain("Users can view their own comparisons");
    expect(sql).toContain("Active users can view accessible mappings");
    expect(sql).toContain("Admins can view audit logs");
    expect(sql).toContain("revoke all on public.auth_grants from anon, authenticated");
    expect(sql).toContain("'inactive'");
  });
});
