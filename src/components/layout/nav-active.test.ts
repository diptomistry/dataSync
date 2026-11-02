import { describe, expect, it } from "vitest";
import { isNavLinkActive } from "@/components/layout/nav-active";

const hrefs = ["/dashboard", "/comparisons/new", "/comparisons", "/mappings", "/settings"];

describe("navigation active state", () => {
  it("highlights only New Comparison on the new comparison page", () => {
    expect(isNavLinkActive("/comparisons/new", "/comparisons/new", hrefs)).toBe(true);
    expect(isNavLinkActive("/comparisons/new", "/comparisons", hrefs)).toBe(false);
  });

  it("highlights Comparison History for the list and a saved comparison", () => {
    expect(isNavLinkActive("/comparisons", "/comparisons", hrefs)).toBe(true);
    expect(isNavLinkActive("/comparisons", "/comparisons/new", hrefs)).toBe(false);
    expect(isNavLinkActive("/comparisons/abc", "/comparisons", hrefs)).toBe(true);
    expect(isNavLinkActive("/comparisons/abc", "/comparisons/new", hrefs)).toBe(false);
  });
});
