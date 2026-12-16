import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@heyputer/puter.js", "sharp"],
  outputFileTracingIncludes: {
    // init.cjs loads Puter's browser bundle from disk at runtime, which the
    // static tracer cannot discover, so include both files for the file routes.
    "/api/**": [
      "./node_modules/@heyputer/puter.js/dist/**",
      "./node_modules/@heyputer/puter.js/src/init.cjs",
    ],
  },
  turbopack: { root: process.cwd() },
};
export default nextConfig;

