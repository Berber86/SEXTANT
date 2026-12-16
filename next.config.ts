import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // libsql ships platform binaries as npm packages; keep it external to Next bundling
  serverExternalPackages: ["@libsql/client"],
};

export default nextConfig;
