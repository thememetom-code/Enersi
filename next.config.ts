import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@node-rs/argon2", "pg"],
  poweredByHeader: false,
};

export default config;
