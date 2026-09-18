import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships a WASM binary + filesystem access; it must stay outside the
  // server bundle. `pg` is only used when a real DATABASE_URL is present.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
