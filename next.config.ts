import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Authenticated pages depend on request cookies and must not be cached as static shells.
  cacheComponents: false,
  serverExternalPackages: ["exceljs"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
