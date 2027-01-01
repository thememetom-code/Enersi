import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@node-rs/argon2", "pg"],
  poweredByHeader: false,
  // Bank statements are uploaded through a server action.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default config;
